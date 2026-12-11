"""Read-only coordinate masking experiment for official PPALMA incidents."""
from hashlib import sha256
from random import Random

from sqlalchemy.orm import Session

from app.models.incident import Incident
from app.services.clustering import dbscan_labels
from app.services.locality import barangay_centroid
from app.services.study_area import covers_location, filter_incidents, is_point_location


def evaluate_location_sensitivity(
    db: Session, *, municipality: str | None, barangay: str | None, crime_type: str | None, year: int | None,
    mask_percent: int, seed: int, eps_km: float, min_samples: int,
) -> dict:
    query = filter_incidents(
        db.query(Incident).filter(Incident.source == "official"), Incident,
        municipality=municipality, barangay=barangay, crime_type=crime_type, year=year,
    )
    rows = [row for row in query.order_by(Incident.id) if is_point_location(row)]
    if len(rows) < min_samples:
        raise ValueError(f"Select a scope with at least {min_samples} point-grade official incidents.")

    points = tuple((row.latitude, row.longitude) for row in rows)
    eligible = []
    for index, row in enumerate(rows):
        centroid = barangay_centroid(row.municipality, row.barangay)
        if centroid is not None and covers_location(row.municipality, *centroid):
            eligible.append((index, centroid))

    if not eligible:
        raise ValueError("This selection has no mapped incidents with a usable barangay centroid.")

    sample_size = min(len(eligible), max(1, round(len(eligible) * mask_percent / 100)))
    scenario = list(points)
    for index, centroid in Random(seed).sample(eligible, sample_size):
        scenario[index] = centroid

    baseline_labels, _ = dbscan_labels(points, eps_km, min_samples)
    scenario_labels, _ = dbscan_labels(tuple(scenario), eps_km, min_samples)
    fingerprint = repr((tuple(row.id for row in rows), points, eligible))
    return {
        "input_fingerprint": sha256(fingerprint.encode()).hexdigest()[:16],
        "incident_count": len(points),
        "eligible_for_masking": len(eligible),
        "masked_count": sample_size,
        "mask_percent": mask_percent,
        "seed": seed,
        "eps_km": eps_km,
        "min_samples": min_samples,
        "baseline_cluster_count": len(set(baseline_labels) - {-1}),
        "scenario_cluster_count": len(set(scenario_labels) - {-1}),
        "baseline_noise_count": baseline_labels.count(-1),
        "scenario_noise_count": scenario_labels.count(-1),
        "cluster_membership_changes": sum(
            (base == -1) != (changed == -1) for base, changed in zip(baseline_labels, scenario_labels)
        ),
    }
