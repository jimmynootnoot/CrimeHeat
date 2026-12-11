import { useEffect, useState } from 'react';
import { fetchBarangays, fetchYearsAvailable } from '../../api/endpoints';
import { CRIME_TYPES, PPALMA_MUNICIPALITIES, type IncidentFilters } from '../../types';
import { ErrorState } from './ErrorState';

export function IncidentScopeFields({ scope, onChange }: {
  scope: IncidentFilters;
  onChange: (scope: IncidentFilters) => void;
}) {
  const municipality = scope.municipality;
  const [barangays, setBarangays] = useState<{ municipality: string; names: string[] }>();
  const [years, setYears] = useState<number[]>([]);
  const [yearsError, setYearsError] = useState(false);
  const [failedMunicipality, setFailedMunicipality] = useState<string>();
  const [revision, setRevision] = useState(0);
  const available = barangays?.municipality === municipality ? barangays?.names ?? [] : [];

  useEffect(() => {
    let active = true;
    fetchYearsAvailable().then((items) => {
      if (active) { setYears(items); setYearsError(false); }
    }).catch(() => { if (active) setYearsError(true); });
    return () => { active = false; };
  }, [revision]);

  useEffect(() => {
    if (!municipality) return;
    let active = true;
    fetchBarangays(municipality).then((names) => {
      if (active) { setBarangays({ municipality, names }); setFailedMunicipality(undefined); }
    }).catch(() => { if (active) setFailedMunicipality(municipality); });
    return () => { active = false; };
  }, [municipality, revision]);

  return (
    <>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label>
          <span className="ui-label">Municipality</span>
          <select className="ui-control" value={municipality ?? ''}
            onChange={(e) => onChange({ ...scope, municipality: e.target.value || undefined, barangay: undefined })}>
            <option value="">All six municipalities</option>
            {PPALMA_MUNICIPALITIES.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>
          <span className="ui-label">Barangay</span>
          <select className="ui-control" value={scope.barangay ?? ''} disabled={!municipality}
            onChange={(e) => onChange({ ...scope, barangay: e.target.value || undefined })}>
            <option value="">{municipality ? 'All barangays' : 'Select a municipality'}</option>
            {scope.barangay && !available.includes(scope.barangay) && <option>{scope.barangay}</option>}
            {available.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>
          <span className="ui-label">Crime type</span>
          <select className="ui-control" value={scope.crime_type ?? ''}
            onChange={(e) => onChange({ ...scope, crime_type: e.target.value || undefined })}>
            <option value="">All crime types</option>
            {CRIME_TYPES.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>
          <span className="ui-label">Reporting year</span>
          <select className="ui-control" value={scope.year ?? ''}
            onChange={(e) => onChange({ ...scope, year: e.target.value ? Number(e.target.value) : undefined })}>
            <option value="">All years</option>
            {scope.year && !years.includes(scope.year) && <option>{scope.year}</option>}
            {years.map((year) => <option key={year}>{year}</option>)}
          </select>
        </label>
      </div>
      {(yearsError || (municipality && municipality === failedMunicipality)) && (
        <ErrorState message="Some filter options could not load." onRetry={() => setRevision((value) => value + 1)} />
      )}
    </>
  );
}
