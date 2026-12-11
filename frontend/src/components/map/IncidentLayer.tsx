import { useEffect, useState } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet.markercluster';
import { fetchMapIncidents, type IncidentCountBin } from '../../api/endpoints';
import type { Incident, MapFilterState } from '../../types';
import { locationIcon } from './locationIcon';
import { formatIncidentDate } from '../../utils/incidentDate';

export type HeatPoint = [latitude: number, longitude: number, weight: number];

const CRIME_COLORS: Record<string, string> = {
  Murder: '#6b21a8',
  Homicide: '#7f1d1d',
  'Physical Injury': '#dc2626',
  Rape: '#be185d',
  Robbery: '#ea580c',
  Theft: '#d97706',
  Carnapping: '#0ea5e9',
  'Cattle Rustling': '#047857',
};

function incidentPopup(incident: Incident) {
  const content = document.createElement('div');
  const title = document.createElement('strong');
  const date = formatIncidentDate(incident);
  title.textContent = incident.crime_type;
  content.append(title);
  const lines = [
    date.approximate ? `${date.label} (year only)` : [date.label, incident.incident_time].filter(Boolean).join(' '),
    [incident.barangay, incident.municipality].filter(Boolean).join(', '),
    incident.general_location,
    incident.incident_id,
  ];
  for (const line of lines) {
    if (!line) continue;
    const row = document.createElement('div');
    row.textContent = line;
    content.append(row);
  }
  return content;
}

export function IncidentLayer({
  filters,
  onIncidentsLoaded,
  onLoadingChange,
  onError,
  showMarkers,
}: {
  filters: MapFilterState;
  onIncidentsLoaded: (points: HeatPoint[]) => void;
  onLoadingChange?: (loading: boolean) => void;
  onError?: (error: string | null) => void;
  showMarkers: boolean;
}) {
  const map = useMap();
  const [result, setResult] = useState<{ items: Incident[]; bins: IncidentCountBin[] } | null>(null);
  const { municipality, barangay, crime_type, year } = filters;

  useEffect(() => {
    let request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let lastViewport = '';

    function load() {
      const bounds = map.getBounds();
      const viewport = {
        west: Math.max(-180, bounds.getWest()),
        south: Math.max(-90, bounds.getSouth()),
        east: Math.min(180, bounds.getEast()),
        north: Math.min(90, bounds.getNorth()),
        zoom: Math.floor(map.getZoom()),
      };
      const key = JSON.stringify(viewport);
      if (key === lastViewport || viewport.east <= viewport.west || viewport.north <= viewport.south) return;
      lastViewport = key;
      request?.abort();
      const controller = new AbortController();
      request = controller;
      onLoadingChange?.(true);
      onError?.(null);
      fetchMapIncidents({
        ...viewport,
        municipality: municipality || undefined,
        barangay: barangay || undefined,
        crime_type: crime_type || undefined,
        year: year === 'all' ? undefined : year,
      }, controller.signal).then((response) => {
        if (controller.signal.aborted) return;
        setResult(response);
        const points: HeatPoint[] = response.items.map((item) => [item.latitude, item.longitude, 1]);
        for (const bin of response.bins) points.push([bin.latitude, bin.longitude, bin.count]);
        onIncidentsLoaded(points);
      }).catch(() => {
        if (!controller.signal.aborted) {
          lastViewport = '';
          onError?.('Could not load incidents for the visible area.');
        }
      }).finally(() => {
        if (!controller.signal.aborted) onLoadingChange?.(false);
      });
    }

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(load, 100);
    }

    schedule();
    map.on('moveend', schedule);
    return () => {
      clearTimeout(timer);
      request?.abort();
      map.off('moveend', schedule);
    };
  }, [map, municipality, barangay, crime_type, year, onIncidentsLoaded, onLoadingChange, onError]);

  useEffect(() => {
    if (!result || !showMarkers) return;
    const group = L.markerClusterGroup({
      maxClusterRadius: 38,
      disableClusteringAtZoom: 16,
      showCoverageOnHover: false,
      iconCreateFunction: (cluster) =>
        locationIcon(String(cluster.getChildCount()), '#475569', `${cluster.getChildCount()} nearby incidents`, 30),
    });
    const bins = L.layerGroup();
    for (const bin of result.bins) {
      const label = `${bin.municipality} · ${bin.count} mapped incidents`;
      const marker = L.marker([bin.latitude, bin.longitude], {
        icon: locationIcon(String(bin.count), '#334155', label, 30),
        title: label,
        alt: label,
      });
      marker.on('click', () => map.setView(marker.getLatLng(), Math.min(map.getZoom() + 2, map.getMaxZoom())));
      bins.addLayer(marker);
    }
    for (const incident of result.items) {
      const color = CRIME_COLORS[incident.crime_type] ?? '#64748b';
      const marker = L.marker([incident.latitude, incident.longitude], {
        title: incident.crime_type,
        alt: incident.crime_type,
        icon: L.divIcon({
          className: '',
          html: `<span style="display:block;width:10px;height:10px;background:${color};border-radius:50%;border:1px solid white"></span>`,
          iconSize: [10, 10],
          iconAnchor: [5, 5],
        }),
      });
      marker.bindPopup(() => incidentPopup(incident));
      group.addLayer(marker);
    }
    group.addTo(map);
    bins.addTo(map);
    return () => {
      map.removeLayer(group);
      map.removeLayer(bins);
    };
  }, [map, result, showMarkers]);

  return null;
}
