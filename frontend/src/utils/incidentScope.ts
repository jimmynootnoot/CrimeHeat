import { canonicalMunicipality } from '../lib/taxonomy';
import { CRIME_TYPES, type IncidentFilters, type MapMode } from '../types';

export function readIncidentScope(params: URLSearchParams): IncidentFilters {
  const municipality = canonicalMunicipality(params.get('municipality')) ?? undefined;
  const crime = params.get('crime_type');
  const year = Number(params.get('year'));
  return {
    municipality,
    barangay: municipality ? params.get('barangay') || undefined : undefined,
    crime_type: CRIME_TYPES.find((item) => item === crime),
    year: Number.isInteger(year) && year >= 1 && year <= 9999 ? year : undefined,
  };
}

export function incidentScopeSearch({ municipality, barangay, crime_type, year }: IncidentFilters) {
  const params = new URLSearchParams();
  if (municipality) params.set('municipality', municipality);
  if (municipality && barangay) params.set('barangay', barangay);
  if (crime_type) params.set('crime_type', crime_type);
  if (year) params.set('year', String(year));
  const query = params.toString();
  return query ? `?${query}` : '';
}

export function mapScopePath(scope: IncidentFilters = {}, mode: MapMode = 'incident') {
  const params = new URLSearchParams(incidentScopeSearch(scope));
  params.set('mode', mode);
  return `/map?${params}`;
}
