import { useRef } from 'react';
import { GeoJSON, useMap } from 'react-leaflet';
import type { FeatureCollection } from 'geojson';
import type { GeoJSON as LeafletGeoJSON, LatLngBounds } from 'leaflet';
import { fitResultBounds } from './mapBounds';

const DEFAULT_STYLE = { color: '#334155', weight: 2, fillColor: '#64748b', fillOpacity: 0.08 };
const ACTIVE_STYLE = { color: '#1d4ed8', weight: 3, fillColor: '#3b82f6', fillOpacity: 0.2 };

export function BoundaryLayer({
  boundaries,
  municipalityBounds,
  onMunicipalityClick,
  activeMunicipality,
  incidentCounts,
}: {
  boundaries: FeatureCollection;
  municipalityBounds: Record<string, LatLngBounds>;
  onMunicipalityClick: (name: string) => void;
  activeMunicipality: string | null;
  incidentCounts: Record<string, number> | null;
}) {
  const map = useMap();
  const countsRef = useRef(incidentCounts);
  countsRef.current = incidentCounts;
  const activeRef = useRef(activeMunicipality);
  activeRef.current = activeMunicipality;

  return (
    <GeoJSON
      data={boundaries}
      style={(feature) => feature?.properties?.name === activeMunicipality ? ACTIVE_STYLE : DEFAULT_STYLE}
      onEachFeature={(feature, layer) => {
        const name = feature.properties.name as string;
        layer.bindTooltip(name, { permanent: true, direction: 'center', className: 'ppalma-label' });
        layer.bindPopup(() => {
          const content = document.createElement('div');
          const count = countsRef.current === null ? null : countsRef.current[name] ?? 0;
          content.textContent = count === null ? name : `${name} · ${count} reported incidents in this selection`;
          return content;
        }, { closeButton: false, autoPan: false });
        layer.on({
          mouseover: (event) => {
            (layer as LeafletGeoJSON).setStyle(ACTIVE_STYLE);
            layer.openPopup(event.latlng);
          },
          mouseout: () => {
            (layer as LeafletGeoJSON).setStyle(activeRef.current === name ? ACTIVE_STYLE : DEFAULT_STYLE);
            layer.closePopup();
          },
          click: () => {
            onMunicipalityClick(name);
            fitResultBounds(map, municipalityBounds[name], true);
          },
        });
      }}
    />
  );
}
