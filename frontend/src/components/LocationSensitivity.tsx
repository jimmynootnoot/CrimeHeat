import { useState, type FormEvent } from 'react';
import { isAxiosError } from 'axios';
import { runLocationSensitivity, type LocationSensitivityResult } from '../api/endpoints';
import type { IncidentFilters } from '../types';
import { incidentScopeSearch } from '../utils/incidentScope';

export function LocationSensitivity({ filters }: { filters: IncidentFilters }) {
  const [maskPercent, setMaskPercent] = useState(25);
  const [seed, setSeed] = useState(42);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedResult, setSavedResult] = useState<{ scope: string; result: LocationSensitivityResult } | null>(null);
  const scope = JSON.stringify([incidentScopeSearch(filters), maskPercent, seed]);
  const result = savedResult?.scope === scope ? savedResult.result : null;

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setSavedResult(null);
    try {
      const response = await runLocationSensitivity(filters, maskPercent, seed);
      setSavedResult({ scope, result: response });
    } catch (failure) {
      const detail = isAxiosError(failure) ? failure.response?.data?.detail : null;
      setError(typeof detail === 'string' ? detail : 'Could not run the location experiment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-divider p-3 sm:p-4">
      <p className="text-sm text-muted-ink">
        See how hotspots change when some mapped incidents are placed at their barangay centers.
        The experiment uses the incident report filters.
      </p>
      <form className="space-y-3" onSubmit={run}
        onInvalid={(event) => {
          const settings = event.target instanceof HTMLInputElement ? event.target.closest('details') : null;
          if (settings) settings.open = true;
        }}>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <legend className="sr-only">Location sensitivity inputs</legend>
          <label className="block max-w-xs">
            <span className="ui-label">Share of eligible locations (%)</span>
            <input className="ui-control" type="number" required min={5} max={80}
              value={Number.isNaN(maskPercent) ? '' : maskPercent} onChange={(event) => setMaskPercent(event.target.valueAsNumber)} />
          </label>
          <details className="rounded-lg bg-workspace p-3">
            <summary className="cursor-pointer text-sm font-semibold text-ink">Sample settings</summary>
            <label className="mt-3 block max-w-xs">
              <span className="ui-label">Repeatable sample seed</span>
              <input className="ui-control" type="number" required min={0} max={2147483647}
                value={Number.isNaN(seed) ? '' : seed} onChange={(event) => setSeed(event.target.valueAsNumber)} />
            </label>
            <p className="mt-2 text-xs text-muted-ink">Use the same seed and records to repeat the sample.</p>
          </details>
        </fieldset>
        <button type="submit" disabled={busy} className="ui-button ui-button-primary">
          {busy ? 'Running experiment…' : 'Run sensitivity test'}
        </button>
      </form>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {result && <div aria-live="polite" className="space-y-2 rounded bg-slate-50 p-3 text-sm text-slate-700">
        <p>{result.masked_count.toLocaleString()} of {result.eligible_for_masking.toLocaleString()} eligible locations moved in the simulation.</p>
        <table className="w-full text-left">
          <thead><tr><th scope="col">Measure</th><th scope="col">Baseline</th><th scope="col">Simulated</th></tr></thead>
          <tbody>
            <tr><th scope="row" className="font-normal">Hotspots</th><td>{result.baseline_cluster_count}</td><td>{result.scenario_cluster_count}</td></tr>
            <tr><th scope="row" className="font-normal">Points outside hotspots</th><td>{result.baseline_noise_count}</td><td>{result.scenario_noise_count}</td></tr>
          </tbody>
        </table>
        <p>{result.cluster_membership_changes.toLocaleString()} of {result.incident_count.toLocaleString()} incidents changed between clustered and unclustered.</p>
        <p className="text-xs text-slate-500">
          Input {result.input_fingerprint} · Seed {result.seed} · DBSCAN {result.eps_km} km and {result.min_samples} samples
        </p>
      </div>}
    </div>
  );
}
