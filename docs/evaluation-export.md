# Evaluation export

For routine incident reporting, open **Reports** to use the current scope, or
choose **Edit filters** to change it. **Open printable report** shows counts
by municipality, crime type, and reporting year. Expand **Incident details**
to include the individual records when printing, or use **Download CSV** for
all records in the selected scope.

Open **Reports → Hotspot evaluation → Build a 90/10 evaluation workbook**.
Supply three CSV files:

- System predictions: `unit_id,predicted_label`
- Independently validated reference classification: `unit_id,reference_label`
- Functional test outcomes: `case_code,status`

Labels are binary: `1` means hotspot and `0` means non-hotspot. The prediction
and reference files must contain exactly the same unique unit IDs, including
negative units. Define the unit (for example, a fixed grid cell), dataset/run,
period, and geographic coverage in the scope field. Do not derive reference
labels from the predictions being evaluated. Record the validator and evidence
identifier; selecting a source does not independently certify its validation.
Synthetic references must use the synthetic demonstration option.

Test outcomes must be `passed`, `failed`, `blocked`, or `not_run`. Include every
planned case, not just successful or executed cases. The export evaluates these
supplied outcomes; it does not execute functional tests or run clustering.

The calculation uses the positive hotspot class:

- Precision = TP / (TP + FP)
- Recall = TP / (TP + FN)
- F1 = 2TP / (2TP + FP + FN)
- Algorithmic performance score = F1
- Functional score = passed cases / all supplied cases
- Overall effectiveness (%) = 100 × (0.90 × classification + 0.10 × functional)

Precision and Recall are reported as supporting measures. F1 alone supplies the 90% algorithmic component.
A zero denominator produces 0 and this convention is recorded in the export.
Empty evidence or mismatched units produces an error, not a score.

The Excel workbook includes a formatted summary, provenance, scope, confusion
matrix, metrics, test counts, weights, contributions, formulas, matched labels,
and individual test outcomes on separate evidence sheets.
The incident filters do not apply to this separate evidence upload. Results
are downloaded directly and are not saved to the algorithm evaluations table.
Authenticated API clients can POST the CSV text as `predictions_csv`,
`reference_csv`, and `functional_tests_csv`, together with `reference_source`,
`validated_by`, and `scope`, to `/api/reports/evaluation`.

## Evaluation against later reports

The manual export can use independently reviewed hotspot labels. The
temporal evaluation compares earlier mapped clusters with later reported
incidents using the available incident records.

Open **Reports → Hotspot evaluation → Check against later reports**. Pick a
cutoff date. The check starts with the incident report's municipality and
crime type. Open **Analysis settings** to change the scope or the DBSCAN and
grid settings. The tool uses a fixed PPALMA grid and
excludes locations that lack point-grade coordinates. Year-only records from
the cutoff year are excluded when the cutoff falls within that year.

1. Runs DBSCAN on incidents strictly before the cutoff date (the training
   window) to get predicted hotspot grid cells.
2. Checks whether an incident actually occurred in each grid cell on or after
   the cutoff date (the test window, held out from clustering) as the
   reference label.
3. Computes the same confusion matrix, precision, recall, and F1 as above.

Scores measure agreement with later reports in grid cells with usable records
from either period. Include the cutoff, source, excluded counts, and grid
settings when documenting results. The API is
`POST /api/reports/evaluation/temporal-split`. The generated
`predictions_csv` and `reference_csv` use the same format as the manual export.
Pair them with recorded functional test outcomes for the 90/10 workbook.

## Location sensitivity experiment

Open **Reports → Hotspot evaluation → Test location sensitivity** and choose
the percentage of eligible locations to move. It uses the incident report's
filters. Open **Sample settings** to change the seed. The experiment moves a sample of point-grade records
to their barangay centers within the reported municipality, then compares
cluster counts, noise counts, and changes in clustered membership. It uses
the same records and DBSCAN settings in both runs. The result includes the
input fingerprint and seed for repetition. All changes stay in the
experiment.
