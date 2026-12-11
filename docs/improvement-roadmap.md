# Crimeheat Improvement Roadmap

Make the map the fastest way to answer three questions about reported incidents in the six PPALMA municipalities. Where were incidents recorded? Where did they cluster? Which clusters recurred across years with usable data? A user should be able to answer those questions, inspect the evidence, and export the same view in a few steps.

Start with three changes that affect both speed and trust. Make map reads reuse completed analyses. Give the map, records, dashboard, and reports one definition of the selected data. Show barangay-level locations at barangay scale. Then introduce year comparison and run controlled augmentation experiments to measure how incomplete or approximate records affect hotspot results.

## Implementation status

The first implementation restricts the map to all six municipal boundaries.
It adds viewport incident counts, point eligibility checks, read-only
hotspot calculations with a process-local computation cache, year comparison
for reported counts, scoped record links, and a location sensitivity
experiment. Upload publication now writes the batch outcome in the same
transaction as the incident records.

Durable dataset versions, the background job queue, full barangay boundary
coverage, synchronized comparison maps, and the official-data pilot remain
planned. The pilot targets below still need measurements.

## Findings from the original implementation

| Area | What the current code does | Why it matters |
| --- | --- | --- |
| Incident and heat maps | The map requests the first 2,000 date-ordered incidents. The heatmap uses those same returned points. The summary endpoint counts the full scope. | In a larger selection, older records can disappear from both layers while totals still include them. |
| Cluster and persistence reads | Cluster requests run and save DBSCAN results. Persistence requests delete existing rows before recomputing and saving replacements. Changing the category can trigger another computation. | Repeated browsing does database work and overlapping persistence requests can affect one another. |
| Persistence rules | The main persistence calculation takes observed years from the full incident table before applying locality and crime-type filters. Latest-year metadata on the API is inferred from years in emitted chains. The matcher can attach more than one cluster from a year to the same chain. | A filtered result can use a confusing denominator or latest year. Nearby clusters can merge without clear evidence. The documented temporary rule and the classification order also differ for some single-year cases. |
| Location accuracy | The importer can substitute a barangay centroid for missing or unusable coordinates and infer a missing barangay from the nearest centroid. DBSCAN reads coordinates without a precision filter. | Repeated centroid placement can create a dense group at an approximate location. Nearest centroid can assign a barangay across its actual boundary. |
| Data and reporting scope | The schema includes dataset and source fields, but common map queries do not consistently scope by them. The incident report lacks a barangay filter and date precision in its output. | The map, records, and export can answer different questions under what appears to be the same selection. A year-only record can be exported with its placeholder date. |
| Export access | Navigation shows the report action to PNP personnel and admins, while the ordinary report endpoint accepts any authenticated user. | Direct access may expose more detail than users expect from the navigation. Confirm the intended access rules before adding shareable views or exports. |
| Evaluation | The temporal check grids points from both windows, scores cells observed in either window, and labels any later incident as a positive. The evaluation workbook separately accepts supplied classification labels and functional test outcomes. | The temporal check measures later incident occurrence under its chosen units. Changing the test window can also change the units being scored. |
| Upload and recovery | Preview reads and parses the whole file, including before the application checks size. Commit revalidates the original rows, and inserting incidents and marking the batch committed use separate transactions. | A large file can delay the request. A retry can encounter a partially recorded import and give the user an unclear result. |

Code references by area. [Incident layer](../frontend/src/components/map/IncidentLayer.tsx) · [DBSCAN service](../backend/app/services/clustering.py) · [Persistence endpoint](../backend/app/api/routes/persistence.py) · [Persistence rules](../backend/app/services/persistence_service.py) · [Importer](../backend/app/services/import_service.py) · [Upload endpoint](../backend/app/api/routes/upload.py) · [Report endpoint](../backend/app/api/routes/reports.py) · [Temporal evaluation](../backend/app/services/temporal_split_evaluation.py)

## The user workflow

1. **Open the map.** Show the study boundary, the current dataset version and period, and the active filters. Lead with municipality-level incident counts. Put **Incidents**, **Hotspots**, and **Recurring hotspots** next to each other, with short descriptions in the legend.
2. **Choose an area and a period.** Search a municipality or a barangay, select crime type and year, and apply one group of filters. Keep the selections when modes change. In recurring-hotspot mode, show the analysis period and use the timeline to inspect individual years within it.
3. **Inspect a result.** Open a detail panel by clicking a feature or selecting its row in a map results list. Use **View records** to see the records behind a count and **See recurrence** to follow a yearly hotspot into its chain. The panel shows coordinate precision, years analyzed, and the basis for each result.
4. **Compare years.** Pick two periods. Pan and zoom one map to move both to the same area. See the counts and differences in a table and identify hotspots present in both periods, only in one period, or too uncertain to match.
5. **Export the view.** Confirm the filters, period, and data version in a preview. Download a report with the same counts and a map with a readable legend. Where access permits, link back to the saved view or analysis.

The import workflow feeds this view. An authorized operator opens an official spreadsheet, confirms the suggested column mapping, reviews errors and location warnings, and publishes. The app shows the import status and makes the updated analysis available when its results are ready.

```mermaid
flowchart LR
    A["Upload official file"] --> B["Review mapping and warnings"]
    B --> C["Publish dataset version"]
    C --> D["Prepare counts and analyses"]
    D --> E["Explore map and linked records"]
    E --> F["Compare periods or export"]
    C --> G["Run augmentation experiments"]
    G --> H["Review sensitivity and held-out results"]
```

## Mapping and the core analytical features

### Incident map

- Use municipality and barangay counts or grid cells at overview zoom. Load the visible area after pan or zoom settles, then show individual points where zoom and access permit. Give each aggregate an exact count and a drill-down link. If a point request reaches a limit, return an aggregate or an explicit continuation state.
- Display barangay-only records as area counts or clearly marked approximate symbols when geometry is unavailable. Show how many records are point-grade, barangay-level, and unresolved in the active scope. On a filter change, keep the basemap responsive and label the prior layer with its prior scope until the new response is ready.
- Build the heat layer from an explicitly defined set of eligible points or weighted spatial aggregates. State its location-precision policy in the legend, and use a common scale across comparison panels. Keep screen marker groups labeled as display groups and use distinct symbols for computed DBSCAN hotspots.
- Make the results list usable with a keyboard and screen reader. Use text and shapes alongside color, make filters collapsible on small screens, and support reset extent, fullscreen, scale, attribution, and a compact legend. Keep the study boundary and essential controls available with a neutral background if basemap tiles fail. Provide an offline basemap only through self-hosted tiles or a provider that permits offline use. [OpenStreetMap Foundation tile policy](https://operations.osmfoundation.org/policies/tiles/)

### DBSCAN hotspot view

- Start with the existing great-circle DBSCAN calculation. Adopt a documented point-eligibility rule based on location provenance. Treat accepted, sufficiently precise coordinates as the input to point clustering and show the included and excluded counts. Keep barangay-level records visible in area totals. Where precise data is sparse, offer a clearly labeled barangay summary and report insufficient point evidence for a hotspot result.
- Put the calibrated distance and minimum incident count behind **Analysis settings**. Explain them in plain language. Validate parameter ranges server-side and show how many points were clustered, how many were classified as noise, and whether one cluster captures most of the analyzed points. Distinguish a successful run with no qualifying clusters from a missing or failed run.
- Explain the cluster outline as the mapped extent of its member points. Render a point or line when the geometry has too few distinct coordinates for a meaningful area. Preserve the incident membership and link the cluster to its evidence table, with role-appropriate fields.
- Label a pooled multi-year run and a single-year run clearly. For comparable annual hotspot results, use the same municipality partition, date and precision rules, version, and parameter preset as the persistence analysis. Document how boundary-straddling groups are handled.

### Recurring hotspots

1. Define eligible years using the chosen dataset version, study period, and reporting coverage for the selected geography. A covered year with zero eligible incidents can count as an absence. A missing or unresolved coverage year appears separately. If coverage metadata is unavailable, label the denominator as an observed-year proxy and carry the limitation into the report. Use the same eligibility policy for a comparison and show any municipality-specific exceptions.
2. Cluster each eligible year using the approved point policy. Match candidates using centroid distance and overlap of geometries in a suitable local projected coordinate system. For point or line shapes, use a documented distance fallback. Compare the candidate method with the current centroid-only rule on reviewed examples before adopting it.
3. Make matching deterministic and one-to-one within each year for the primary chain. Define the maximum bridgeable gap and flag split or merge candidates in the detail panel. Record the reason and match score. Keep low-confidence matches visible for review.
4. Compute persistence as **distinct years present ÷ eligible years**. Use one versioned classification rule shared by the map, municipality comparison, and reports. Verify how single-year appearances and one eligible year should be treated before changing the published method. Use the latest eligible year even when it contains no clusters. Show the numerator, denominator, and covered years next to any category.
5. Use stable cluster and chain IDs within an analysis version. Let users open any yearly member and link back to the recurring hotspot. In a comparison, show underlying count coverage and mark unmatched features and uncertain changes explicitly.

**Illustrative result.** A hotspot appears in 3 of 5 covered years, including the latest one. Its panel displays **60% persistence**, lists all five years, and explains the category under the saved threshold. If another year has unknown coverage, the panel shows that year as unknown.

### Geographic reference improvements

Add versioned municipality and barangay boundaries with approved provenance and stable geographic codes. Retain municipality-qualified names for lookups because barangay names can repeat. Validate coordinate ranges and geometry, detect possible swaps, and use boundary coverage for location checks. When a point lands on a shared boundary or contradicts the reported locality, show both values for review. Use a barangay centroid for navigation where needed and retain the original precision on the record. Review any historical reassignments in a new dataset version so previous reports remain reproducible. [PostGIS ST_Covers documentation](https://www.postgis.net/docs/ST_Covers.html)

## Augmentation that can improve the evidence

Use augmentation for two purposes. Enrich official records with traceable reference data, and create experimental variations to find where the map is sensitive to imperfect inputs. Start with measurable data-quality improvements. Standard DBSCAN detects density, so adding extra points can create a hotspot by changing the density itself.

| Augmentation | Process | Evidence of improvement |
| --- | --- | --- |
| Geographic enrichment | Resolve approved spelling aliases and attach geographic codes, boundary version, and coordinate provenance. Infer a barangay from an accepted point using boundary coverage. Retain the original value and route conflicts to review. | Compare assignment accuracy and unresolved counts on a manually checked sample across the six municipalities. Track wrong assignments separately from abstentions. |
| Import robustness | Generate synthetic workbooks with varied headers, Excel dates, ambiguous dates, repeated rows, swapped coordinates, missing barangays, and year-only records. Define expected results for each fixture. | Each fixture reaches the expected review or import outcome. A replay creates no extra rows. |
| Location sensitivity | On frozen historical versions, compare a point-grade baseline, barangay-level counts, and experimental placements of existing coarse records within approved boundaries when available. Use one placement per coarse record in each simulation, fixed seeds, and the same total number of incidents. Keep simulated layers labeled and use aggregate stability summaries. | Report how often clusters or chains reappear across runs, match overlap and extent, and note areas where conclusions change with precision. |
| Reporting gaps and timing | Mask known coordinates in a reproducible subset, simulate missing periods across historical runs, and test single-year versus multi-year aggregation. Evaluate date ambiguity without assigning a day to a year-only record. | Measure recovery of known barangays and which clusters or persistence categories change when coverage declines. |
| Method and scale sensitivity | Rerun the same baseline over predeclared parameter and grid-size ranges. When reference data is sufficient, compare cluster matching and a simple fixed-grid or barangay-count baseline. | Report stability, point coverage, and validation results per municipality, offense group, and period where sample sizes support them. |

Store each experiment with its input version, recipe, parameters, seed, and output. Use a distinct scenario access path and exclude scenario records from official datasets, map totals, reports, and evaluation truth. Promote a data enrichment or parameter change only after review. Treat exact-point masking as a diagnostic because verified point records may differ systematically from records supplied at barangay level. Keep raw location fields and correction history available to authorized reviewers.

## Speed, reliability, and shared results

| Change | Implementation | How to verify |
| --- | --- | --- |
| One data scope | Share a validated scope across API queries and UI state. Include dataset version, geography, crime type, period, and applicable precision policy. Attach method and parameter versions to analytical runs. Keep viewport and styling as display settings. | For the same scope, dashboard totals, map breakdown, records, and exports reconcile. Every deliberate subset displays its own count and rule. |
| Read-only map requests | Reuse the existing run and membership models where they fit. On publication, prepare study-area and commonly used municipality/year results. For a new scope, enqueue one durable job per dataset version, analytical scope, method, and settings. Read completed results by immutable run ID. Filter categories on the saved result. | Opening, reloading, panning, or changing a display category generates no duplicate analytical run. A failed or concurrent job leaves the last completed run available. |
| Smaller queries and payloads | Reuse the PostGIS incident geometry. Inspect query plans before adding compound indexes, combine count and extent reads where the plan benefits, and use indexed date ranges for year filters. Return compact view-level summaries and fetch details on demand. Measure Leaflet render time before introducing vector tiles. | Selective viewport queries stay within the agreed payload and latency budgets. Points and count bins reconcile with backend fixtures, including scopes over 2,000 rows. |
| Responsive client | Cache completed results by dataset, scope, and authorized access. Cancel and discard out-of-order reads, including municipality details, and deduplicate parallel requests. Keep loading and retry controls inside the affected layer or panel. Avoid auto-fitting on every refresh after the user starts exploring. | Rapid filter changes show only the settled result under its corresponding scope. A failed request has a local recovery path and leaves other map controls usable. |
| Durable publication and import | Validate a saved preview revision and commit exactly that revision. Atomically persist records, batch status, and publication metadata. Use a stable source identifier or reviewed record fingerprint, database uniqueness, and idempotent retry. Distinguish already present records, duplicate rows within a workbook, and ambiguous matches. | Importing twice or retrying after interruption creates no duplicate rows. Published counts and data revision agree with the committed batch. |
| Larger uploads and exports | Show the effective deployment limit before upload. Run small uploads through the existing API within its verified limits. For larger files, use approved private staging storage with scoped upload authorization and an independent, durable worker. Local deployments can stage to a protected path. Save job progress and let users resume after leaving the page. | An accepted file reaches a reviewable state or an actionable error, with a visible stage and retry. Test supported limits in staging. The FastAPI setting defaults to 100 MB, while Vercel documents a default function request limit of 4.5 MB. [Vercel request payload reference](https://vercel.com/docs/errors/function_payload_too_large) |

Start with React, Leaflet, FastAPI, and PostGIS. Use a database-backed job and result model if it meets the pilot load, running the worker outside the page request. Publish the new dataset version transactionally. Expose each result's version and status while analysis catches up. Invalidate versioned summaries after successful writes, and keep approved historic versions available where retention permits. Use a simple rollout switch so a faulty new map layer or method can be disabled without rewriting incident records.

### What happens when an analysis is requested

1. The API checks access and normalizes the selected scope. It looks up the result for that dataset version and settings. If a completed run exists, it returns the run and metadata immediately.
2. When no run exists, the API creates or reuses a job and returns its status. The map displays the selected scope and an honest stage label, such as **Waiting**, **Analyzing yearly clusters**, or **Saving results**. Users can continue browsing.
3. The worker reads the pinned data version, computes the result, and writes features, memberships, and metadata together. It marks the run ready after those writes succeed. On failure, the UI offers a retry for that scope and preserves access to existing completed runs.
4. The map and report query the same run ID, and the browser applies the result only if the active scope still matches it. Changes to the viewport, symbology, and category reuse the run. Changes to the analytical date range, precision policy, or clustering settings request the corresponding run.

## Upload, records, dashboard, and reports

| Feature | Proposed workflow |
| --- | --- |
| Upload | Guide users through file selection, column mapping, validation, and publish. Show original and cleaned samples side by side. Flag ambiguous dates or locations and explain how to resolve them. Group issues by reason, show the source sheet and row, and offer an authorized file of rejected rows for correction. Save reviewed column mappings for repeated spreadsheet formats. |
| Records | Keep the selected map filters when opening records. Add pagination with stable ordering, municipality and barangay lookup, precision badges, and a link back to the map. For a correction, capture the reason and audit trail before it appears in a published version. Verify who may see detailed coordinates, export records, publish imports, or manage users in both UI and API. |
| Dashboard | Give each chart an **Open on map** action that carries the same filters. Display reporting coverage and clear counts of reported incidents. When showing rates, require compatible, versioned population denominators and time periods. Preserve the raw counts alongside rates. |
| Reports | Preview the same dataset version and scope as the map, including barangay, precision and time rules, and the selected analysis run. Include data coverage, freshness, method settings, map legend, and definitions. Export year-only precision consistently. Protect incident-level downloads according to the approved role and data-sharing rules, and offer aggregate exports for wider audiences where permitted. |

Keep sensitive locations and raw spreadsheet contents out of logs and external augmentation services. Key saved views and downloads by the viewer's authorized scope, and validate access when a link opens. Set and test retention for upload previews, job artifacts, and snapshots before production use. Escape imported text in map popups and report rendering, and treat spreadsheet exports as data.

## How to validate accuracy and usability

1. **Freeze the baseline.** Record the current method, a versioned official dataset, input coverage, and a standard set of scopes across all six municipalities. Build reviewed reference cases for exact points, boundary conflicts, repeat centroids, missing coverage, adjacent hotspots, split/merge events, and sparse groups.
2. **Define each claim and its evidence.** Audit location accuracy against reviewed records. Test historical hotspot and chain agreement with independently reviewed labels where available. Describe later-occurrence evaluation as agreement with later reported incidents, or adopt an independently specified count/density rule if evaluating later hotspot agreement. Record the unit, threshold, observation period, and coverage with every number.
3. **Fix the evaluation units before scoring.** Use a grid anchored to the versioned study boundary or fixed administrative units. Define eligible negatives as well as positives and carry unresolved coverage as unknown. For point-based grid evaluation, define eligibility for low-precision references. Prevent date placeholders from placing year-only incidents into an arbitrary intra-year window. [Roberts et al., cross-validation strategies](https://www.biom.uni-freiburg.de/mitarbeiter/dormann/roberts-et-al-2017-ecography.pdf/at_download/file)
4. **Tune on earlier data and lock the final test period.** Use rolling earlier windows for calibration. Use spatial blocks when testing transfer to new areas, if the data supports it. Compare the baseline and any method or augmentation variant on the same untouched real-data evidence and show sample sizes, precision, recall, F1, and uncertainty where estimable. Review municipality and crime-type results so pooled scores cannot hide weak subgroups. Preserve the thesis's existing 90/10 workbook formula when required, and display functional outcomes and analytical metrics separately.
5. **Observe people using the system.** Ask representative users to import a file with warnings, locate a municipal hotspot, explain one recurring hotspot, compare two years, and export the same filtered view. Record time, completion without help, scope errors, and whether users can explain an approximate location and the persistence denominator. Include keyboard, narrow viewport, and slow-connection runs.

### Pilot targets

These are proposed acceptance targets. Establish the baseline and confirm the dataset sizes, devices, networks, load, and statistical minimums in the first phase. Record p95 as the time at or below which 95% of attempts finish. Test cold starts and warm requests separately.

| Measure | Proposed pilot target |
| --- | --- |
| First useful map | p95 within 2 seconds warm and within 4 seconds cold on the agreed pilot connection. Count boundaries, scope, and the first usable result layer, with basemap tiles tracked separately. |
| Filter or mode change | Immediate visual acknowledgement within 150 ms. Cached result p95 within 750 ms after filter settling. Uncached custom run returns a queued or running state within 1 second, with completion measured separately by data size. |
| Pan and zoom | Controls stay responsive while features load. p95 within 1 second after the map settles for a typical viewport request. |
| Import responsiveness | Show transfer progress during upload and the job state within 1 second of server acceptance. Set validation and publication completion budgets after measuring representative CSV and Excel files. |
| Count and data integrity | All reconciliation fixtures pass across map, records, dashboard, and exports. No silent truncation or cross-version mixing. All retry fixtures produce exactly one committed batch outcome. |
| Location and analysis quality | Every displayed analysis has complete provenance and coverage metadata. Augmented variants must demonstrate measurable improvement or clearer uncertainty against the baseline under agreed accuracy and subgroup thresholds before adoption. |
| Usability | Aim for at least 90% unassisted completion across the core pilot tasks. Report raw task counts and observed errors alongside the percentage. |

## Delivery sequence

| Phase | Work and dependencies | Release evidence |
| --- | --- | --- |
| 0. Establish the baseline | Confirm role permissions and analysis definitions with the project team. Inventory official data volumes, coordinate precision, coverage, and boundary sources. Instrument the existing map, SQL, upload, and export timing. Create repeatable workflow and load scenarios. | Baseline timing sheet, versioned evaluation scope, and agreed pilot targets. |
| 1. Fix map correctness and response | Use a fixed pilot dataset revision and unify read scopes. Replace the silent map cap with overview counts and viewport queries. Add local loading and retry states. Move clustering and persistence computation off read paths. Reconcile records and reports with the map. | Read requests cause no analysis writes. High-volume scopes reconcile. Concurrent users and retries cannot overwrite another result. |
| 2. Improve the map and the science | Apply precision-aware rendering, barangay boundaries, and accessible map controls. Implement explicit coverage years and yearly cluster links. Compare the candidate persistence matcher with the current method. Ship linked details and synchronized year comparison once results reconcile. | Boundary, duplicate-centroid, same-year matching, missing coverage, and latest-period cases pass. Users can explain the result and find its source records. |
| 3. Improve import and run augmentation | Finish versioned import review, resumable jobs, and dataset publication. Run the sensitivity experiments with stored recipes and evaluate eligible changes against the frozen baseline. | Large and interrupted import scenarios pass. Official totals reconcile during experiments. The project team can reproduce the final evaluation and review the adoption decision. |
| 4. Pilot and release | Add export presets, test deployment constraints and fallback, rehearse restoring a known result version, and run observed usability sessions. Consider vector tiles or precomputed offline basemaps only if pilot data shows a need. | A role-checked end-to-end demo, a benchmark comparison, signed-off analysis settings, and a documented recovery procedure. |

Begin with a vertical slice for one municipality and two years using a fixed dataset version. Open the map, move between incidents and hotspots, inspect one recurring hotspot, and export it. Verify that counts agree, approximate locations remain visibly approximate, repeat requests reuse the same run, and the map stays usable during a slow request. Then repeat the same workflow across the remaining municipalities, across a scope over 2,000 rows, and with a dataset that has incomplete reporting.
