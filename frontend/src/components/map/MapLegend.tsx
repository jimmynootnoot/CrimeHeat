import { PERSISTENCE_CATEGORY_DESCRIPTIONS, PERSISTENCE_CATEGORY_LABELS, type MapLayerVisibility, type MapMode, type PersistenceCategory } from '../../types';
import { PERSISTENCE_STYLES } from './persistenceStyles';

const CATEGORY_ORDER: PersistenceCategory[] = [
  'active_persistent',
  'historical_persistent',
  'intermittent',
  'temporary',
];

export function MapLegend({ mode, visibility }: { mode: MapMode; visibility: MapLayerVisibility }) {
  return (
    <div className="space-y-2 border-t border-divider p-3 text-xs">
      {mode === 'persistence' && visibility.persistence && (
        <div className="space-y-1">
          <h4 className="mb-1 font-semibold text-slate-700">Persistence category</h4>
          <p className="pb-1 text-slate-500">
            Shaded area = where the hotspot's incidents fall. Badge = persistence score, sized by
            incident count. Click to explore.
          </p>
          {CATEGORY_ORDER.map((cat) => {
            const style = PERSISTENCE_STYLES[cat];
            return (
              <div key={cat} className="flex items-start gap-2">
                <span
                  className="mt-0.5 inline-block h-3 w-4 shrink-0 rounded-sm"
                  style={{
                    backgroundColor: style.fillColor,
                    border: `${style.weight}px ${
                      cat === 'historical_persistent' ? 'dashed' : 'solid'
                    } ${style.color}`,
                    opacity: 0.4 + style.fillOpacity * 0.6,
                  }}
                />
                <span className="text-muted-ink">
                  <strong className="block text-ink">{PERSISTENCE_CATEGORY_LABELS[cat]}</strong>
                  {PERSISTENCE_CATEGORY_DESCRIPTIONS[cat]}
                </span>
              </div>
            );
          })}
          <div className="flex items-center gap-2 pt-1">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-slate-400" />
              <span className="inline-block h-3.5 w-3.5 rounded-full bg-slate-500" />
            </span>
            <span className="text-slate-500">Marker size = incidents in the hotspot</span>
          </div>
          <p className="pt-1 text-[11px] leading-snug text-slate-400">
            Dashed outline marks a historical hotspot — it recurred, then stopped before the
            latest period.
          </p>
        </div>
      )}

      {mode === 'cluster' && (
        <div className="space-y-1">
          <h4 className="mb-1 font-semibold text-slate-700">Cluster view</h4>
          {visibility.clusters && <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full border-2 border-red-700 bg-red-400" />
            <span className="text-slate-600">Badge = incident count; shading = cluster envelope</span>
          </div>}
          {visibility.core && <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-red-600" />
            <span className="text-slate-600">Core point (solid, visible at zoom 13+)</span>
          </div>}
          {visibility.border && <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border-2 border-red-700" />
            <span className="text-slate-600">Border point (in a cluster, not dense itself)</span>
          </div>}
          {visibility.noise && <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-slate-400" />
            <span className="text-slate-600">Noise (not part of any cluster)</span>
          </div>}
          <p className="pt-1 text-slate-500">
            Envelopes enclose member points and may include empty space. Click a cluster to highlight its members.
          </p>
        </div>
      )}

      {mode === 'incident' && (
        <div className="space-y-1">
          <h4 className="mb-1 font-semibold text-slate-700">Incident view</h4>
          {visibility.incidents && <p className="pb-1 text-slate-500">Numbered badges count mapped incidents in the visible area. Zoom in for individual records.</p>}
          {visibility.incidents && <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full border border-slate-500 bg-slate-400 opacity-60" />
            <span className="text-slate-600">Individual incident (colored by crime type)</span>
          </div>}
          {visibility.heatmap && <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-orange-300 opacity-70" />
            <span className="text-slate-600">Heatmap shows visual density of mapped points</span>
          </div>}
          <p className="pt-1 text-muted-ink">Municipality totals also include barangay-level and other approximate locations.</p>
        </div>
      )}

    </div>
  );
}
