import type { IncidentFilters } from '../../types';

export function ScopeSummary({ scope }: { scope: IncidentFilters }) {
  return (
    <ul aria-label="Selected data scope" className="flex flex-wrap gap-1.5">
      <li className="ui-chip">{scope.municipality || 'All six municipalities'}</li>
      {scope.barangay && <li className="ui-chip">{scope.barangay}</li>}
      <li className="ui-chip">{scope.crime_type || 'All crime types'}</li>
      <li className="ui-chip">{scope.year ?? 'All years'}</li>
    </ul>
  );
}
