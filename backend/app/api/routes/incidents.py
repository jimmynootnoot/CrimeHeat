from collections import Counter, defaultdict
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import extract, func, or_
from sqlalchemy.orm import Session

from app.api.deps import ADMIN_ONLY, get_current_user, require_role
from app.core.taxonomy import normalize_municipality
from app.db.session import get_db
from app.models.barangay import Barangay
from app.models.incident import Incident
from app.models.user import User
from app.services import audit_service
from app.services.locality import barangay_centroid
from app.services.study_area import filter_incidents, is_point_location

router = APIRouter(prefix="/api/incidents", tags=["incidents"])
Year = Annotated[int, Query(ge=1, le=9999)]


def _incident_item(row):
    municipality, _ = normalize_municipality(row.municipality)
    return {
        "id": row.id,
        "incident_id": row.incident_id,
        "crime_type": row.crime_type,
        "incident_date": row.incident_date.isoformat(),
        "date_precision": row.date_precision,
        "incident_time": row.incident_time.isoformat() if row.incident_time else None,
        "municipality": municipality,
        "barangay": row.barangay,
        "general_location": row.general_location,
        "latitude": row.latitude,
        "longitude": row.longitude,
        "coordinate_precision": row.coordinate_precision,
        "source": row.source,
    }


@router.get("")
def list_incidents(
    municipality: Optional[str] = None,
    barangay: Optional[str] = None,
    crime_type: Optional[str] = None,
    year: Optional[Year] = None,
    q: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    query = filter_incidents(
        db.query(Incident), Incident, municipality=municipality, barangay=barangay, crime_type=crime_type, year=year,
    )
    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(
                Incident.incident_id.ilike(like),
                Incident.barangay.ilike(like),
                Incident.general_location.ilike(like),
            )
        )

    total = query.count()
    page_size = min(page_size, 2000)
    rows = (
        query.order_by(Incident.incident_date.desc(), Incident.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return {"items": [_incident_item(row) for row in rows], "total": total}


@router.get("/summary")
def incident_summary(
    municipality: Optional[str] = None,
    barangay: Optional[str] = None,
    crime_type: Optional[str] = None,
    year: Optional[Year] = None,
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    """Map counts and incident extent for the selected scope, without a DBSCAN run."""
    query = filter_incidents(db.query(
        Incident.municipality,
        func.count(Incident.id),
        func.min(Incident.longitude),
        func.min(Incident.latitude),
        func.max(Incident.longitude),
        func.max(Incident.latitude),
    ), Incident, municipality=municipality, barangay=barangay, crime_type=crime_type, year=year)
    rows = query.group_by(Incident.municipality).all()
    counts = Counter()
    for name, count, *_ in rows:
        canonical, _ = normalize_municipality(name)
        counts[canonical] += count

    bounds = (
        [min(row[2] for row in rows), min(row[3] for row in rows),
         max(row[4] for row in rows), max(row[5] for row in rows)]
        if rows else None
    )
    focus = barangay_centroid(municipality, barangay) if municipality and barangay else None

    return {
        "municipality_breakdown": counts,
        "total_incidents": sum(counts.values()),
        "bounds": bounds,
        "focus": list(focus) if focus else None,
    }


@router.get("/years")
def list_years(db: Session = Depends(get_db), _=Depends(get_current_user)):
    rows = (
        filter_incidents(db.query(extract("year", Incident.incident_date)), Incident)
        .distinct()
        .order_by(extract("year", Incident.incident_date))
        .all()
    )
    return [int(r[0]) for r in rows]


@router.get("/map")
def map_incidents(
    west: Annotated[float, Query(ge=-180, le=180)],
    south: Annotated[float, Query(ge=-90, le=90)],
    east: Annotated[float, Query(ge=-180, le=180)],
    north: Annotated[float, Query(ge=-90, le=90)],
    zoom: Annotated[int, Query(ge=0, le=24)],
    municipality: Optional[str] = None,
    barangay: Optional[str] = None,
    crime_type: Optional[str] = None,
    year: Optional[Year] = None,
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    """Map points or count bins, with every eligible point in the viewport represented."""
    if east <= west or north <= south:
        raise HTTPException(422, "Invalid viewport bounds.")
    query = filter_incidents(
        db.query(Incident), Incident, municipality=municipality, barangay=barangay, crime_type=crime_type, year=year,
    ).filter(Incident.longitude.between(west, east), Incident.latitude.between(south, north))
    points = [row for row in query.order_by(Incident.id).all() if is_point_location(row)]
    if not points:
        return {"items": [], "bins": [], "point_count": 0}
    if zoom >= 13 and len(points) <= 1200:
        return {"items": [_incident_item(row) for row in points], "bins": [], "point_count": len(points)}

    # A fixed grid at each zoom keeps nearby pans from changing the grouping.
    # Place the bin at a member coordinate so the study-area mask won't hide
    # a count near an irregular boundary.
    cell_size = max(0.001, 360 / (2 ** zoom * 12))
    cells = defaultdict(list)
    for row in points:
        name, _ = normalize_municipality(row.municipality)
        cells[(name, int(row.longitude // cell_size), int(row.latitude // cell_size))].append(row)
    bins = [
        {
            "municipality": name,
            "latitude": members[0].latitude,
            "longitude": members[0].longitude,
            "count": len(members),
        }
        for (name, _, _), members in cells.items()
    ]
    return {"items": [], "bins": bins, "point_count": len(points)}


@router.get("/barangays")
def list_barangays(municipality: str, db: Session = Depends(get_db), _=Depends(get_current_user)):
    rows = (
        db.query(Barangay.name)
        .filter(Barangay.municipality == municipality)
        .order_by(Barangay.name)
        .all()
    )
    return [r[0] for r in rows]


@router.delete("/{incident_id}", status_code=204)
def delete_incident(
    incident_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_role(*ADMIN_ONLY)),
):
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(404, "Incident not found")

    reference = incident.incident_id
    db.delete(incident)
    db.commit()
    audit_service.record(
        db,
        audit_service.INCIDENT_DELETED,
        user=user,
        entity_type="incident",
        entity_id=reference,
        request=request,
    )
