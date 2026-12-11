import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { downloadCsvReport, fetchIncidentSummary, fetchPrintableReport } from '../api/endpoints';
import { EvaluationExport } from '../components/EvaluationExport';
import { TemporalSplitEvaluation } from '../components/TemporalSplitEvaluation';
import { LocationSensitivity } from '../components/LocationSensitivity';
import { PageHeader } from '../components/ui/PageHeader';
import { IncidentScopeFields } from '../components/ui/IncidentScopeFields';
import { ScopeSummary } from '../components/ui/ScopeSummary';
import { useIncidentScope } from '../hooks/useIncidentScope';
import { incidentScopeSearch } from '../utils/incidentScope';
import type { IncidentFilters } from '../types';

export function ReportsPage() {
  const [filters, setFilters] = useIncidentScope();
  const [busy, setBusy] = useState<'csv' | 'html' | null>(null);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState<{ scope: string; message: string }>();
  const [printView, setPrintView] = useState<{ scope: string; html: string }>();
  const printDialog = useRef<HTMLDialogElement>(null);
  const [filterEditorOpen, setFilterEditorOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const scope = incidentScopeSearch(filters);
  const [preview, setPreview] = useState<{ scope: string; revision: number; total: number | null }>();
  const currentPreview = preview?.scope === scope && preview.revision === revision ? preview : undefined;
  const status = completed?.scope === scope ? completed.message : '';
  const printable = printView?.scope === scope ? printView : undefined;

  useEffect(() => {
    const dialog = printDialog.current;
    if (printable && !dialog?.open) dialog?.showModal();
    if (!printable && dialog?.open) dialog.close();
  }, [printable]);

  useEffect(() => {
    const controller = new AbortController();
    fetchIncidentSummary(filters, controller.signal)
      .then(({ total_incidents }) => {
        if (!controller.signal.aborted) setPreview({ scope, revision, total: total_incidents });
      })
      .catch(() => {
        if (!controller.signal.aborted) setPreview({ scope, revision, total: null });
      });
    return () => controller.abort();
  }, [filters, scope, revision]);

  function updateFilters(next: IncidentFilters) {
    setFilters(next);
    setError('');
    setCompleted(undefined);
  }

  async function exportReport(format: 'csv' | 'html') {
    if (busy) return;
    setBusy(format);
    setError('');
    setCompleted(undefined);
    try {
      if (format === 'csv') {
        await downloadCsvReport(filters);
        setCompleted({ scope, message: 'CSV download started.' });
      } else {
        setPrintView({ scope, html: await fetchPrintableReport(filters) });
      }
    } catch {
      setError(format === 'csv' ? 'Could not download the CSV. Try again.' : 'Could not open the printable report. Try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="ui-page ui-page-narrow">
      <PageHeader title="Reports" description="Summarize or export reported incidents from the official PNP dataset." />
      <section className="ui-panel space-y-5 p-4 sm:p-6" aria-labelledby="records-export-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <h2 id="records-export-heading" className="text-lg font-semibold text-ink">Incident report</h2>
            <ScopeSummary scope={filters} />
          </div>
          <button type="button" className="ui-button" aria-controls="report-filters"
            aria-expanded={filterEditorOpen} disabled={busy !== null}
            onClick={() => setFilterEditorOpen((open) => !open)}>
            {filterEditorOpen ? 'Hide filters' : 'Edit filters'}
          </button>
        </div>
        <div id="report-filters" hidden={!filterEditorOpen}>
          {filterEditorOpen && <fieldset disabled={busy !== null} className="min-w-0 space-y-3 rounded-lg bg-workspace p-3">
            <legend className="sr-only">Report filters</legend>
            <IncidentScopeFields scope={filters} onChange={updateFilters} />
            {scope && <button type="button" className="ui-text-link text-sm" onClick={() => updateFilters({})}>Clear filters</button>}
          </fieldset>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="text-sm font-semibold text-ink">
            {!currentPreview ? 'Counting matching incidents…' : currentPreview.total === null ? 'Incident count unavailable.'
              : currentPreview.total === 0 ? 'No incidents match these filters.'
              : `${currentPreview.total.toLocaleString()} matching ${currentPreview.total === 1 ? 'incident' : 'incidents'}`}
          </p>
          {currentPreview?.total === null && <button type="button" className="ui-text-link text-sm"
            onClick={() => setRevision((value) => value + 1)}>Retry count</button>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportReport('html')}
            disabled={busy !== null}
            className="ui-button ui-button-primary"
          >
            {busy === 'html' ? 'Preparing report…' : 'Open printable report'}
          </button>
          <button
            type="button"
            onClick={() => exportReport('csv')}
            disabled={busy !== null}
            className="ui-button"
          >
            {busy === 'csv' ? 'Preparing CSV…' : 'Download CSV'}
          </button>
          <Link className="ui-button" to={`/records${scope}`}>View records</Link>
        </div>
        {error && <p role="alert" className="ui-alert ui-alert-error">{error}</p>}
        <p role="status" className={status ? 'text-sm text-accent-strong' : 'sr-only'}>{status}</p>
      </section>
      <details className="ui-panel">
        <summary className="cursor-pointer rounded-xl px-4 py-3.5 font-semibold text-ink sm:px-6">Hotspot evaluation</summary>
        <div className="space-y-2 border-t border-divider px-4 py-4 sm:px-6">
          <details name="hotspot-evaluation" className="rounded-lg border border-divider">
            <summary className="cursor-pointer rounded-lg px-3 py-2.5 text-sm font-semibold text-ink">Check against later reports</summary>
            <TemporalSplitEvaluation filters={filters} />
          </details>
          <details name="hotspot-evaluation" className="rounded-lg border border-divider">
            <summary className="cursor-pointer rounded-lg px-3 py-2.5 text-sm font-semibold text-ink">Test location sensitivity</summary>
            <LocationSensitivity filters={filters} />
          </details>
          <details name="hotspot-evaluation" className="rounded-lg border border-divider">
            <summary className="cursor-pointer rounded-lg px-3 py-2.5 text-sm font-semibold text-ink">Build a 90/10 evaluation workbook</summary>
            <EvaluationExport />
          </details>
        </div>
      </details>
      <dialog ref={printDialog} aria-labelledby="print-preview-heading"
        className="ui-panel m-auto h-[92dvh] w-[94vw] max-w-6xl overflow-hidden p-0 backdrop:bg-ink/45"
        onClose={() => setPrintView(undefined)}>
        {printable && <div className="flex h-full flex-col">
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-divider px-3 py-2 sm:px-4">
            <h2 id="print-preview-heading" className="font-semibold text-ink">Print preview</h2>
            <button type="button" className="ui-button" onClick={() => printDialog.current?.close()}>Close preview</button>
          </header>
          <iframe title="Printable incident report" sandbox="allow-scripts allow-modals"
            srcDoc={printable.html} className="min-h-0 w-full flex-1 border-0" />
        </div>}
      </dialog>
    </div>
  );
}
