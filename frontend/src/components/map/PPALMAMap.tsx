import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, ZoomControl, useMap } from 'react-leaflet';
import L, { type LatLngBounds } from 'leaflet';
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { fetchMunicipalityBoundaries } from '../../api/endpoints';
import { BoundaryLayer } from './BoundaryLayer';
import { StudyAreaMask } from './StudyAreaMask';
import { IncidentLayer, type HeatPoint } from './IncidentLayer';
import { ClusterLayer } from './ClusterLayer';
import { PersistenceLayer } from './PersistenceLayer';
import { HeatmapLayer } from './HeatmapLayer';
import { ScaleBarControl } from './ScaleBarControl';
import { MapViewControls } from './MapViewControls';
import { fitResultBounds } from './mapBounds';
import { ErrorState } from '../ui/ErrorState';
import type {
  AnalysisMetadata,
  ClusterFeatureProperties,
  MapFilterState,
  MapLayerVisibility,
  MapMode,
  PersistenceFeatureProperties,
} from '../../types';

const PPALMA_CENTER: [number, number] = [7.15, 124.5];

export function PPALMAMap({
  mode,
  filters,
  layerVisibility,
  activeMunicipality,
  selectedClusterId,
  analysisRevision,
  incidentCounts,
  filteredIncidentBounds,
  barangayFocus,
  localityBoundsReady,
  onMunicipalityClick,
  onSelectCluster,
  onSelectPersistence,
  onMetadata,
  onLoadingChange,
  onError,
}: {
  mode: MapMode;
  filters: MapFilterState;
  layerVisibility: MapLayerVisibility;
  activeMunicipality: string | null;
  selectedClusterId: number | null;
  analysisRevision: number;
  incidentCounts: Record<string, number> | null;
  filteredIncidentBounds: [number, number, number, number] | null;
  barangayFocus: [number, number] | null;
  localityBoundsReady: boolean;
  onMunicipalityClick: (name: string) => void;
  onSelectCluster: (props: ClusterFeatureProperties) => void;
  onSelectPersistence: (props: PersistenceFeatureProperties) => void;
  onMetadata: (meta: AnalysisMetadata) => void;
  onLoadingChange?: (loading: boolean) => void;
  onError: (error: string | null) => void;
}) {
  const [boundaries, setBoundaries] = useState<FeatureCollection<Polygon | MultiPolygon> | null>(null);
  const [boundaryError, setBoundaryError] = useState(false);
  const [boundaryRevision, setBoundaryRevision] = useState(0);
  const municipalityBounds = useMemo(() => {
    const bounds: Record<string, LatLngBounds> = {};
    for (const feature of boundaries?.features ?? []) {
      const name = feature.properties?.name as string;
      const featureBounds = L.geoJSON(feature).getBounds();
      bounds[name] = bounds[name] ? bounds[name].extend(featureBounds) : featureBounds;
    }
    return bounds;
  }, [boundaries]);
  const boundaryBounds = useMemo(() => {
    const bounds = L.latLngBounds([]);
    for (const value of Object.values(municipalityBounds)) bounds.extend(value);
    return bounds;
  }, [municipalityBounds]);
  const panBounds = useMemo(() => boundaryBounds.isValid() ? boundaryBounds.pad(0.12) : undefined, [boundaryBounds]);

  useEffect(() => {
    let active = true;
    fetchMunicipalityBoundaries()
      .then((data) => { if (active) setBoundaries(data); })
      .catch(() => { if (active) setBoundaryError(true); });
    return () => { active = false; };
  }, [boundaryRevision]);
  const scope = JSON.stringify([mode, filters.municipality, filters.barangay, filters.crime_type,
    mode === 'persistence' ? 'all' : filters.year, analysisRevision]);
  const [incidentResult, setIncidentResult] = useState<{ scope: string; points: HeatPoint[] } | null>(null);
  const [analysisBounds, setAnalysisBounds] = useState<{ scope: string; bounds: LatLngBounds | null } | null>(null);
  const visiblePoints = incidentResult?.scope === scope ? incidentResult.points : [];
  const handleIncidentsLoaded = useCallback((points: HeatPoint[]) => {
    setIncidentResult({ scope, points });
  }, [scope]);
  const handleBoundsChange = useCallback((bounds: LatLngBounds | null) => {
    setAnalysisBounds({ scope, bounds });
  }, [scope]);
  const visibleBounds = mode === 'incident'
    ? (layerVisibility.incidents || layerVisibility.heatmap) && visiblePoints.length > 0
      ? L.latLngBounds(visiblePoints.map(([lat, lon]) => [lat, lon]))
      : null
    : (mode !== 'persistence' || layerVisibility.persistence) && analysisBounds?.scope === scope ? analysisBounds.bounds : null;

  if (!boundaries) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-200">
        {boundaryError
          ? <ErrorState message="Could not load the six PPALMA boundaries." onRetry={() => {
              setBoundaryError(false);
              setBoundaryRevision((revision) => revision + 1);
            }} />
          : <p role="status" className="text-sm text-slate-600">Loading the PPALMA study area…</p>}
      </div>
    );
  }

  return (
    <MapContainer center={PPALMA_CENTER} zoom={10} maxBounds={panBounds} maxBoundsViscosity={1} scrollWheelZoom zoomControl={false} className="h-full w-full">
      <ZoomControl position="topright" />
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        bounds={boundaryBounds}
        noWrap
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />
      <ScaleBarControl />
      <StudyAreaMask boundaries={boundaries} />
      <StudyAreaZoom bounds={boundaryBounds} />
      {layerVisibility.boundaries && (
        <BoundaryLayer
          boundaries={boundaries}
          municipalityBounds={municipalityBounds}
          onMunicipalityClick={onMunicipalityClick}
          activeMunicipality={activeMunicipality ?? (filters.municipality || null)}
          incidentCounts={incidentCounts}
        />
      )}

      {mode === 'incident' && (layerVisibility.incidents || layerVisibility.heatmap) && (
        <IncidentLayer
          key={scope}
          filters={filters}
          showMarkers={layerVisibility.incidents}
          onIncidentsLoaded={handleIncidentsLoaded}
          onLoadingChange={onLoadingChange}
          onError={onError}
        />
      )}
      {mode === 'incident' && layerVisibility.heatmap && <HeatmapLayer points={visiblePoints} />}

      {mode === 'cluster' && (
        <ClusterLayer
          key={scope}
          filters={filters}
          showClusters={layerVisibility.clusters}
          showCore={layerVisibility.core}
          showBorder={layerVisibility.border}
          showNoise={layerVisibility.noise}
          selectedClusterId={selectedClusterId}
          onSelectCluster={onSelectCluster}
          onMetadata={onMetadata}
          onLoadingChange={onLoadingChange}
          onBoundsChange={handleBoundsChange}
          onError={onError}
        />
      )}

      {mode === 'persistence' && layerVisibility.persistence && (
        <PersistenceLayer
          key={scope}
          filters={filters}
          onSelectRecord={onSelectPersistence}
          onMetadata={onMetadata}
          onLoadingChange={onLoadingChange}
          onBoundsChange={handleBoundsChange}
          onError={onError}
        />
      )}

      <LocalityAutoFit
        municipality={filters.municipality}
        barangay={filters.barangay}
        municipalityBounds={filters.municipality ? municipalityBounds[filters.municipality] ?? null : boundaryBounds}
        filteredIncidentBounds={filteredIncidentBounds}
        barangayFocus={barangayFocus}
        localityBoundsReady={localityBoundsReady}
      />

      <div className="leaflet-bottom leaflet-right" style={{ marginBottom: 30 }}>
        <div className="leaflet-control">
          <MapViewControls boundaryBounds={boundaryBounds} visibleBounds={visibleBounds} />
        </div>
      </div>
    </MapContainer>
  );
}

function StudyAreaZoom({ bounds }: { bounds: LatLngBounds }) {
  const map = useMap();
  useEffect(() => {
    function updateMinZoom() {
      // Ask Leaflet for the fit zoom without using the previous limit as input.
      map.setMinZoom(0);
      const zoom = map.getBoundsZoom(bounds, false, L.point(64, 48));
      if (Number.isFinite(zoom)) map.setMinZoom(Math.max(0, zoom));
    }
    updateMinZoom();
    map.on('resize', updateMinZoom);
    return () => { map.off('resize', updateMinZoom); };
  }, [bounds, map]);
  return null;
}
function LocalityAutoFit({
  municipality,
  barangay,
  municipalityBounds,
  filteredIncidentBounds,
  barangayFocus,
  localityBoundsReady,
}: {
  municipality: string;
  barangay: string;
  municipalityBounds: LatLngBounds | null;
  filteredIncidentBounds: [number, number, number, number] | null;
  barangayFocus: [number, number] | null;
  localityBoundsReady: boolean;
}) {
  const map = useMap();
  const lastFit = useRef('');

  useEffect(() => {
    const localityKey = `${municipality}|${barangay}`;
    if (lastFit.current === localityKey) return;

    if (!municipality) {
      if (municipalityBounds) {
        fitResultBounds(map, municipalityBounds);
        lastFit.current = localityKey;
      }
      return;
    }

    // Use the municipality-qualified official barangay centroid. Incident
    // extents are only a fallback because centroid-placed or generalized
    // records can be displaced from the locality named in the filter.
    if (barangay) {
      if (!localityBoundsReady) return;
      const bounds = barangayFocus
        ? L.latLngBounds(
            [barangayFocus[0] - 0.006, barangayFocus[1] - 0.006],
            [barangayFocus[0] + 0.006, barangayFocus[1] + 0.006],
          )
        : filteredIncidentBounds
          ? L.latLngBounds(
            [filteredIncidentBounds[1], filteredIncidentBounds[0]],
            [filteredIncidentBounds[3], filteredIncidentBounds[2]],
          )
          : municipalityBounds;
      if (bounds) {
        fitResultBounds(map, bounds);
        lastFit.current = localityKey;
      }
      return;
    }

    if (municipalityBounds) {
      fitResultBounds(map, municipalityBounds);
      lastFit.current = localityKey;
    }
  }, [map, municipality, barangay, municipalityBounds, filteredIncidentBounds, barangayFocus, localityBoundsReady]);

  return null;
}
