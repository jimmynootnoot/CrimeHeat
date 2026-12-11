import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { deleteIncident, fetchIncidents } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import type { Incident } from '../types';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { SkeletonTableRows } from '../components/ui/Skeleton';
import { PageHeader } from '../components/ui/PageHeader';
import { IncidentScopeFields } from '../components/ui/IncidentScopeFields';
import { ScopeSummary } from '../components/ui/ScopeSummary';
import { useIncidentScope } from '../hooks/useIncidentScope';
import { formatIncidentDate } from '../utils/incidentDate';
import { incidentScopeSearch, mapScopePath } from '../utils/incidentScope';

const PAGE_SIZE = 25;

type SortKey = 'incident_date' | 'crime_type' | 'municipality' | 'barangay';

const SORT_COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'crime_type', label: 'Crime type' },
  { key: 'incident_date', label: 'Date' },
  { key: 'municipality', label: 'Municipality' },
  { key: 'barangay', label: 'Barangay' },
];

const PRECISION_LABELS: Record<string, string> = {
  exact: 'Exact',
  approximate: 'Approximate',
  barangay_level: 'Barangay level',
};

export function RecordsPage() {
  const { isAdmin } = useAuth();
  const [items, setItems] = useState<Incident[]>([]);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useIncidentScope();
  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText, 300);
  const pageScope = JSON.stringify([filters, debouncedSearch]);
  const [pagination, setPagination] = useState({ scope: pageScope, page: 1 });
  const page = pagination.scope === pageScope ? pagination.page : 1;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('incident_date');
  const [sortAsc, setSortAsc] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    fetchIncidents({ ...filters, q: debouncedSearch || undefined, page, page_size: PAGE_SIZE }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setItems(res.items);
        setTotal(res.total);
        const lastPage = Math.max(1, Math.ceil(res.total / PAGE_SIZE));
        if (page > lastPage) setPagination({ scope: pageScope, page: lastPage });
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, filters, debouncedSearch, revision, pageScope]);

  const sortedItems = useMemo(() => {
    const copy = [...items];
    copy.sort((a, b) => {
      const av = a[sortKey] ?? '';
      const bv = b[sortKey] ?? '';
      const cmp = String(av).localeCompare(String(bv));
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [items, sortKey, sortAsc]);

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortAsc((a) => !a);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  async function confirmDelete() {
    if (pendingDeleteId === null || deleting) return;
    setDeleteError('');
    setDeleting(true);
    try {
      await deleteIncident(pendingDeleteId);
      setPendingDeleteId(null);
      setRevision((value) => value + 1);
    } catch {
      setDeleteError('Could not delete this record. Try again.');
    } finally {
      setDeleting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function sortIndicator(key: SortKey) {
    if (key !== sortKey) return null;
    return <span aria-hidden="true" className="ml-1 text-accent">{sortAsc ? '▲' : '▼'}</span>;
  }

  return (
    <div className="ui-page">
      <PageHeader title="Crime records" description="Browse reported incidents and check reporting dates and location precision."
        actions={<>
          <Link to={mapScopePath(filters)} className="ui-button">Open on map</Link>
          <Link to={`/reports${incidentScopeSearch(filters)}`} className="ui-button ui-button-primary">Prepare report</Link>
        </>} />
      <section className="ui-panel space-y-3 p-4 sm:p-5" aria-label="Record filters">
        <IncidentScopeFields scope={filters} onChange={setFilters} />
        <label className="block max-w-sm">
          <span className="ui-label">Search records</span>
          <input type="search" placeholder="Incident ID, barangay, or location" value={searchText}
            onChange={(e) => setSearchText(e.target.value)} className="ui-control" />
        </label>
        <ScopeSummary scope={filters} />
      </section>
      <div className="space-y-1">
        <p role="status" className="text-sm font-semibold text-ink">
          {loading ? 'Loading records…' : error ? '' : `${total.toLocaleString()} matching records`}
        </p>
        {items.some((i) => i.date_precision === 'year_only') && (
          <p className="text-xs text-muted-ink">
            Rows marked <span className="rounded bg-slate-100 px-1 font-medium">year only</span>{' '}
            came from a source that supplied the year but no incident date. They are counted in
            year-based analysis; their day and month are unknown.
          </p>
        )}
      </div>

      {error ? (
        <ErrorState message="Could not load records." onRetry={() => setRevision((value) => value + 1)} />
      ) : (
        <div className="ui-panel overflow-x-auto" tabIndex={0} role="region" aria-label="Incident records table">
          <table className="min-w-full text-sm" aria-busy={loading}>
            <caption className="sr-only">Incident records. Column sorting applies to the current page.</caption>
            <thead className="bg-workspace text-left text-ink">
              <tr>
                <th scope="col" className="whitespace-nowrap px-3 py-3">Incident ID</th>
                {SORT_COLUMNS.map(({ key, label }) => (
                  <th key={key} scope="col" className="px-2"
                    aria-sort={sortKey === key ? (sortAsc ? 'ascending' : 'descending') : undefined}>
                    <button type="button" className="rounded px-1 py-3 text-left whitespace-nowrap hover:text-accent"
                      onClick={() => toggleSort(key)}>{label}{sortIndicator(key)}</button>
                  </th>
                ))}
                <th scope="col" className="whitespace-nowrap px-3 py-3">Location precision</th>
                <th scope="col" className="px-3 py-3">Source</th>
                {isAdmin && <th scope="col" className="px-3 py-3"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {loading && <SkeletonTableRows rows={8} cols={isAdmin ? 8 : 7} />}
              {!loading &&
                sortedItems.map((i) => (
                  <tr key={i.id} className="border-t border-divider/70 hover:bg-workspace">
                    <th scope="row" className="px-3 py-3 text-left font-mono text-xs font-medium">{i.incident_id}</th>
                    <td className="px-3 py-2">{i.crime_type}</td>
                    <td className="px-3 py-2">
                      {(() => {
                        const shown = formatIncidentDate(i);
                        return (
                          <span title={shown.title} className={shown.approximate ? 'text-slate-500' : undefined}>
                            {shown.label}
                            {shown.approximate && (
                              <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] font-medium text-slate-600">
                                year only
                              </span>
                            )}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-2">{i.municipality}</td>
                    <td className="px-3 py-2">{i.barangay}</td>
                    <td className="px-3 py-2">
                      <span className="ui-chip whitespace-nowrap">{PRECISION_LABELS[i.coordinate_precision ?? ''] ?? 'Unspecified'}</span>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-medium ${
                          i.source === 'official'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {i.source === 'official' ? 'Official PNP' : i.source}
                      </span>
                    </td>
                    {isAdmin && <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => { setDeleteError(''); setPendingDeleteId(i.id); }}
                          aria-label={`Delete incident ${i.incident_id}`}
                          className="text-xs text-red-600 hover:underline"
                        >
                          Delete
                        </button>
                    </td>}
                  </tr>
                ))}
            </tbody>
          </table>
          {!loading && sortedItems.length === 0 && (
            <EmptyState title="No records match" description="Try adjusting the search or filters." />
          )}
        </div>
      )}

      {!error && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-ink">
        <span>
          Page {page} of {totalPages}
        </span>
        <div className="flex gap-2">
          <button
            disabled={loading || page <= 1}
            onClick={() => setPagination({ scope: pageScope, page: page - 1 })}
            className="ui-button"
          >
            Previous
          </button>
          <button
            disabled={loading || page >= totalPages}
            onClick={() => setPagination({ scope: pageScope, page: page + 1 })}
            className="ui-button"
          >
            Next
          </button>
        </div>
      </div>}

      <ConfirmDialog
        open={pendingDeleteId !== null}
        title="Delete this incident record?"
        description="This permanently removes the record. This action cannot be undone."
        confirmLabel="Delete"
        busy={deleting}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteId(null)}
      />
    </div>
  );
}
