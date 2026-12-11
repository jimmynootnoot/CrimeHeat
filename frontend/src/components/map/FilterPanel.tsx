import { useState } from 'react';
import {
  CRIME_TYPES,
  PERSISTENCE_CATEGORY_LABELS,
  PPALMA_MUNICIPALITIES,
  type AnalysisMetadata,
  type MapFilterState,
  type MapMode,
  type PersistenceCategory,
} from '../../types';
import { InfoIcon } from '../ui/Tooltip';

const PERSISTENCE_CATEGORIES: (PersistenceCategory | 'all')[] = [
  'all',
  'active_persistent',
  'historical_persistent',
  'intermittent',
  'temporary',
];

function activeFilterCount(filters: MapFilterState, mode: MapMode): number {
  let n = 0;
  if (filters.municipality) n++;
  if (filters.barangay) n++;
  if (filters.crime_type) n++;
  if (mode === 'persistence' && filters.persistence_category !== 'all') n++;
  if (mode !== 'persistence' && filters.year !== 'all') n++;
  return n;
}

export function FilterPanel({
  mode,
  filters,
  onChange,
  barangays,
  metadata,
}: {
  mode: MapMode;
  filters: MapFilterState;
  onChange: (filters: MapFilterState) => void;
  barangays: string[];
  metadata: AnalysisMetadata;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const count = activeFilterCount(filters, mode);

  function set<K extends keyof MapFilterState>(key: K, value: MapFilterState[K]) {
    onChange({ ...filters, [key]: value });
  }

  return (
    <div className="ui-panel">
      <button
        onClick={() => setCollapsed((c) => !c)}
        aria-expanded={!collapsed}
        aria-controls="map-filter-fields"
        className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold text-ink"
      >
        <span>
          Filters
          {count > 0 && (
            <span className="ml-1.5 rounded-full bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {count}
            </span>
          )}
        </span>
        <span className="text-xs text-muted-ink">{collapsed ? 'Show' : 'Hide'}</span>
      </button>

      {!collapsed && (
        <div id="map-filter-fields" className="space-y-3 border-t border-divider p-3 text-sm">
          <div>
            <label htmlFor="map-municipality" className="ui-label">Municipality</label>
            <select
              id="map-municipality"
              value={filters.municipality}
              onChange={(e) => onChange({ ...filters, municipality: e.target.value, barangay: '' })}
              className="ui-control"
            >
              <option value="">All six PPALMA municipalities</option>
              {PPALMA_MUNICIPALITIES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="map-barangay" className="ui-label">Barangay</label>
            <select
              id="map-barangay"
              value={filters.barangay}
              onChange={(e) => set('barangay', e.target.value)}
              disabled={barangays.length === 0}
              className="ui-control"
            >
              <option value="">All barangays</option>
              {filters.barangay && !barangays.includes(filters.barangay) && <option>{filters.barangay}</option>}
              {barangays.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="map-crime-type" className="ui-label">Crime type</label>
            <select
              id="map-crime-type"
              value={filters.crime_type}
              onChange={(e) => set('crime_type', e.target.value)}
              className="ui-control"
            >
              <option value="">All crime types</option>
              {CRIME_TYPES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {mode === 'persistence' && (
            <div>
              <label htmlFor="map-persistence-category" className="ui-label">
                Persistence category
              </label>
              <select
                id="map-persistence-category"
                value={filters.persistence_category}
                onChange={(e) => set('persistence_category', e.target.value)}
                className="ui-control"
              >
                {PERSISTENCE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c === 'all' ? 'All categories' : PERSISTENCE_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === 'cluster' && (
            <div className="rounded bg-slate-50 p-2 text-xs text-slate-600">
              <div className="flex items-center justify-between">
                <span>
                  Epsilon (eps)
                  <InfoIcon text="DBSCAN neighborhood radius: points within this distance of each other can join the same cluster." />
                </span>
                <span className="font-mono font-semibold">
                  {metadata.eps_km !== undefined ? `${metadata.eps_km} km` : '—'}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span>
                  Min samples
                  <InfoIcon text="Minimum number of points within epsilon, including the point itself, to be a core point. Other points may join as border points; points outside all clusters are noise." />
                </span>
                <span className="font-mono font-semibold">{metadata.min_samples ?? '—'}</span>
              </div>
            </div>
          )}

          {mode === 'persistence' && (
            <div className="rounded bg-slate-50 p-2 text-xs text-slate-600">
              <div className="flex items-center justify-between">
                <span>
                  Persistence threshold
                  <InfoIcon text="persistence_score = periods present / total periods analyzed. At/above this threshold a location is 'persistent' (active or historical); below it, 'intermittent' or 'temporary'." />
                </span>
                <span className="font-mono font-semibold">
                  {metadata.persistence_score_threshold !== undefined
                    ? `${Math.round(metadata.persistence_score_threshold * 100)}%`
                    : '—'}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
