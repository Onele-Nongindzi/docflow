import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import ConfirmButton from '../ConfirmButton.jsx';
import { FolderIcon, PencilIcon, PlusIcon, TrashIcon } from '../Icons.jsx';

const input =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';
const errorOf = (e) => e.details?.[0]?.message ?? e.message;

export default function FoldersPanel({ flash }) {
  const [folders, setFolders] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null); // { id, name }

  useEffect(() => {
    api('/admin/folders').then(setFolders).catch((e) => setError(e.message));
  }, []);

  const sort = (list) => [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  const create = async (e) => {
    e.preventDefault();
    try {
      const folder = await api('/admin/folders', { method: 'POST', body: { name } });
      setFolders((list) => sort([...list, folder]));
      setName('');
      flash(`Folder "${folder.name}" created.`);
    } catch (err) {
      flash(errorOf(err), 'error');
    }
  };

  const rename = async (e) => {
    e.preventDefault();
    const before = folders.find((f) => f.id === editing.id);
    if (editing.name.trim() === before.name) return setEditing(null);
    try {
      const folder = await api(`/admin/folders/${editing.id}`, { method: 'PATCH', body: { name: editing.name } });
      setFolders((list) => sort(list.map((f) => (f.id === folder.id ? folder : f))));
      setEditing(null);
      flash(`"${before.name}" renamed to "${folder.name}".`);
    } catch (err) {
      flash(errorOf(err), 'error');
    }
  };

  const remove = async (folder) => {
    try {
      await api(`/admin/folders/${folder.id}`, { method: 'DELETE' });
      setFolders((list) => list.filter((f) => f.id !== folder.id));
      flash(`Folder "${folder.name}" deleted.`);
    } catch (err) {
      flash(errorOf(err), 'error');
    }
  };

  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!folders) return <p className="text-sm text-slate-400">Loading…</p>;

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <form onSubmit={create} className="flex flex-col gap-2 border-b border-slate-100 p-3 sm:flex-row">
        <input
          value={name} onChange={(e) => setName(e.target.value)} placeholder="New folder name" aria-label="New folder name"
          maxLength={40} className={`${input} flex-1`}
        />
        <button
          disabled={name.trim().length < 2}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <PlusIcon className="h-4 w-4" /> Add folder
        </button>
      </form>

      <ul className="divide-y divide-slate-100">
        {folders.map((f) => (
          <li key={f.id} className="flex items-center gap-3 px-4 py-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600">
              <FolderIcon className="h-5 w-5" />
            </span>
            {editing?.id === f.id ? (
              <form onSubmit={rename} className="flex flex-1 flex-wrap items-center gap-2">
                <input
                  autoFocus onFocus={(e) => e.target.select()}
                  value={editing.name} maxLength={40} aria-label={`New name for ${f.name}`}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}
                  className={`${input} min-w-0 flex-1`}
                />
                <button className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700">Save</button>
                <button type="button" onClick={() => setEditing(null)} className="rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100">
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{f.name}</p>
                  <p className="text-xs text-slate-500">
                    {f.documentCount} {f.documentCount === 1 ? 'document' : 'documents'}
                  </p>
                </div>
                <button
                  onClick={() => setEditing({ id: f.id, name: f.name })}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label={`Rename ${f.name}`} title="Rename"
                >
                  <PencilIcon className="h-4 w-4" />
                </button>
                <ConfirmButton
                  confirmLabel="Delete"
                  onConfirm={() => remove(f)}
                  disabled={f.documentCount > 0}
                  title={f.documentCount > 0 ? 'Only empty folders can be deleted' : 'Delete'}
                  className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                >
                  <TrashIcon className="h-4 w-4" />
                  <span className="sr-only">Delete {f.name}</span>
                </ConfirmButton>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
