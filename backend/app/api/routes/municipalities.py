from collections import Counter
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.taxonomy import CANONICAL_MUNICIPALITIES, normalize_municipality
from app.db.session import get_db
from app.models.incident import Incident
from app.models.municipality import Municipality
from app.services.persistence_service import PERSISTENT_CATEGORIES, compare_municipalities, recompute_persistence
from app.services.study_area import filter_incidents

router = APIRouter(prefix="/api/municipalities", tags=["municipalities"])


@router.get("")
def list_municipalities(db: Session = Depends(get_db), _=Depends(get_current_user)):
    rows = db.query(Municipality).filter(Municipality.name.in_(CANONICAL_MUNICIPALITIES)).order_by(Municipality.name).all()
    return [{"id": m.id, "psgc_code": m.psgc_code, "name": m.name} for m in rows]


@router.get("/comparison")
def municipality_comparison(
    crime_type: Optional[str] = None,
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    """SOP 3 — persistent-cluster comparison across the PPALMA municipalities."""
    settings = get_settings()
    return compare_municipalities(
        db,
        eps_km=settings.dbscan_eps_km,
        min_samples=settings.dbscan_min_samples,
        match_distance_km=settings.persistence_match_distance_km,
        score_threshold=settings.persistence_score_threshold,
        crime_type=crime_type,
    )


@router.get("/{name}/stats")
def municipality_stats(name: str, db: Session = Depends(get_db), _=Depends(get_current_user)):
    canonical, _ = normalize_municipality(name)
    municipality = db.query(Municipality).filter(Municipality.name == canonical).first()
    if not municipality:
        raise HTTPException(404, f"Unknown municipality: {name}")

    year = func.extract("year", Incident.incident_date)
    rows = filter_incidents(
        db.query(Incident.crime_type, year, func.count(Incident.id)), Incident, municipality=canonical,
    ).group_by(Incident.crime_type, year).all()
    by_crime_type = Counter()
    by_year = Counter()
    for crime_type, year_value, count in rows:
        by_crime_type[crime_type] += count
        by_year[str(int(year_value))] += count

    settings = get_settings()
    records, _, _ = recompute_persistence(
        db, settings.dbscan_eps_km, settings.dbscan_min_samples,
        settings.persistence_match_distance_km, settings.persistence_score_threshold, municipality=canonical,
    )

    return {
        "municipality_id": municipality.id,
        "name": municipality.name,
        "total_incidents": sum(by_crime_type.values()),
        "incidents_by_crime_type": by_crime_type,
        "incidents_by_year": by_year,
        "active_persistent_clusters": sum(record.category == "active_persistent" for record in records),
        "persistent_clusters": sum(record.category in PERSISTENT_CATEGORIES for record in records),
    }
