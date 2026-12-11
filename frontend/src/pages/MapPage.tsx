import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PPALMAMap } from '../components/map/PPALMAMap';
import { ModeToggle } from '../components/map/ModeToggle';
import { FilterPanel } from '../components/map/FilterPanel';
import { TimelineControl } from '../components/map/TimelineControl';
import { LayerControl } from '../components/map/LayerControl';
import { MunicipalitySidePanel } from '../components/map/MunicipalitySidePanel';
import { ClusterDetailPanel } from '../components/map/ClusterDetailPanel';
import { PersistenceDetailPanel } from '../components/map/PersistenceDetailPanel';
import { MapLegend } from '../components/map/MapLegend';
import { AnalysisSummary } from '../components/map/AnalysisSummary';
import { YearComparison } from '../components/map/YearComparison';
import { ErrorState } from '../components/ui/ErrorState';
import { ScopeSummary } from '../components/ui/ScopeSummary';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { canonicalMunicipality } from '../lib/taxonomy';
import { incidentScopeSearch, readIncidentScope } from '../utils/incidentScope';
import { PERSISTENCE_CATEGORY_LABELS } from '../types';
import {
  fetchBarangays,
  fetchIncidentSummary,
  fetchMunicipalityStats,
  fetchYearsAvailable,
} from '../api/endpoints';
import type {
  AnalysisMetadata,
  ClusterFeatureProperties,
  MapFilterState,
  MapLayerVisibility,
  MapMode,
  MunicipalityStats,
  PersistenceFeatureProperties,
} from '../types';

const DEFAULT_FILTERS: MapFilterState = {
  municipality: '',
  barangay: '',
  crime_type: '',
  year: 'all',
  cluster_status: 'all',
  persistence_category: 'all',
};

const DEFAULT_LAYERS: MapLayerVisibility = {
  boundaries: true,
  incidents: true,
  clusters: true,
  core: true,
  border: true,
  noise: true,
  persistence: true,
  heatmap: false,
};

const FILTERS_STORAGE_KEY = 'ppalma_last_filters';

function loadStoredFilters(): MapFilterState {
  try {
    const raw = localStorage.getItem(FILTERS_STORAGE_KEY);
    if (!raw) return DEFAULT_FILTERS;
    const saved = JSON.parse(raw) as Partial<MapFilterState>;
    const municipality = canonicalMunicipality(saved.municipality) ?? '';
    return { ...DEFAULT_FILTERS, ...saved, municipality, barangay: municipality ? saved.barangay ?? '' : '' };
  } catch {
    return DEFAULT_FILTERS;
  }
}

type Selection =
  | { kind: 'municipality'; name: string }
  | { kind: 'cluster'; props: ClusterFeatureProperties }
  | { kind: 'persistence'; props: PersistenceFeatureProperties }
  | null;

export function MapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedMode = searchParams.get('mode');
  const mode: MapMode = requestedMode === 'cluster' || requestedMode === 'persistence' ? requestedMode : 'incident';
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);
  const [storedFilters] = useState(loadStoredFilters);
  const filters = useMemo<MapFilterState>(() => {
    if (!searchParams.size) return storedFilters;
    const scope = readIncidentScope(searchParams);
    const category = searchParams.get('category');
    return { ...DEFAULT_FILTERS, municipality: scope.municipality ?? '', barangay: scope.barangay ?? '',
      crime_type: scope.crime_type ?? '', year: scope.year ?? 'all',
      persistence_category: category && Object.hasOwn(PERSISTENCE_CATEGORY_LABELS, category) ? category : 'all',
    };
  }, [searchParams, storedFilters]);
  const debouncedFilters = useDebouncedValue(filters, 300);

  function updateMap(next: MapFilterState, view = mode, replace = false) {
    const params = new URLSearchParams(incidentScopeSearch({ ...next, year: next.year === 'all' ? undefined : next.year }));
    params.set('mode', view);
    if (next.persistence_category !== 'all') params.set('category', next.persistence_category);
    if (params.toString() !== searchParams.toString()) setSearchParams(params, { replace });
  }

  const [layerVisibility, setLayerVisibility] = useState<MapLayerVisibility>(DEFAULT_LAYERS);
  const [years, setYears] = useState<number[]>([]);
  const [barangays, setBarangays] = useState<string[]>([]);
  const countScope = JSON.stringify([
    debouncedFilters.municipality,
    debouncedFilters.barangay,
    debouncedFilters.crime_type,
    mode === 'persistence' ? 'all' : debouncedFilters.year,
  ]);
  const [incidentSummary, setIncidentSummary] = useState<{
    scope: string;
    municipality_breakdown: Record<string, number>;
    bounds: [number, number, number, number] | null;
    focus: [number, number] | null;
  } | null>(null);
  const summaryReady = incidentSummary?.scope === countScope;
  const incidentCounts = summaryReady ? incidentSummary.municipality_breakdown : null;
  const filteredIncidentBounds = summaryReady ? incidentSummary.bounds : null;
  const barangayFocus = summaryReady ? incidentSummary.focus : null;
  const [metadata, setMetadata] = useState<AnalysisMetadata>({});
  const [loadError, setLoadError] = useState(false);
  const [summaryRevision, setSummaryRevision] = useState(0);
  const [layerLoading, setLayerLoading] = useState(false);
  const [layerError, setLayerError] = useState<string | null>(null);
  const [analysisRevision, setAnalysisRevision] = useState(0);

  const [selection, setSelection] = useState<Selection>(null);
  const [municipalityStats, setMunicipalityStats] = useState<MunicipalityStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  useEffect(() => {
    fetchYearsAvailable().then(setYears).catch(() => setYears([]));
  }, []);

  // Persistence spans every analyzed year. Its category filter selects chains,
  // while boundary counts describe the underlying incident scope.
  const countYear = mode === 'persistence' || debouncedFilters.year === 'all' ? undefined : debouncedFilters.year;
  const displayedScope = { ...debouncedFilters, year: countYear };
  const scopeSearch = incidentScopeSearch(displayedScope);
  useEffect(() => {
    const controller = new AbortController();
    setLoadError(false);
    fetchIncidentSummary({
      municipality: debouncedFilters.municipality || undefined,
      barangay: debouncedFilters.barangay || undefined,
      crime_type: debouncedFilters.crime_type || undefined,
      year: countYear,
    }, controller.signal)
      .then((summary) => {
        if (!controller.signal.aborted) {
          setIncidentSummary({
            scope: countScope,
            municipality_breakdown: summary.municipality_breakdown,
            bounds: summary.bounds,
            focus: summary.focus,
          });
        }
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [debouncedFilters.municipality, debouncedFilters.barangay, debouncedFilters.crime_type, countYear, countScope, summaryRevision]);

  useEffect(() => {
    setSelection(null);
    setMetadata({});
    setLayerError(null);
  }, [mode, countScope, analysisRevision]);

  useEffect(() => {
    setSelection((current) => current?.kind === 'persistence' ? null : current);
  }, [debouncedFilters.persistence_category]);

  useEffect(() => {
    try {
      localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filters));
    } catch {
      // URL filters still work when browser storage is unavailable.
    }
  }, [filters]);

  useEffect(() => {
    if (!filters.municipality) {
      setBarangays([]);
      return;
    }
    let active = true;
    setBarangays([]);
    fetchBarangays(filters.municipality)
      .then((items) => { if (active) setBarangays(items); })
      .catch(() => { if (active) setBarangays([]); });
    return () => { active = false; };
  }, [filters.municipality]);

  const selectedMunicipality = selection?.kind === 'municipality' ? selection.name : null;
  useEffect(() => {
    if (!selectedMunicipality) return;
    const controller = new AbortController();
    setMunicipalityStats(null);
    setStatsLoading(true);
    fetchMunicipalityStats(selectedMunicipality, controller.signal)
      .then((stats) => { if (!controller.signal.aborted) setMunicipalityStats(stats); })
      .catch(() => { if (!controller.signal.aborted) setMunicipalityStats(null); })
      .finally(() => { if (!controller.signal.aborted) setStatsLoading(false); });
    return () => controller.abort();
  }, [selectedMunicipality]);

  function closeDrawer() {
    setSelection(null);
    setMunicipalityStats(null);
  }

  return (
    <div className="flex h-full min-h-[26rem] w-full flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-divider bg-paper px-3 py-2.5 sm:px-5">
        <h1 className="text-lg font-bold tracking-tight text-ink sm:text-xl">Crime map</h1>
        <ModeToggle mode={mode} onChange={(view) => updateMap(filters, view)} />
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" aria-controls="ppalma-map-controls" aria-expanded={mobileControlsOpen}
            className="ui-button lg:hidden"
            onClick={() => setMobileControlsOpen((value) => !value)}>
            {mobileControlsOpen ? 'Hide controls' : 'Filters & legend'}
          </button>
          <Link to={`/records${scopeSearch}`} className="ui-button">View records</Link>
          <Link to={`/reports${scopeSearch}`} className="ui-button ui-button-primary">Export</Link>
        </div>
      </header>
      <div className="relative flex min-h-0 flex-1">
        <aside id="ppalma-map-controls" aria-label="Map filters and legend"
          className={`absolute inset-y-2 left-2 z-20 w-[min(18rem,calc(100%-1rem))] flex-col gap-2.5 overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl border border-divider bg-workspace p-3 shadow-surface lg:static lg:flex lg:w-72 lg:shrink-0 lg:rounded-none lg:border-0 lg:border-r lg:shadow-none ${mobileControlsOpen ? 'flex' : 'hidden'}`}>
          <ScopeSummary scope={displayedScope} />
          {loadError && <ErrorState message="Could not load municipality counts." onRetry={() => setSummaryRevision((value) => value + 1)} />}
          {layerError && mode !== 'cluster' && <ErrorState message={layerError} onRetry={() => setAnalysisRevision((value) => value + 1)} />}
          <FilterPanel mode={mode} filters={filters} onChange={(next) => updateMap(next)} barangays={barangays} metadata={metadata} />
          {(mode === 'incident' || mode === 'cluster') && (
            <TimelineControl years={years} value={filters.year} mode={mode}
              onChange={(year, automatic) => updateMap({ ...filters, year }, mode, automatic)} />
          )}
          <details className="ui-panel" open>
            <summary className="cursor-pointer rounded-lg px-3 py-2.5 text-sm font-semibold text-ink">Map legend</summary>
            <MapLegend mode={mode} visibility={layerVisibility} />
          </details>
          {mode === 'cluster' && <AnalysisSummary metadata={metadata} loading={layerLoading || filters !== debouncedFilters} error={layerError} onRetry={() => setAnalysisRevision((v) => v + 1)} />}
          {mode === 'persistence' && layerVisibility.persistence && metadata.observed_years && (
            <section className="ui-panel p-3 text-xs text-muted-ink">
              <p>{metadata.cluster_count ?? 0} hotspot chains across {metadata.observed_years.length} years with reports.</p>
              {(metadata.incidents_excluded ?? 0) > 0 && <p className="mt-1">{metadata.incidents_excluded} approximate or out-of-boundary points were excluded from clustering.</p>}
            </section>
          )}
          <LayerControl mode={mode} visibility={layerVisibility} onChange={setLayerVisibility} />
          <YearComparison years={years} filters={debouncedFilters} />
        </aside>
        <section aria-label="PPALMA interactive map" className="relative isolate min-w-0 flex-1">
          <PPALMAMap
            mode={mode}
            filters={debouncedFilters}
            layerVisibility={layerVisibility}
            activeMunicipality={selection?.kind === 'municipality' ? selection.name : null}
            selectedClusterId={selection?.kind === 'cluster' ? selection.props.cluster_id : null}
            analysisRevision={analysisRevision}
            incidentCounts={incidentCounts}
            filteredIncidentBounds={filteredIncidentBounds}
            barangayFocus={barangayFocus}
            localityBoundsReady={summaryReady}
            onMunicipalityClick={(name) => setSelection({ kind: 'municipality', name })}
            onSelectCluster={(props) => setSelection({ kind: 'cluster', props })}
            onSelectPersistence={(props) => setSelection({ kind: 'persistence', props })}
            onMetadata={setMetadata}
            onLoadingChange={setLayerLoading}
            onError={setLayerError}
          />

          {layerLoading && (mode !== 'incident' || layerVisibility.incidents || layerVisibility.heatmap) && (
            <div role="status" className="absolute bottom-6 left-1/2 z-[1000] -translate-x-1/2 rounded-full bg-slate-900/90 px-4 py-1.5 text-sm text-white shadow-lg">
              {mode === 'incident' ? 'Loading mapped incidents…' : mode === 'cluster' ? 'Loading hotspots…' : 'Loading recurring hotspots…'}
            </div>
          )}

          {selection?.kind === 'municipality' && (
            <MunicipalitySidePanel
              name={selection.name}
              stats={municipalityStats}
              loading={statsLoading}
              onClose={closeDrawer}
            />
          )}
          {selection?.kind === 'cluster' && (
            <ClusterDetailPanel cluster={selection.props} onClose={closeDrawer} />
          )}
          {selection?.kind === 'persistence' && (
            <PersistenceDetailPanel record={selection.props} onClose={closeDrawer}
              scope={displayedScope} />
          )}
        </section>
      </div>
    </div>
  );
}
