import { useState, type FormEvent } from 'react';
import axios from 'axios';
import { downloadCsvText, runTemporalSplitEvaluation, type TemporalSplitResult } from '../api/endpoints';
import { CRIME_TYPES, PPALMA_MUNICIPALITIES, type IncidentFilters } from '../types';
import { ScopeSummary } from './ui/ScopeSummary';

export function TemporalSplitEvaluation({ filters }: { filters: IncidentFilters }) {
  const [cutoffDate, setCutoffDate] = useState('');
  const [municipalityOverride, setMunicipality] = useState<string | null>(null);
  const [crimeTypeOverride, setCrimeType] = useState<string | null>(null);
  const [epsKm, setEpsKm] = useState('1.0');
  const [minSamples, setMinSamples] = useState('4');
  const [cellKm, setCellKm] = useState('1.0');
  const [savedResult, setSavedResult] = useState<{ selection: string; result: TemporalSplitResult }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const municipality = municipalityOverride ?? filters.municipality ?? '';
  const crimeType = crimeTypeOverride ?? filters.crime_type ?? '';
  const selection = JSON.stringify([cutoffDate, municipality, crimeType, epsKm, minSamples, cellKm]);
  const result = savedResult?.selection === selection ? savedResult.result : null;

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (Number(epsKm) <= 0 || Number(cellKm) <= 0) {
      setError('Enter a neighborhood radius and grid cell size greater than zero.');
      return;
    }
    setBusy(true);
    setError('');
    setSavedResult(undefined);
    try {
      const data = await runTemporalSplitEvaluation({
        cutoff_date: cutoffDate,
        municipality: municipality || undefined,
        crime_type: crimeType || undefined,
        eps_km: Number(epsKm),
        min_samples: Number(minSamples),
        cell_km: Number(cellKm),
      });
      setSavedResult({ selection, result: data });
    } catch (err) {
      let message = 'Could not run the temporal split. Check the cutoff date and filters.';
      if (axios.isAxiosError(err) && typeof err.response?.data?.detail === 'string') {
        message = err.response.data.detail;
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-divider p-3 sm:p-4">
      <p className="text-sm text-muted-ink">
        Compare earlier hotspots with incidents reported on or after the cutoff. The check uses all available years
        around that date, with municipality and crime type as its filters.
      </p>
      <ScopeSummary scope={{ municipality, crime_type: crimeType }} />
      <form onSubmit={run} className="space-y-3"
        onInvalid={(event) => {
          const settings = event.target instanceof HTMLInputElement ? event.target.closest('details') : null;
          if (settings) settings.open = true;
        }}>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <legend className="sr-only">Later reports check</legend>
          <label className="block max-w-xs">
            <span className="ui-label">Cutoff date</span>
            <input type="date" value={cutoffDate} required onChange={e => setCutoffDate(e.target.value)} className="ui-control" />
          </label>
          <details className="rounded-lg bg-workspace p-3">
            <summary className="cursor-pointer text-sm font-semibold text-ink">Analysis settings</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label>
                <span className="ui-label">Municipality</span>
                <select value={municipality} onChange={e => setMunicipality(e.target.value)} className="ui-control">
                  <option value="">All municipalities</option>
                  {PPALMA_MUNICIPALITIES.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              <label>
                <span className="ui-label">Crime type</span>
                <select value={crimeType} onChange={e => setCrimeType(e.target.value)} className="ui-control">
                  <option value="">All crime types</option>
                  {CRIME_TYPES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label>
                <span className="ui-label">Neighborhood radius (km)</span>
                <input type="number" step="any" min="0" max="50" required value={epsKm}
                  onChange={e => setEpsKm(e.target.value)} className="ui-control" />
              </label>
              <label>
                <span className="ui-label">Minimum samples</span>
                <input type="number" step="1" min="2" max="50" required value={minSamples}
                  onChange={e => setMinSamples(e.target.value)} className="ui-control" />
              </label>
              <label>
                <span className="ui-label">Grid cell size (km)</span>
                <input type="number" step="any" min="0" max="50" required value={cellKm}
                  onChange={e => setCellKm(e.target.value)} className="ui-control" />
              </label>
            </div>
          </details>
        </fieldset>
        {error && <p role="alert" className="ui-alert ui-alert-error">{error}</p>}
        <button type="submit" disabled={busy || !cutoffDate} className="ui-button ui-button-primary">
          {busy ? 'Running check…' : 'Run check'}
        </button>
      </form>

      {result && (
        <div className="border-t border-slate-200 pt-3 space-y-3">
          <p className="text-xs text-slate-500">{result.methodology}</p>
          <p className="text-xs text-muted-ink">
            Settings used · {result.eps_km} km radius · {result.min_samples} minimum samples · {result.cell_km} km grid
          </p>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="bg-slate-50 rounded p-2">
              <div className="font-semibold text-slate-700">Training window</div>
              <div>{result.train_period.start} – {result.train_period.end}</div>
              <div>{result.train_period.incident_count} incidents · {result.train_cluster_count} clusters detected</div>
            </div>
            <div className="bg-slate-50 rounded p-2">
              <div className="font-semibold text-slate-700">Test window (held out)</div>
              <div>{result.test_period.start} – {result.test_period.end}</div>
              <div>{result.test_period.incident_count} incidents</div>
            </div>
          </div>

          <table className="text-sm border-collapse w-full">
            <thead>
              <tr>
                <th className="border p-1"></th>
                <th className="border p-1">Later report</th>
                <th className="border p-1">No later report</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border p-1 font-semibold">Earlier hotspot</td>
                <td className="border p-1 text-center bg-green-50">{result.true_positives} (TP)</td>
                <td className="border p-1 text-center bg-red-50">{result.false_positives} (FP)</td>
              </tr>
              <tr>
                <td className="border p-1 font-semibold">Other observed cell</td>
                <td className="border p-1 text-center bg-red-50">{result.false_negatives} (FN)</td>
                <td className="border p-1 text-center bg-green-50">{result.true_negatives} (TN)</td>
              </tr>
            </tbody>
          </table>

          <div className="grid grid-cols-3 gap-3 text-center text-sm">
            <div className="bg-slate-50 rounded p-2">
              <div className="text-xs text-slate-500">Precision</div>
              <div className="font-semibold text-slate-900">{result.precision_percent.toFixed(1)}%</div>
            </div>
            <div className="bg-slate-50 rounded p-2">
              <div className="text-xs text-slate-500">Recall</div>
              <div className="font-semibold text-slate-900">{result.recall_percent.toFixed(1)}%</div>
            </div>
            <div className="bg-slate-900 text-white rounded p-2">
              <div className="text-xs text-slate-300">F1 (algorithmic score)</div>
              <div className="font-semibold">{result.f1_score_percent.toFixed(1)}%</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button onClick={() => downloadCsvText(result.predictions_csv, 'temporal_split_predictions.csv')}
              className="border border-slate-300 rounded px-3 py-1.5 text-xs font-semibold">
              Download predictions.csv
            </button>
            <button onClick={() => downloadCsvText(result.reference_csv, 'temporal_split_reference.csv')}
              className="border border-slate-300 rounded px-3 py-1.5 text-xs font-semibold">
              Download reference.csv
            </button>
          </div>
          <p className="text-xs text-slate-500">
            These CSV files contain the prediction and reference labels for this run. The 90/10 workbook
            also requires actual functional test outcomes and documented reference provenance.
          </p>
        </div>
      )}
    </div>
  );
}
