import { TARGET_FIELDS } from '../../api/endpoints';

const REQUIRED_FIELDS = new Set([
  'incident_id',
  'crime_type',
  'incident_date',
  'municipality',
]);

export function ColumnMappingForm({
  sourceColumns,
  mapping,
  onChange,
}: {
  sourceColumns: string[];
  mapping: Record<string, string>;
  onChange: (mapping: Record<string, string>) => void;
}) {
  function setMapping(targetField: string, sourceColumn: string) {
    onChange({ ...mapping, [targetField]: sourceColumn });
  }

  return (
    <div className="ui-panel p-4">
      <h2 className="font-semibold text-slate-800 mb-3">Map columns to the incident schema</h2>
      <p className="mb-4 text-sm text-muted-ink">Provide a barangay or usable coordinates for each incident. A resolved barangay can supply the location when coordinates are missing.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {TARGET_FIELDS.map((field) => (
          <div key={field} className="min-w-0">
            <label htmlFor={`column-${field}`} className="ui-label break-words font-mono">
              {field}
              {REQUIRED_FIELDS.has(field) && <span className="text-red-500"> *</span>}
            </label>
            <select
              id={`column-${field}`}
              value={mapping[field] ?? ''}
              onChange={(e) => setMapping(field, e.target.value)}
              className="ui-control"
            >
              <option value="">— not mapped —</option>
              {sourceColumns.map((col) => (
                <option key={col} value={col}>{col}</option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}
