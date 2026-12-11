import { useEffect, useState, type FormEvent } from 'react';
import axios from 'axios';
import { createUserAccount, fetchUsers, type ManagedUser } from '../api/endpoints';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, type UserRole } from '../types';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { PageHeader } from '../components/ui/PageHeader';

export function AdminPage() {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('pnp_personnel');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function loadUsers() {
    setLoading(true);
    setLoadError(false);
    fetchUsers()
      .then(setUsers)
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }

  useEffect(loadUsers, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const created = await createUserAccount({ email, password, role });
      setUsers((current) => [created, ...current]);
      setEmail('');
      setPassword('');
      setRole('pnp_personnel');
      setSuccess(`${created.email} was created as ${ROLE_LABELS[created.role]}.`);
    } catch (err) {
      const detail = axios.isAxiosError(err) ? err.response?.data?.detail : undefined;
      setError(typeof detail === 'string' ? detail : 'Could not create this account.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ui-page ui-page-narrow">
        <PageHeader title="User management" description="Create accounts and assign access for PNP personnel and administrators." />

        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
          <section className="ui-panel overflow-hidden">
            <div className="border-b border-divider px-4 py-3">
              <h2 className="font-semibold text-slate-900">User accounts</h2>
            </div>
            {loading ? (
              <p role="status" className="p-4 text-sm text-muted-ink">Loading accounts…</p>
            ) : loadError ? (
              <div className="p-4"><ErrorState message="Could not load user accounts." onRetry={loadUsers} /></div>
            ) : users.length === 0 ? (
              <EmptyState title="No accounts found" />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="px-4 py-2">Email</th><th className="px-4 py-2">Role</th><th className="px-4 py-2">Created</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((account) => (
                      <tr key={account.id}>
                        <td className="px-4 py-3 font-medium text-slate-800">{account.email}</td>
                        <td className="px-4 py-3"><span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">{ROLE_LABELS[account.role]}</span></td>
                        <td className="px-4 py-3 text-slate-500">{account.created_at ? new Date(account.created_at).toLocaleDateString() : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <form onSubmit={submit} className="ui-panel h-fit space-y-4 p-4">
            <h2 className="font-semibold text-slate-900">Create account</h2>
            <label className="block text-sm font-medium text-slate-700">Email
              <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="ui-control mt-1" />
            </label>
            <label className="block text-sm font-medium text-slate-700">Temporary password
              <input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} className="ui-control mt-1" />
              <span className="mt-1 block text-xs font-normal text-slate-500">At least 8 characters. Share it securely.</span>
            </label>
            <label className="block text-sm font-medium text-slate-700">Role
              <select value={role} onChange={(event) => setRole(event.target.value as UserRole)} className="ui-control mt-1">
                {(Object.keys(ROLE_LABELS) as UserRole[]).map((value) => <option key={value} value={value}>{ROLE_LABELS[value]}</option>)}
              </select>
              <span className="mt-1 block text-xs font-normal text-slate-500">{ROLE_DESCRIPTIONS[role]}</span>
            </label>
            {error && <p role="alert" className="ui-alert ui-alert-error">{error}</p>}
            {success && <p role="status" className="ui-alert border-accent/20 bg-accent-soft text-accent-strong">{success}</p>}
            <button disabled={saving} className="ui-button ui-button-primary w-full">
              {saving ? 'Creating…' : 'Create account'}
            </button>
          </form>
        </div>
    </div>
  );
}
