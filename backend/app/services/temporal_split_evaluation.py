"""Compare earlier DBSCAN cells with later reported incidents in a fixed grid."""
import math
from collections import Counter
from datetime import date
from typing import Optional

from sqlalchemy.orm import Session

from app.models.incident import Incident
from app.services.clustering import dbscan_labels
from app.services.study_area import filter_incidents, is_point_location

KM_PER_DEGREE_LATITUDE = 111.32
GRID_ORIGIN_LATITUDE = 6.9
GRID_ORIGIN_LONGITUDE = 124.3
GRID_REFERENCE_LATITUDE = 7.3


def _grid_unit_id(
    latitude: float, longitude: float, min_lat: float, min_lon: float,
    cell_lat_deg: float, cell_lon_deg: float,
) -> str:
    row = int((latitude - min_lat) // cell_lat_deg)
    col = int((longitude - min_lon) // cell_lon_deg)
    return f"r{row}c{col}"


def run_temporal_split_evaluation(
    db: Session,
    cutoff_date: date,
    source: str,
    municipality: Optional[str] = None,
    crime_type: Optional[str] = None,
    eps_km: float = 1.0,
    min_samples: int = 4,
    cell_km: float = 1.0,
) -> dict:
    query = filter_incidents(
        db.query(Incident).filter(Incident.source == source), Incident, municipality=municipality, crime_type=crime_type,
    )
    train, test = [], []
    excluded_location = excluded_date = 0
    for incident in query.order_by(Incident.incident_date, Incident.id):
        if not is_point_location(incident):
            excluded_location += 1
        elif (
            (cutoff_date.month, cutoff_date.day) != (1, 1)
            and incident.date_precision == "year_only"
            and incident.incident_date.year == cutoff_date.year
        ):
            excluded_date += 1
        elif incident.incident_date < cutoff_date:
            train.append(incident)
        else:
            test.append(incident)
    if not train:
        raise ValueError("No incidents fall before the cutoff date; choose a later cutoff.")
    if not test:
        raise ValueError("No incidents fall on or after the cutoff date; choose an earlier cutoff.")

    # Fix the grid anchor independently of both incident windows.
    all_incidents = train + test
    cell_lat_deg = cell_km / KM_PER_DEGREE_LATITUDE
    cell_lon_deg = cell_km / (KM_PER_DEGREE_LATITUDE * math.cos(math.radians(GRID_REFERENCE_LATITUDE)))

    def unit_id(incident: Incident) -> str:
        return _grid_unit_id(
            incident.latitude, incident.longitude, GRID_ORIGIN_LATITUDE, GRID_ORIGIN_LONGITUDE, cell_lat_deg, cell_lon_deg,
        )

    # --- Predicted: DBSCAN sees the training window only ---
    labels, _ = dbscan_labels(tuple((i.latitude, i.longitude) for i in train), eps_km, min_samples)
    predicted_units = {unit_id(incident) for incident, label in zip(train, labels) if label != -1}

    # --- Reference: did a real incident actually occur here afterward? ---
    reference_units = {unit_id(incident) for incident in test}

    active_units = sorted({unit_id(incident) for incident in all_incidents})
    counts: Counter = Counter()
    rows = []
    for unit in active_units:
        predicted = unit in predicted_units
        reference = unit in reference_units
        rows.append((unit, predicted, reference))
        counts[(predicted, reference)] += 1

    tp, fp, fn, tn = (counts[key] for key in [(True, True), (True, False), (False, True), (False, False)])
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else 0.0

    predictions_csv = "unit_id,predicted_label\n" + "".join(
        f"{unit},{int(predicted)}\n" for unit, predicted, _ in rows
    )
    reference_csv = "unit_id,reference_label\n" + "".join(
        f"{unit},{int(reference)}\n" for unit, _, reference in rows
    )

    return {
        "cutoff_date": cutoff_date.isoformat(),
        "dataset_source": source,
        "train_period": {
            "start": train[0].incident_date.isoformat(),
            "end": train[-1].incident_date.isoformat(),
            "incident_count": len(train),
        },
        "test_period": {
            "start": test[0].incident_date.isoformat(),
            "end": test[-1].incident_date.isoformat(),
            "incident_count": len(test),
        },
        "eps_km": eps_km,
        "min_samples": min_samples,
        "cell_km": cell_km,
        "excluded_location_count": excluded_location,
        "excluded_date_count": excluded_date,
        "train_cluster_count": len(set(labels) - {-1}),
        "train_noise_count": int(sum(1 for label in labels if label == -1)),
        "active_unit_count": len(active_units),
        "predicted_hotspot_unit_count": len(predicted_units),
        "reference_hotspot_unit_count": len(reference_units),
        "true_positives": tp,
        "false_positives": fp,
        "false_negatives": fn,
        "true_negatives": tn,
        "precision_percent": precision * 100,
        "recall_percent": recall * 100,
        "f1_score_percent": f1 * 100,
        "predictions_csv": predictions_csv,
        "reference_csv": reference_csv,
        "methodology": (
            f"Temporal hold-out split: clusters were detected using only incidents before "
            f"{cutoff_date.isoformat()} (training window). The reference label for each "
            f"{cell_km:g} km cell in a fixed PPALMA grid records whether a mapped incident was reported there "
            f"on or after that date. Only cells with reports in either window are scored. "
            f"Excluded {excluded_location} records without point-grade locations and "
            f"{excluded_date} year-only records that could fall on either side of the cutoff."
        ),
    }
