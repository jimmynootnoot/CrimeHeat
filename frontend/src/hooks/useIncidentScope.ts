import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { IncidentFilters } from '../types';
import { incidentScopeSearch, readIncidentScope } from '../utils/incidentScope';

export function useIncidentScope() {
  const [params, setParams] = useSearchParams();
  const scope = useMemo(() => readIncidentScope(params), [params]);

  function setScope(next: IncidentFilters) {
    setParams(incidentScopeSearch(next));
  }

  return [scope, setScope] as const;
}
