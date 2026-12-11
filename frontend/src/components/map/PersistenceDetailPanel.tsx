import { Link } from 'react-router-dom';
import {
  PERSISTENCE_CATEGORY_DESCRIPTIONS,
  PERSISTENCE_CATEGORY_LABELS,
  type PersistenceFeatureProperties,
  type IncidentFilters,
} from '../../types';
import { DetailDrawer } from './DetailDrawer';
import { incidentScopeSearch } from '../../utils/incidentScope';

export function PersistenceDetailPanel({
  record,
  onClose,
  scope,
}: {
  record: PersistenceFeatureProperties;
  onClose: () => void;
  scope: IncidentFilters;
}) {
  const recordScope = incidentScopeSearch({
    ...scope,
    municipality: record.municipality,
    barangay: scope.municipality === record.municipality ? scope.barangay : undefined,
    year: undefined,
  });
  return (
    <DetailDrawer
      title={record.municipality}
      subtitle={PERSISTENCE_CATEGORY_LABELS[record.category]}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded bg-slate-50 p-3">
          <div className="text-2xl font-bold text-slate-900">
            {Math.round(record.persistence_score * 100)}%
          </div>
          <div className="text-xs text-slate-500">
            Persistence score ({record.period_count} of {record.total_periods_analyzed} years with reports)
          </div>
        </div>
        <div className="rounded bg-slate-50 p-3">
          <div className="text-lg font-bold text-slate-900">
            {record.first_year === record.latest_year ? record.first_year : `${record.first_year}–${record.latest_year}`}
          </div>
          <div className="text-xs text-slate-500">Years detected</div>
        </div>
      </div>

      <div>
        <h3 className="mb-2 font-semibold text-slate-800">Years with reports</h3>
        <ul className="flex flex-wrap gap-1.5">
          {(record.observed_years ?? record.periods_present).map((year) => (
            <li key={year} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
              {year} {record.periods_present.includes(year) ? '· Detected' : '· None detected'}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs text-slate-500">Years without reports in this selection have unknown coverage.</p>

      {record.crime_type && (
        <p className="text-xs text-slate-500">Filtered to crime type: {record.crime_type}</p>
      )}

      <p className="text-xs text-muted-ink">{PERSISTENCE_CATEGORY_DESCRIPTIONS[record.category]}</p>

      <div className="space-y-2 border-t border-divider pt-3">
        <Link to={`/records${recordScope}`} className="ui-button">View municipal records</Link>
        <p className="text-xs text-muted-ink">Opens the municipality’s records across all years. This view includes incidents outside the selected hotspot.</p>
      </div>
    </DetailDrawer>
  );
}
