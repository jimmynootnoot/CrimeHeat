import { useEffect, useState, useRef, type ChangeEvent, type DragEvent } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { ColumnMappingForm } from '../components/upload/ColumnMappingForm';
import { PageHeader } from '../components/ui/PageHeader';
import {
  commitUpload,
  downloadErrorsCsv,
  fetchUploadLimit,
  uploadPreview,
  validateUpload,
  type UploadPreview,
  type ValidationResult,
} from '../api/endpoints';

type Step = 'select' | 'map' | 'validated' | 'done';

/** Prefer the API's own explanation — it names what actually failed. */
function serverMessage(err: unknown, fallback: string): string {
  const detail = axios.isAxiosError(err) ? err.response?.data?.detail : undefined;
  return typeof detail === 'string' && detail ? detail : fallback;
}

const STEP_LABELS = ['Select file', 'Map columns', 'Review', 'Publish'];
const STEP_INDEX: Record<Step, number> = { select: 0, map: 1, validated: 2, done: 4 };

function StepIndicator({ step, publishing }: { step: Step; publishing: boolean }) {
  const currentIndex = publishing ? 3 : STEP_INDEX[step];
  return (
    <ol aria-label="Import progress" className="ui-panel grid grid-cols-2 gap-2 p-2 text-sm sm:grid-cols-4">
      {STEP_LABELS.map((label, i) => {
        const done = i < currentIndex;
        const active = i === currentIndex;
        return (
          <li key={label} aria-current={active ? 'step' : undefined}
            className={`flex items-center gap-2 rounded-lg px-2.5 py-2 font-semibold ${active ? 'bg-accent-soft text-accent-strong' : 'text-muted-ink'}`}>
            <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full border border-divider text-xs ${active || done ? 'border-accent bg-accent text-white' : 'bg-paper'}`}>
              {done ? '✓' : i + 1}
            </span>
            {label}{done && <span className="sr-only"> completed</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function UploadPage() {
  const [step, setStep] = useState<Step>('select');
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<UploadPreview | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [importedCount, setImportedCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uploadLimit, setUploadLimit] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchUploadLimit(controller.signal)
      .then((limit) => { if (!controller.signal.aborted) setUploadLimit(limit); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  async function loadFile(file: File) {
    if (busy) return;
    if (uploadLimit !== null && file.size > uploadLimit * 1024 * 1024) {
      setError(`This deployment accepts files up to ${uploadLimit} MB.`);
      return;
    }
    setBusy(true);
    setUploadProgress(0);
    setError(null);
    try {
      setFileName(file.name);
      const result = await uploadPreview(file, setUploadProgress);
      setPreview(result);
      setMapping(result.suggested_mapping);
      setStep('map');
    } catch (err) {
      setError(serverMessage(err, 'Could not read this file. Confirm it is a valid CSV or Excel export.'));
    } finally {
      setBusy(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadFile(file);
  }

  async function handleValidate() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const result = await validateUpload(preview.batch_id, mapping);
      setValidation(result);
      setStep('validated');
    } catch (err) {
      setError(serverMessage(err, 'Validation failed. Check the column mapping and try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleCommit() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const result = await commitUpload(preview.batch_id, mapping);
      setImportedCount(result.imported_count);
      setStep('done');
    } catch (err) {
      setError(serverMessage(err, 'Import failed. No rows were committed.'));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setStep('select');
    setFileName(null);
    setPreview(null);
    setMapping({});
    setValidation(null);
    setImportedCount(0);
    setError(null);
  }

  return (
    <div className="ui-page ui-page-narrow">
      <PageHeader title="Import crime records" description="Upload an official PNP export, check the column mapping, and review corrections before publishing." />
      <StepIndicator step={step} publishing={step === 'validated' && busy} />

      {error && (
        <p role="alert" className="ui-alert ui-alert-error">{error}</p>
      )}

      {step === 'select' && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 py-10 text-center transition-colors sm:py-14 ${
            dragActive
              ? 'border-accent bg-accent-soft'
              : 'border-slate-300 bg-paper'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={handleFileChange}
            disabled={busy}
            className="hidden"
          />
          <h2 className="font-semibold text-ink">Select an incident file</h2>
          <p className="text-sm text-muted-ink">Drop a CSV or Excel file here or browse for a file.</p>
          <button type="button" className="ui-button ui-button-primary" disabled={busy}
            onClick={() => fileInputRef.current?.click()}>Browse files</button>
          <p className="text-xs text-muted-ink">CSV, XLSX, XLS{uploadLimit !== null ? ` · up to ${uploadLimit} MB` : ''}</p>
          <p role="status" className={busy ? 'text-sm font-medium text-accent-strong' : 'sr-only'}>
            {busy ? uploadProgress >= 1 ? 'Reading workbook…' : `Uploading file · ${Math.round(uploadProgress * 100)}%` : ''}
          </p>
        </div>
      )}

      {step === 'map' && preview && (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            <span className="font-medium">{fileName}</span> — {preview.row_count} rows detected.
            Review the suggested mapping below.
          </p>
          {preview.notes?.length > 0 && (
            <ul className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-900">
              {preview.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          )}
          <ColumnMappingForm
            sourceColumns={preview.columns}
            mapping={mapping}
            onChange={setMapping}
          />
          <div className="flex gap-3">
            <button
              onClick={handleValidate}
              disabled={busy}
              className="ui-button ui-button-primary"
            >
              {busy ? 'Validating…' : 'Review records'}
            </button>
            <button
              onClick={reset}
              disabled={busy}
              className="ui-button"
            >
              Back
            </button>
          </div>
        </div>
      )}

      {step === 'validated' && validation && (
        <div className="space-y-4">
          <div className="ui-panel p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-ink">Validation report</h2>
              {validation.errors.length > 0 && (
                <button
                  onClick={() => downloadErrorsCsv(validation.errors)}
                  className="ui-button"
                >
                  Download error report (CSV)
                </button>
              )}
            </div>
            <dl className="grid grid-cols-3 gap-2 rounded-lg bg-workspace p-3 text-xs text-muted-ink sm:text-sm">
              <div><dt>Ready to publish</dt><dd className="text-xl font-bold text-accent-strong">{validation.valid_count.toLocaleString()}</dd></div>
              <div><dt>Advisories</dt><dd className="text-xl font-bold text-ink">{validation.warning_count.toLocaleString()}</dd></div>
              <div><dt>Rejected</dt><dd className="text-xl font-bold text-ink">{validation.error_count.toLocaleString()}</dd></div>
            </dl>
            {Object.keys(validation.rejected_by_field ?? {}).length > 0 && (
              <p className="mt-1 text-xs text-slate-500">
                Rejected by reason:{' '}
                {Object.entries(validation.rejected_by_field)
                  .map(([field, count]) => `${field} ${count.toLocaleString()}`)
                  .join(' · ')}
                . Records outside the six PPALMA municipalities, and offences outside the eight
                index crimes, are excluded by design.
              </p>
            )}
            {validation.errors.length > 0 && (
              <div className="mt-3 max-h-80 overflow-y-auto">
                <table className="min-w-full text-xs">
                  <thead className="sticky top-0 bg-white text-left text-slate-500">
                    <tr>
                      <th className="py-1 pr-4">Row</th>
                      <th className="py-1 pr-4">Field</th>
                      <th className="py-1">Issue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validation.errors.slice(0, 50).map((err, idx) => (
                      <tr key={idx} className="border-t border-slate-100">
                        <td className="py-1 pr-4">{err.row}</td>
                        <td className="py-1 pr-4 font-mono">{err.field}</td>
                        <td
                          className={`py-1 ${
                            err.severity === 'warning' ? 'text-amber-700' : 'text-red-600'
                          }`}
                        >
                          {err.message}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {validation.errors.length > 50 && (
                  <p className="mt-2 text-xs text-slate-400">
                    Showing first 50 of {validation.errors.length} errors — download the CSV for
                    the full list.
                  </p>
                )}
              </div>
            )}
          </div>

          {validation.standardizations.length > 0 && (
            <div className="ui-panel p-4">
              <h2 className="font-semibold text-slate-800">
                Standardized values ({validation.standardizations.length} corrections)
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                The importer standardized these values so the file did not have to be cleaned by
                hand. Every change is listed rather than applied silently.
              </p>
              <div className="mt-3 max-h-80 overflow-y-auto">
                <table className="min-w-full text-xs">
                  <thead className="sticky top-0 bg-white text-left text-slate-500">
                    <tr>
                      <th className="py-1 pr-4">Row</th>
                      <th className="py-1 pr-4">Field</th>
                      <th className="py-1 pr-4">From</th>
                      <th className="py-1">To</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validation.standardizations.slice(0, 50).map((fix, idx) => (
                      <tr key={idx} className="border-t border-slate-100">
                        <td className="py-1 pr-4">{fix.row}</td>
                        <td className="py-1 pr-4 font-mono">{fix.field}</td>
                        <td className="py-1 pr-4 text-slate-500 line-through">{fix.from}</td>
                        <td className="py-1 font-medium text-emerald-700">{fix.to}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {validation.standardizations.length > 50 && (
                  <p className="mt-2 text-xs text-slate-400">
                    Showing first 50 of {validation.standardizations.length} corrections.
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleCommit}
              disabled={busy || validation.valid_count === 0}
              className="ui-button ui-button-primary"
            >
              {busy ? 'Publishing…' : `Publish ${validation.valid_count.toLocaleString()} valid ${validation.valid_count === 1 ? 'row' : 'rows'}`}
            </button>
            <button
              onClick={() => setStep('map')}
              disabled={busy}
              className="ui-button"
            >
              Back to mapping
            </button>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="ui-panel space-y-3 p-6">
          <p role="status" className="font-semibold text-accent-strong">
            Published {importedCount.toLocaleString()} incident {importedCount === 1 ? 'record' : 'records'}.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link className="ui-button ui-button-primary" to="/records">View records</Link>
            <button type="button" onClick={reset} className="ui-button">Import another file</button>
          </div>
        </div>
      )}
    </div>
  );
}
