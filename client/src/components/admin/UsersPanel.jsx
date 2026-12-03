import { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { initials } from '../../lib/format.js';
import ConfirmButton from '../ConfirmButton.jsx';
import { SearchIcon } from '../Icons.jsx';

const ROLES = [
  ['employee', 'Employee'],
  ['approver', 'Approver'],
  ['admin', 'Admin'],
];

export default function UsersPanel({ flash }) {
  const { user: me } = useAuth();
  const [users, setUsers] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api('/admin/users').then(setUsers).catch((e) => setError(e.message));
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!users || !q) return users;
    return users.filter((u) => [u.fullName, u.email, u.department].some((v) => v.toLowerCase().includes(q)));
  }, [users, query]);

  const update = async (u, patch, message) => {
    try {
      const updated = await api(`/admin/users/${u.id}`, { method: 'PATCH', body: patch });
      setUsers((list) => list.map((x) => (x.id === u.id ? updated : x)));
      flash(message(updated));
    } catch (e) {
      flash(e.details?.[0]?.message ?? e.message, 'error');
    }
  };

  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!users) return <p className="text-sm text-slate-400">Loading…</p>;

  const active = users.filter((u) => u.isActive).length;

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="px-1 text-sm text-slate-500">
          {users.length} users · {active} active
        </p>
        <label className="relative sm:w-64">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
          <input
            value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search users" aria-label="Search users"
            className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </label>
      </div>

      {shown.length === 0 ? (
        <p className="p-10 text-center text-sm text-slate-400">No users match "{query}".</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {shown.map((u) => {
            const isMe = u.id === me.id;
            return (
              <li key={u.id} className={`flex flex-col gap-3 px-4 py-3.5 md:flex-row md:items-center ${u.isActive ? '' : 'bg-slate-50'}`}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-semibold ${u.isActive ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-200 text-slate-500'}`}>
                    {initials(u.fullName)}
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 truncate font-medium">
                      <span className={`truncate ${u.isActive ? '' : 'text-slate-500'}`}>{u.fullName}</span>
                      {isMe && <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-600">You</span>}
                      {!u.isActive && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">Deactivated</span>}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {u.email} · {u.department} · {u.documentCount} {u.documentCount === 1 ? 'document' : 'documents'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pl-13 md:pl-0">
                  {isMe ? (
                    <span className="text-sm capitalize text-slate-500" title="You can't change your own role">{u.role}</span>
                  ) : (
                    <select
                      value={u.role}
                      aria-label={`Role for ${u.fullName}`}
                      disabled={!u.isActive}
                      onChange={(e) =>
                        update(u, { role: e.target.value }, (x) => `${x.fullName} is now an ${x.role}.`)
                      }
                      className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      {ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  )}
                  {!isMe && (u.isActive ? (
                    <ConfirmButton
                      confirmLabel="Deactivate"
                      onConfirm={() => update(u, { isActive: false }, (x) => `${x.fullName} has been deactivated and signed out.`)}
                      className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                    >
                      Deactivate
                    </ConfirmButton>
                  ) : (
                    <button
                      onClick={() => update(u, { isActive: true }, (x) => `${x.fullName} can sign in again.`)}
                      className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                    >
                      Reactivate
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
