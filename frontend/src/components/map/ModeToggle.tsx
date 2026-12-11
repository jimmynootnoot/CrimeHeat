import type { MapMode } from '../../types';

const MODES: { value: MapMode; label: string; description: string }[] = [
  { value: 'incident', label: 'Incidents', description: 'Reported incidents and municipality totals' },
  { value: 'cluster', label: 'Hotspots', description: 'DBSCAN clusters for a period' },
  { value: 'persistence', label: 'Recurring hotspots', description: 'Hotspots recurring across years' },
];

export function ModeToggle({
  mode,
  onChange,
}: {
  mode: MapMode;
  onChange: (mode: MapMode) => void;
}) {
  return (
    <div role="group" aria-label="Map view" className="inline-flex max-w-full gap-0.5 rounded-xl border border-divider bg-workspace p-1">
      {MODES.map((m) => (
        <button
          key={m.value}
          type="button"
          onClick={() => onChange(m.value)}
          aria-pressed={mode === m.value}
          title={m.description}
          className={`rounded-lg px-2 py-2 text-xs leading-tight font-semibold transition-colors sm:px-3 sm:text-sm ${
            mode === m.value
              ? 'bg-accent text-white'
              : 'text-muted-ink hover:bg-white hover:text-ink'
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
