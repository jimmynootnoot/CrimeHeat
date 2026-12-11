import csv
import io
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from html import escape
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, Query, HTTPException
from pydantic import BaseModel, Field
from fastapi.responses import HTMLResponse, StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import PNP_PERSONNEL_OR_ADMIN, require_role
from app.core.config import get_settings
from app.core.taxonomy import normalize_municipality
from app.db.session import get_db
from app.models.incident import Incident
from app.services.evaluation_report import build_evaluation_workbook
from app.services.location_sensitivity import evaluate_location_sensitivity
from app.services.study_area import filter_incidents
from app.services.temporal_split_evaluation import run_temporal_split_evaluation

router = APIRouter(prefix="/api/reports", tags=["reports"])


class LocationSensitivityInput(BaseModel):
    municipality: str | None = None
    barangay: str | None = None
    crime_type: str | None = None
    year: int | None = Field(default=None, ge=1, le=9999)
    mask_percent: int = Field(default=25, ge=5, le=80)
    seed: int = Field(default=42, ge=0, le=2**31 - 1)


@router.post("/location-sensitivity")
def location_sensitivity(
    payload: LocationSensitivityInput,
    db: Session = Depends(get_db),
    _=Depends(require_role(*PNP_PERSONNEL_OR_ADMIN)),
):
    settings = get_settings()
    try:
        return evaluate_location_sensitivity(
            db, **payload.model_dump(), eps_km=settings.dbscan_eps_km, min_samples=settings.dbscan_min_samples,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


class EvaluationReportInput(BaseModel):
    predictions_csv: str = Field(min_length=1, max_length=5_000_000)
    reference_csv: str = Field(min_length=1, max_length=5_000_000)
    functional_tests_csv: str = Field(min_length=1, max_length=5_000_000)
    reference_source: str
    validated_by: str = Field(min_length=1, max_length=500)
    scope: str = Field(min_length=1, max_length=1000)


@router.post('/evaluation')
def export_evaluation(payload: EvaluationReportInput, _=Depends(require_role(*PNP_PERSONNEL_OR_ADMIN))):
    try:
        content = build_evaluation_workbook(
            payload.predictions_csv, payload.reference_csv, payload.functional_tests_csv,
            payload.reference_source, payload.validated_by, payload.scope,
        )
    except (ValueError, csv.Error) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return StreamingResponse(
        iter([content.getvalue()]),
        media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers={'Content-Disposition': 'attachment; filename=crimeheat_evaluation_report.xlsx'},
    )


class TemporalSplitInput(BaseModel):
    cutoff_date: date
    source: str = Field(default='official', pattern='^(official|geocoded|generalized|manually_verified)$')
    municipality: Optional[str] = None
    crime_type: Optional[str] = None
    eps_km: float = Field(default=1.0, gt=0, le=50)
    min_samples: int = Field(default=4, ge=2, le=50)
    cell_km: float = Field(default=1.0, gt=0, le=50)


@router.post('/evaluation/temporal-split')
def evaluation_temporal_split(
    payload: TemporalSplitInput,
    db: Session = Depends(get_db),
    _=Depends(require_role(*PNP_PERSONNEL_OR_ADMIN)),
):
    """Algorithmic precision/recall/F1 via a temporal train/test split.

    Uses only incident-level data already covered by a PNP data request:
    hotspots are detected from incidents before the cutoff date, and scored
    against whether incidents actually occurred in the same grid cells on or
    after that date. No externally supplied reference labels are required.
    """
    try:
        result = run_temporal_split_evaluation(
            db, payload.cutoff_date, payload.source,
            municipality=payload.municipality, crime_type=payload.crime_type,
            eps_km=payload.eps_km, min_samples=payload.min_samples, cell_km=payload.cell_km,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return result


FIELDNAMES = [
    "incident_id",
    "crime_type",
    "incident_date",
    "date_precision",
    "incident_time",
    "municipality",
    "barangay",
    "general_location",
    "latitude",
    "longitude",
    "coordinate_precision",
    "coordinate_source",
    "source",
]


def _filtered_incidents(
    db: Session,
    municipality: Optional[str],
    barangay: Optional[str],
    crime_type: Optional[str],
    year: Optional[int],
):
    query = filter_incidents(
        db.query(Incident), Incident, municipality=municipality, barangay=barangay, crime_type=crime_type, year=year,
    )
    return query.order_by(Incident.incident_date, Incident.id).all()


def _report_date(row: Incident) -> str:
    return str(row.incident_date.year) if row.date_precision == "year_only" else row.incident_date.isoformat()


def _csv_cell(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def _report_breakdown(label: str, counts: Counter) -> str:
    rows = "".join(
        f'<tr><th scope="row">{escape(str(name))}</th><td>{count:,}</td></tr>'
        for name, count in sorted(counts.items())
    )
    return f"""
      <table class="breakdown" aria-label="{label}">
        <thead><tr><th scope="col">{label}</th><th scope="col">Incidents</th></tr></thead>
        <tbody>{rows}</tbody>
      </table>
    """


@router.get("")
def generate_report(
    format: str = Query("csv", pattern="^(csv|html)$"),
    municipality: Optional[str] = None,
    barangay: Optional[str] = None,
    crime_type: Optional[str] = None,
    year: Annotated[int | None, Query(ge=1, le=9999)] = None,
    db: Session = Depends(get_db),
    _=Depends(require_role(*PNP_PERSONNEL_OR_ADMIN)),
):
    rows = _filtered_incidents(db, municipality, barangay, crime_type, year)

    if format == "csv":
        buffer = io.StringIO()
        writer = csv.DictWriter(buffer, fieldnames=FIELDNAMES)
        writer.writeheader()
        for r in rows:
            values = {
                "incident_id": r.incident_id,
                "crime_type": r.crime_type,
                "incident_date": _report_date(r),
                "date_precision": r.date_precision,
                "incident_time": r.incident_time.isoformat() if r.incident_time and r.date_precision != "year_only" else "",
                "municipality": r.municipality,
                "barangay": r.barangay,
                "general_location": r.general_location or "",
                "latitude": r.latitude,
                "longitude": r.longitude,
                "coordinate_precision": r.coordinate_precision,
                "coordinate_source": r.coordinate_source,
                "source": r.source,
            }
            writer.writerow({field: _csv_cell(value) for field, value in values.items()})
        buffer.seek(0)
        return StreamingResponse(
            iter([buffer.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": "attachment; filename=crimeheat_incident_report.csv"},
        )

    report_scope = (
        ("Municipality", municipality or "All six PPALMA municipalities"),
        ("Barangay", barangay or "All barangays"),
        ("Crime type", crime_type or "All crime types"),
        ("Reporting year", year if year is not None else "All years"),
    )
    scope_html = "".join(
        f"<div><dt>{label}</dt><dd>{escape(str(value))}</dd></div>" for label, value in report_scope
    )
    precision_labels = {"exact": "Exact", "approximate": "Approximate", "barangay_level": "Barangay level"}
    generated_at = datetime.now(timezone(timedelta(hours=8), "PhST")).strftime("%Y-%m-%d %H:%M %Z")
    breakdowns = ""
    if rows:
        breakdowns = (
            _report_breakdown("Municipality", Counter(normalize_municipality(r.municipality)[0] or r.municipality for r in rows))
            + _report_breakdown("Crime type", Counter(r.crime_type for r in rows))
            + _report_breakdown("Reporting year", Counter(r.incident_date.year for r in rows))
        )
    summary_html = (
        f'<div class="breakdown-grid">{breakdowns}</div>' if breakdowns
        else "<p>No incidents match the selected scope.</p>"
    )

    rows_html = "".join(
        "<tr>" + "".join(f"<td>{escape(str(value))}</td>" for value in (
            r.incident_id, r.crime_type, _report_date(r), "Year only" if r.date_precision == "year_only" else "Exact",
            r.municipality, r.barangay, precision_labels.get(r.coordinate_precision, "Unspecified"),
            "Official PNP" if r.source == "official" else r.source,
        )) + "</tr>"
        for r in rows
    ) or '<tr><td colspan="8">No incidents match the selected scope.</td></tr>'

    html = f"""
    <!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Crimeheat incident report</title>
        <style>
          * {{ box-sizing: border-box; }}
          body {{ margin: 0 auto; max-width: 86rem; padding: 2rem clamp(1rem, 4vw, 3rem);
            color: #14263b; background: #f4f7f9; font: 14px/1.5 "Segoe UI", system-ui, sans-serif; }}
          .brand {{ color: #075850; font-weight: 750; letter-spacing: .12em; }}
          h1 {{ margin: .25rem 0; font-size: clamp(1.7rem, 5vw, 2.4rem); line-height: 1.1; }}
          h2 {{ margin: 0 0 .75rem; font-size: 1rem; }}
          p {{ margin: .5rem 0; }}
          header {{ display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between;
            gap: .75rem; margin-bottom: 1.5rem; }}
          button {{ cursor: pointer; padding: .55rem .85rem; border: 1px solid #075850;
            border-radius: .45rem; background: #086d66; color: white; font: inherit; font-weight: 650; }}
          button:focus-visible, summary:focus-visible {{ outline: 2px solid #087f74; outline-offset: 3px; }}
          .scope, .table-wrap {{ border: 1px solid #dbe4eb; border-radius: .65rem; background: white; }}
          .scope {{ padding: 1rem; margin-bottom: 1.25rem; }}
          dl {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); gap: .8rem; margin: 0; }}
          dt {{ font-size: .8rem; color: #506178; }}
          dd {{ margin: .15rem 0 0; font-weight: 650; }}
          .table-wrap {{ overflow-x: auto; }}
          table {{ width: 100%; border-collapse: collapse; text-align: left; }}
          th, td {{ padding: .65rem; border-bottom: 1px solid #dbe4eb; }}
          th {{ background: #e6f4f1; vertical-align: bottom; }}
          tbody tr:nth-child(even) {{ background: #f4f7f9; }}
          .breakdown-grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
            gap: 1rem; align-items: start; }}
          .breakdown {{ border: 1px solid #dbe4eb; }}
          .breakdown th, .breakdown td {{ padding: .35rem .5rem; }}
          .breakdown tbody th {{ background: transparent; font-weight: 400; }}
          .breakdown td, .breakdown thead th:last-child {{ text-align: right; font-variant-numeric: tabular-nums; }}
          .report-details summary {{ cursor: pointer; width: fit-content; color: #075850; font-weight: 650; }}
          .report-details .table-wrap {{ margin-top: .75rem; }}
          @media print {{
            body {{ max-width: none; padding: 0; background: white; font-size: 10pt; }}
            .screen-only, .report-details:not([open]) {{ display: none; }}
            .table-wrap {{ overflow: visible; }}
            .scope:first-of-type, .breakdown, tr {{ break-inside: avoid; }}
            .breakdown-grid {{ grid-template-columns: repeat(3, minmax(0, 1fr)); }}
            th, td {{ padding: .35rem; }}
          }}
        </style>
      </head>
      <body>
        <header>
          <div>
            <span class="brand">Crimeheat</span>
            <h1>Crime incident report</h1>
            <p>{len(rows):,} matching {"record" if len(rows) == 1 else "records"} · Generated {generated_at}</p>
          </div>
          <button class="screen-only" type="button" onclick="window.print()">Print or save as PDF</button>
        </header>
        <section class="scope" aria-labelledby="scope-heading">
          <h2 id="scope-heading">Report scope</h2>
          <dl>{scope_html}</dl>
        </section>
        <section class="scope" aria-labelledby="summary-heading">
          <h2 id="summary-heading">Incident summary</h2>
          {summary_html}
        </section>
        <details class="report-details">
          <summary>Incident details ({len(rows):,})</summary>
          <p class="screen-only">Keep this table open to include it when printing.</p>
          <div class="table-wrap" tabindex="0" role="region" aria-label="Reported incidents">
            <table>
              <thead><tr><th scope="col">Incident ID</th><th scope="col">Crime type</th><th scope="col">Date</th>
                <th scope="col">Date precision</th><th scope="col">Municipality</th><th scope="col">Barangay</th>
                <th scope="col">Location precision</th><th scope="col">Source</th></tr></thead>
              <tbody>{rows_html}</tbody>
            </table>
          </div>
        </details>
      </body>
    </html>
    """
    return HTMLResponse(content=html)
