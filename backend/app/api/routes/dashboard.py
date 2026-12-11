from collections import Counter

from fastapi import APIRouter, Depends
from sqlalchemy import extract, func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.db.session import get_db
from app.core.taxonomy import CANONICAL_MUNICIPALITIES, normalize_municipality
from app.models.incident import Incident
from app.services.clustering import run_dbscan
from app.services.persistence_service import recompute_persistence
from app.services.study_area import filter_incidents

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/summary")
def dashboard_summary(db: Session = Depends(get_db), _=Depends(get_current_user)):
    settings = get_settings()

    year = extract("year", Incident.incident_date)
    columns = (Incident.municipality, Incident.crime_type, year, Incident.source)
    rows = filter_incidents(db.query(*columns, func.count(Incident.id)), Incident).group_by(*columns).all()
    crime_type_breakdown = Counter()
    municipality_breakdown = Counter()
    year_breakdown = Counter()
    total = official = 0
    for name, crime_type, year_value, source, count in rows:
        municipality, _ = normalize_municipality(name)
        municipality_breakdown[municipality] += count
        crime_type_breakdown[crime_type] += count
        year_breakdown[str(int(year_value))] += count
        total += count
        if source == "official":
            official += count

    persistence_category_breakdown = Counter()
    noise_ratio = None
    if total > 0:
        whole_dataset = run_dbscan(
            db, eps_km=settings.dbscan_eps_km, min_samples=settings.dbscan_min_samples, include_features=False,
        )
        noise_ratio = whole_dataset["metadata"]["noise_ratio"]
        records, _, _ = recompute_persistence(
            db, settings.dbscan_eps_km, settings.dbscan_min_samples,
            settings.persistence_match_distance_km, settings.persistence_score_threshold,
        )
        persistence_category_breakdown.update(record.category for record in records)

    return {
        "total_incidents": total,
        "official_incidents": official,
        "crime_type_breakdown": crime_type_breakdown,
        "municipality_breakdown": municipality_breakdown,
        "year_breakdown": year_breakdown,
        "municipality_count": len(CANONICAL_MUNICIPALITIES),
        "distinct_year_count": len(year_breakdown),
        "persistence_category_breakdown": persistence_category_breakdown,
        "active_persistent_hotspots": persistence_category_breakdown["active_persistent"],
        "noise_ratio": noise_ratio,
        "latest_analysis_at": None,
    }
