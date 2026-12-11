import type { LatLngBounds, Map } from 'leaflet';

/** Keep fitted results clear of the edge controls and open detail drawer. */
export function fitResultBounds(map: Map, bounds: LatLngBounds | null, drawerOpen = false) {
  if (!bounds?.isValid()) return;
  const size = map.getSize();
  const sideDrawer = window.matchMedia('(min-width: 40rem)').matches;
  map.fitBounds(bounds, {
    paddingTopLeft: [24, 24],
    paddingBottomRight: sideDrawer ? [drawerOpen ? Math.min(390, size.x * 0.55) : 40, 24]
      : [24, drawerOpen ? size.y * 0.5 : 24],
    maxZoom: 16,
    animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
}
