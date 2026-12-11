import { useEffect, useState } from 'react';
import { fetchIncidentSummary } from '../../api/endpoints';
import { PPALMA_MUNICIPALITIES, type MapFilterState } from '../../types';

type Counts = Record<string, number>;

export function YearComparison({ years, filters }: { years: number[]; filters: MapFilterState }) {
  const [open, setOpen] = useState(false);
  const [first, setFirst] = useState<number | null>(null);
  const [second, setSecond] = useState<number | null>(null);
  const [result, setResult] = useState<{ scope: string; before: Counts; after: Counts } | null>(null);
  const [errorScope, setErrorScope] = useState('');
  const [revision, setRevision] = useState(0);
  const beforeYear = first ?? years.at(-2);
  const afterYear = second ?? years.at(-1);
  const { municipality, barangay, crime_type } = filters;
  const scope = JSON.stringify([municipality, barangay, crime_type, beforeYear, afterYear, revision]);
  const ready = open && beforeYear !== undefined && afterYear !== undefined && beforeYear !== afterYear;

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const selected = { municipality: municipality || undefined, barangay: barangay || undefined, crime_type: crime_type || undefined };
    Promise.all([
      fetchIncidentSummary({ ...selected, year: beforeYear }, controller.signal),
      fetchIncidentSummary({ ...selected, year: afterYear }, controller.signal),
    ]).then(([before, after]) => {
      if (!controller.signal.aborted) setResult({ scope, before: before.municipality_breakdown, after: after.municipality_breakdown });
    }).catch(() => { if (!controller.signal.aborted) setErrorScope(scope); });
    return () => controller.abort();
  }, [scope, ready, municipality, barangay, crime_type, beforeYear, afterYear]);

  if (years.length < 2) return null;
  const names = municipality ? [municipality] : PPALMA_MUNICIPALITIES;
  const visible = result?.scope === scope ? result : null;

  return (
    <section className="ui-panel space-y-2 p-3 text-xs">
      <button className="w-full text-left font-semibold text-slate-800" aria-expanded={open}
        onClick={() => setOpen((value) => !value)}>Compare reported incidents by year</button>
      {open && <>
        <div className="flex gap-3 text-slate-600">
          <label className="grid flex-1 gap-1">First year
            <select className="rounded border border-slate-300 p-1" value={beforeYear}
              onChange={(event) => setFirst(Number(event.target.value))}>
              {years.map((year) => <option key={year}>{year}</option>)}
            </select>
          </label>
          <label className="grid flex-1 gap-1">Second year
            <select className="rounded border border-slate-300 p-1" value={afterYear}
              onChange={(event) => setSecond(Number(event.target.value))}>
              {years.map((year) => <option key={year}>{year}</option>)}
            </select>
          </label>
        </div>
        {!ready ? <p className="text-slate-600">Choose two different years.</p>
          : errorScope === scope ? <p role="alert" className="text-red-700">Could not compare years. <button
              className="font-semibold underline" onClick={() => setRevision((value) => value + 1)}>Retry</button></p>
          : !visible ? <p role="status" className="text-slate-600">Loading counts…</p>
          : <>
              <table className="w-full text-left text-slate-700">
                <thead><tr><th scope="col">Municipality</th><th scope="col">{beforeYear}</th><th scope="col">{afterYear}</th><th scope="col">Change</th></tr></thead>
                <tbody>{names.map((name) => {
                  const before = visible.before[name] ?? 0;
                  const after = visible.after[name] ?? 0;
                  const change = after - before;
                  return <tr key={name}><th scope="row" className="py-1 font-normal">{name}</th>
                    <td>{before.toLocaleString()}</td><td>{after.toLocaleString()}</td><td>{change > 0 ? '+' : ''}{change.toLocaleString()}</td></tr>;
                })}</tbody>
              </table>
              <p className="text-slate-500">A zero means no matching reports in the selected data. Reporting coverage can vary between years.</p>
            </>}
      </>}
    </section>
  );
}
