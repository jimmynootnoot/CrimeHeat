"""The municipality and location rules shared by PPALMA reads."""
import json
from datetime import date
from functools import lru_cache
from pathlib import Path

from shapely import intersects_xy, prepare
from shapely.geometry import shape
from shapely.ops import unary_union

from app.core.taxonomy import CANONICAL_MUNICIPALITIES, normalize_municipality

BOUNDARY_PATH = Path(__file__).resolve().parents[3] / "data" / "boundaries" / "ppalma_municipalities.geojson"
MUNICIPALITY_NAMES = (*CANONICAL_MUNICIPALITIES, "Pigkawayan")


def filter_incidents(query, model, *, municipality=None, barangay=None, crime_type=None, year=None):
    if municipality:
        canonical, _ = normalize_municipality(municipality)
        names = ("Pigcawayan", "Pigkawayan") if canonical == "Pigcawayan" else (canonical,)
    else:
        names = MUNICIPALITY_NAMES

    query = query.filter(model.municipality.in_(names))
    if barangay:
        query = query.filter(model.barangay == barangay)
    if crime_type:
        query = query.filter(model.crime_type == crime_type)
    if year is not None:
        query = query.filter(model.incident_date >= date(year, 1, 1))
        if year < date.max.year:
            query = query.filter(model.incident_date < date(year + 1, 1, 1))
    return query


@lru_cache(maxsize=1)
def _municipality_geometries():
    reference = json.loads(BOUNDARY_PATH.read_text(encoding="utf-8-sig"))
    shapes = {}
    for feature in reference["features"]:
        name, _ = normalize_municipality(feature["properties"]["adm3_en"])
        if name:
            shapes.setdefault(name, []).append(shape(feature["geometry"]))
    geometries = {name: unary_union(parts) for name, parts in shapes.items()}
    for geometry in geometries.values():
        prepare(geometry)
    return geometries


def covers_location(municipality: str, latitude: float, longitude: float) -> bool:
    name, _ = normalize_municipality(municipality)
    boundary = _municipality_geometries().get(name)
    return boundary is not None and bool(intersects_xy(boundary, longitude, latitude))


def is_point_location(incident) -> bool:
    """Require a point-grade coordinate within the recorded municipality."""
    if incident.coordinate_source in {"barangay_centroid", "generalized"}:
        return False
    if incident.coordinate_precision not in {"exact", None, ""}:
        return False
    return covers_location(incident.municipality, incident.latitude, incident.longitude)
