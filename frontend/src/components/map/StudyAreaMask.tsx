import { useMemo } from 'react';
import { Pane, Polygon } from 'react-leaflet';
import type { LatLngTuple } from 'leaflet';
import type { FeatureCollection, MultiPolygon, Polygon as PolygonGeometry } from 'geojson';

const WORLD_RING: LatLngTuple[] = [
  [-85, -190],
  [-85, 190],
  [85, 190],
  [85, -190],
];

export function StudyAreaMask({ boundaries }: { boundaries: FeatureCollection<PolygonGeometry | MultiPolygon> }) {
  const positions = useMemo(() => [
    WORLD_RING,
    ...boundaries.features.flatMap(({ geometry }) => {
      const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
      return polygons.flatMap((polygon) =>
        polygon.map((ring) => ring.map(([longitude, latitude]): LatLngTuple => [latitude, longitude])),
      );
    }),
  ], [boundaries]);

  return (
    <Pane name="ppalma-mask" style={{ zIndex: 610 }}>
      <Polygon
        positions={positions}
        smoothFactor={0}
        className="ppalma-exterior-mask"
        pathOptions={{ stroke: false, fillColor: '#e2e8f0', fillOpacity: 1, fillRule: 'evenodd' }}
      />
    </Pane>
  );
}
