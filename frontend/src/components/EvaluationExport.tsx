import { useState } from 'react';
import { apiClient } from '../api/client';
import axios from 'axios';

export function EvaluationExport() {
  const [files, setFiles] = useState<Record<string, File | undefined>>({});
  const [source, setSource] = useState('expert_validated');
  const [validator, setValidator] = useState('');
  const [scope, setScope] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputs = [
    ['predictions_csv', 'System predictions', 'unit_id,predicted_label'],
    ['reference_csv', 'Reference classification', 'unit_id,reference_label'],
    ['functional_tests_csv', 'Functional test outcomes', 'case_code,status'],
  ];

  async function download() {
    setBusy(true);
    setError('');
    try {
      const contents = Object.fromEntries(await Promise.all(inputs.map(async ([key]) => [key, await files[key]!.text()])));
      const response = await apiClient.post('/api/reports/evaluation', {
        ...contents, reference_source: source, validated_by: validator, scope,
      }, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'crimeheat_evaluation_report.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      let message = 'Could not export evaluation. Check the files and try again.';
      if (axios.isAxiosError(err) && err.response?.data instanceof Blob) {
        try {
          const body = JSON.parse(await err.response.data.text());
          if (typeof body.detail === 'string') message = body.detail;
        } catch { /* Keep the readable fallback for non-JSON errors. */ }
      }
      setError(message);
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3 border-t border-divider p-3 sm:p-4">
      <p className="text-sm text-muted-ink">
        Supply three evidence files to combine hotspot agreement and functional test results in one workbook.
        The files define the evaluation scope.
      </p>
      <details className="rounded-lg bg-workspace p-3 text-sm text-muted-ink">
        <summary className="cursor-pointer font-semibold text-ink">CSV requirements and scoring</summary>
        <p className="mt-2">Use 1 for hotspot and 0 for non-hotspot. The prediction and reference files need identical,
          unique unit IDs covering the full evaluation population. Use passed, failed, blocked, or not_run for each test.</p>
        <p className="mt-2">Overall effectiveness weights the F1 score at 90% and the functional pass rate at 10%.
          Only passed tests count as passes. The workbook includes precision, recall, the confusion matrix, and source evidence.</p>
      </details>
      {inputs.map(([key, label, headers]) => (
        <label key={key} className="block">
          <span className="ui-label">{label} <span className="text-xs font-normal text-muted-ink">({headers})</span></span>
          <input type="file" accept=".csv,text/csv" disabled={busy}
            onChange={e => { setFiles(previous => ({ ...previous, [key]: e.target.files?.[0] })); setConfirmed(false); }}
            className="ui-control" />
        </label>
      ))}
      <label className="block">
        <span className="ui-label">Reference source</span>
        <select value={source} onChange={e => { setSource(e.target.value); setConfirmed(false); }} className="ui-control">
          <option value="expert_validated">Expert validated</option>
          <option value="authorized_pnp">Authorized PNP</option>
          <option value="synthetic_demo">Synthetic demonstration only</option>
        </select>
      </label>
      <label className="block">
        <span className="ui-label">Validator and evidence reference</span>
        <input value={validator} onChange={e => { setValidator(e.target.value); setConfirmed(false); }} maxLength={500} className="ui-control" />
      </label>
      <label className="block">
        <span className="ui-label">Evaluation scope</span>
        <textarea value={scope} onChange={e => { setScope(e.target.value); setConfirmed(false); }} maxLength={1000}
          placeholder="Dataset or run, period, area, and what each unit represents" className="ui-control" />
      </label>
      <label className="flex gap-2 text-sm">
        <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
        I confirm these predictions and references cover the same complete population, the reference
        source is accurate, and all planned functional test cases are included.
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button type="button" onClick={download} disabled={busy || !confirmed || !validator.trim() || !scope.trim() || inputs.some(([key]) => !files[key])}
        className="ui-button ui-button-primary">
        {busy ? 'Exporting…' : 'Download evaluation workbook'}
      </button>
    </div>
  );
}
