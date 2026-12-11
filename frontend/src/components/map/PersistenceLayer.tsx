import { useEffect, useMemo, useState } from 'react';
import { GeoJSON, useMap } from 'react-leaflet';
import type { FeatureCollection } from 'geojson';
import { geoJSON, Marker as LeafletMarker, type LatLngBounds } from 'leaflet';
import { fetchPersistence } from '../../api/endpoints';
import type { AnalysisMetadata, MapFilterState, PersistenceFeatureProperties } from '../../types';
import { PERSISTENCE_STYLES } from './persistenceStyles';
import { locationIcon, magnitudeSize } from './locationIcon';
import { PERSISTENCE_CATEGORY_LABELS } from '../../types';

export function PersistenceLayer({
  filters,
  onSelectRecord,
  onMetadata,
  onLoadingChange,
  onBoundsChange,
  onError,
}: {
  filters: MapFilterState;
  onSelectRecord: (props: PersistenceFeatureProperties) => void;
  onMetadata?: (meta: AnalysisMetadata) => void;
  onLoadingChange?: (loading: boolean) => void;
  onBoundsChange: (bounds: LatLngBounds | null) => void;
  onError?: (error: string | null) => void;
}) {
  const map = useMap();
  const [data, setData] = useState<FeatureCollection | null>(null);
  const { municipality, barangay, crime_type, persistence_category } = filters;
  const visible = useMemo<FeatureCollection | null>(() => {
    if (!data || persistence_category === 'all') return data;
    return {
      ...data,
      features: data.features.filter((feature) => feature.properties?.category === persistence_category),
    };
  }, [data, persistence_category]);

  useEffect(() => {
    const bounds = visible ? geoJSON(visible).getBounds() : null;
    onBoundsChange(bounds?.isValid() ? bounds : null);
  }, [visible, onBoundsChange]);

  useEffect(() => {
    const controller = new AbortController();
    onLoadingChange?.(true);
    onError?.(null);
    fetchPersistence(
      {
        municipality: municipality || undefined,
        barangay: barangay || undefined,
        crime_type: crime_type || undefined,
      },
      controller.signal
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setData(res);
        if (res.metadata) onMetadata?.(res.metadata);
      })
      .catch(() => {
        if (!controller.signal.aborted) onError?.('Could not load recurring hotspots for this selection.');
      })
      .finally(() => {
        if (!controller.signal.aborted) onLoadingChange?.(false);
      });
    return () => controller.abort();
  }, [municipality, barangay, crime_type, onLoadingChange, onMetadata, onError]);

  if (!visible) return null;

  return (
    <GeoJSON
      key={persistence_category}
      data={visible}
      // The shaded hull is the hotspot's real extent; the badge only labels it.
      style={(feature) => {
        const p = feature?.properties as PersistenceFeatureProperties;
        const base = PERSISTENCE_STYLES[p.category];
        return {
          color: base.color,
          fillColor: base.fillColor,
          weight: base.weight,
          fillOpacity: base.fillOpacity,
          // Historical chains are drawn dashed: they recurred strongly and then
          // stopped, so they read as a past pattern rather than a live one
          // without relying on colour alone to say so.
          dashArray: p.category === 'historical_persistent' ? '6 4' : undefined,
        };
      }}
      pointToLayer={(feature, latlng) => {
        const p = feature.properties as PersistenceFeatureProperties;
        const style = PERSISTENCE_STYLES[p.category];
        const score = `${Math.round(p.persistence_score * 100)}%`;
        const count = p.incident_count ?? 0;
        const label =
          `${p.municipality}: ${PERSISTENCE_CATEGORY_LABELS[p.category]}, ${score} persistence, ` +
          `${count} incidents across ${p.period_count} of ${p.total_periods_analyzed} periods`;
        return new LeafletMarker(latlng, {
          icon: locationIcon(score, style.color, label, magnitudeSize(count)),
          title: label,
          alt: label,
          // Labels sit above the shaded extents regardless of draw order.
          zIndexOffset: 500,
        });
      }}
      onEachFeature={(feature, layer) => {
        const p = feature.properties as PersistenceFeatureProperties;
        const tooltip = document.createElement('div');
        const heading = document.createElement('div');
        heading.textContent = `${p.municipality} · ${PERSISTENCE_CATEGORY_LABELS[p.category]}`;
        const detail = document.createElement('div');
        detail.style.fontWeight = '400';
        detail.textContent =
          `${p.incident_count ?? 0} incidents · present in ${p.period_count} of ` +
          `${p.total_periods_analyzed} years (${p.first_year}–${p.latest_year})`;
        tooltip.append(heading, detail);
        layer.bindTooltip(tooltip, { direction: 'top', className: 'location-tooltip', sticky: true });
        layer.on('click', () => {
          if (layer instanceof LeafletMarker) {
            map.panTo(layer.getLatLng(), { animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches });
          }
          onSelectRecord(p);
        });
      }}
    />
  );
}
