"""Read-only DBSCAN results for the PPALMA study area."""

from collections import Counter, defaultdict
from functools import lru_cache
from hashlib import blake2b

import numpy as np
from shapely.geometry import MultiPoint, mapping
from sklearn.cluster import DBSCAN
from sqlalchemy.orm import Session

from app.core.taxonomy import normalize_municipality
from app.models.incident import Incident
from app.services.study_area import filter_incidents, is_point_location

EARTH_RADIUS_KM = 6371.0088
DEGENERATE_HULL_BUFFER_DEG = 0.001


@lru_cache(maxsize=32)
def dbscan_labels(
    points: tuple[tuple[float, float], ...], eps_km: float, min_samples: int,
) -> tuple[tuple[int, ...], frozenset[int]]:
    """Reuse computation only when the ordered input coordinates and settings agree."""
    if len(points) < min_samples:
        return (-1,) * len(points), frozenset()
    model = DBSCAN(
        eps=eps_km / EARTH_RADIUS_KM, min_samples=min_samples, metric="haversine",
    ).fit(np.radians(points))
    return tuple(int(label) for label in model.labels_), frozenset(map(int, model.core_sample_indices_))


def run_dbscan(
    db: Session,
    year: int | None = None,
    crime_type: str | None = None,
    municipality: str | None = None,
    eps_km: float = 1.0,
    min_samples: int = 4,
    barangay: str | None = None,
    *,
    include_features: bool = True,
) -> dict:
    query = filter_incidents(
        db.query(Incident), Incident, municipality=municipality, barangay=barangay, crime_type=crime_type, year=year,
    )
    scoped_incidents = query.order_by(Incident.id).all()
    incidents = [row for row in scoped_incidents if is_point_location(row)]
    points = tuple((row.latitude, row.longitude) for row in incidents)
    labels, core_indices = dbscan_labels(points, eps_km, min_samples)
    members_by_cluster = defaultdict(list)
    features = []
    noise_count = labels.count(-1)
    analyzed = len(points)
    excluded = len(scoped_incidents) - analyzed
    clustered = analyzed - noise_count
    core_count = len(core_indices)

    if include_features:
        fingerprint = repr((year, crime_type, municipality, barangay, eps_km, min_samples,
                            tuple((row.id, row.crime_type, row.barangay, row.municipality) for row in incidents), points))
        run_id = int.from_bytes(blake2b(fingerprint.encode(), digest_size=6).digest(), "big")

    for index, (incident, label) in enumerate(zip(incidents, labels)):
        if label >= 0:
            members_by_cluster[label].append((incident, index in core_indices))
        if include_features:
            features.append({
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [incident.longitude, incident.latitude]},
                "properties": {
                    "cluster_id": label + 1 if label >= 0 else None,
                    "run_id": run_id,
                    "year": year,
                    "crime_type": crime_type,
                    "point_count": 1,
                    "status": "noise" if label < 0 else "core" if index in core_indices else "border",
                    "feature_kind": "member",
                },
            })

    if include_features:
        for label, members in members_by_cluster.items():
            coordinates = [(row.longitude, row.latitude) for row, _ in members]
            hull = MultiPoint(coordinates).convex_hull
            if hull.geom_type in ("Point", "LineString"):
                hull = hull.buffer(DEGENERATE_HULL_BUFFER_DEG)
            point_count = len(members)
            member_core = sum(core for _, core in members)
            localities = sorted({normalize_municipality(row.municipality)[0] for row, _ in members})
            features.append({
                "type": "Feature",
                "geometry": mapping(hull),
                "properties": {
                    "cluster_id": label + 1,
                    "run_id": run_id,
                    "year": year,
                    "crime_type": crime_type,
                    "point_count": point_count,
                    "status": "core",
                    "feature_kind": "extent",
                    "core_point_count": member_core,
                    "border_point_count": point_count - member_core,
                    "centroid": [sum(values) / point_count for values in zip(*coordinates)],
                    "municipality": ", ".join(localities),
                    "dominant_crime_type": Counter(row.crime_type for row, _ in members).most_common(1)[0][0],
                    "barangays": sorted({row.barangay for row, _ in members}),
                },
            })

    cluster_count = len(members_by_cluster)
    noise_ratio = round(noise_count / analyzed, 4) if analyzed else None
    largest_count = max(map(len, members_by_cluster.values()), default=0)
    dominant_share = round(largest_count / clustered, 4) if clustered else None
    warnings = []
    if excluded:
        warnings.append(f"{excluded:,} records have approximate locations or coordinates outside their municipality. "
                        "They remain in municipality totals.")
    if noise_ratio is not None and noise_ratio >= 0.60:
        warnings.append(f"{noise_ratio:.0%} of mapped points were classified as noise. Review distance and minimum samples.")
    if cluster_count == 1 and dominant_share is not None and dominant_share >= 0.80:
        warnings.append("One cluster contains nearly all clustered points. Review the distance setting.")
    if analyzed and cluster_count == 0:
        warnings.append("No clusters met the density condition under the current settings.")

    return {
        "type": "FeatureCollection",
        "metadata": {
            "eps_km": eps_km,
            "min_samples": min_samples,
            "incidents_analyzed": analyzed,
            "incidents_excluded": excluded,
            "cluster_count": cluster_count,
            "core_point_count": core_count,
            "border_point_count": clustered - core_count,
            "clustered_point_count": clustered,
            "noise_point_count": noise_count,
            "noise_ratio": noise_ratio,
            "largest_cluster_share": dominant_share,
            "warnings": warnings,
        },
        "features": features,
    }
