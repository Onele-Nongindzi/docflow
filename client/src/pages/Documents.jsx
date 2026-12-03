import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router';
import DocumentDrawer from '../components/DocumentDrawer.jsx';
import { FileIcon, SearchIcon, UploadIcon } from '../components/Icons.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import UploadModal from '../components/UploadModal.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { timeAgo } from '../lib/format.js';

const VIEWS = {
  directory: { title: 'Document directory', subtitle: 'Approved company documents, plus anything you have submitted.' },
  mine: { title: 'My uploads', subtitle: 'Track the status of documents you have submitted.' },
  review: { title: 'Review queue', subtitle: 'Documents waiting for an approver.' },
  archive: { title: 'Archive', subtitle: 'Documents taken out of circulation. Open one to restore it.' },
};

const EMPTY = {
  directory: ['No documents found', 'Try a different filter, or upload one.'],
  mine: ['No documents found', 'Try a different filter, or upload one.'],
  review: ['Nothing to review', 'New submissions will appear here.'],
  archive: ['The archive is empty', 'Archived documents will appear here.'],
};

const TABS = [
  ['', 'All'],
  ['pending', 'Awaiting approval'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
];

function useDebounced(value, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function Documents({ view }) {
  const { isReviewer } = useAuth();
  const { version, refresh, focusId, clearFocus } = useOutletContext();
  const [status, setStatus] = useState(view === 'review' ? 'pending' : '');
  const [folder, setFolder] = useState('');
  const [folders, setFolders] = useState([]);
  const [query, setQuery] = useState('');
  const [docs, setDocs] = useState(null);
  const [stats, setStats] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState('');
  const q = useDebounced(query);

  useEffect(() => setStatus(view === 'review' ? 'pending' : ''), [view]);
  // Re-read folders on every refresh too, since admins can rename or add them at any time.
  useEffect(() => { api('/documents/folders').then(setFolders); }, [version]);

  useEffect(() => {
    if (focusId) {
      setOpenId(focusId);
      clearFocus();
    }
  }, [focusId, clearFocus]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (folder) params.set('folder', folder);
    if (q) params.set('q', q);
    if (view === 'mine') params.set('mine', 'true');
    if (view === 'archive') params.set('archived', 'true');
    let alive = true;
    api(`/documents?${params}`).then((d) => alive && setDocs(d));
    api('/documents/stats').then((s) => alive && setStats(s));
    return () => { alive = false; };
  }, [status, folder, q, view, version]);

  const flash = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const closeDrawer = useCallback(() => setOpenId(null), []);
  const { title, subtitle } = VIEWS[view];
  const tabs = view === 'review' ? TABS.slice(0, 2) : TABS;

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
        </div>
        {view !== 'archive' && <button onClick={() => setUploading(true)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-700">
          <UploadIcon className="h-4 w-4" /> Upload document
        </button>}
      </div>

      {stats && (view === 'directory' || view === 'mine') && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Total', stats.total, 'text-slate-900'],
            [isReviewer ? 'Awaiting approval' : 'Your pending', stats.pending, 'text-amber-600'],
            ['Approved', stats.approved, 'text-emerald-600'],
            ['Rejected', stats.rejected, 'text-rose-600'],
          ].map(([label, n, color]) => (
            <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <p className={`mt-1 text-2xl font-semibold ${color}`}>{n}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-6 rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-3 md:flex-row md:items-center">
          <div className="flex gap-1 overflow-x-auto" role="tablist">
            {tabs.map(([value, label]) => (
              <button
                key={label} role="tab" aria-selected={status === value} onClick={() => setStatus(value)}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${status === value ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-1 gap-2 md:justify-end">
            <select value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Folder" className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
              <option value="">All folders</option>
              {folders.map((f) => <option key={f}>{f}</option>)}
            </select>
            <label className="relative flex-1 md:max-w-64">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
              <input
                value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search documents"
                aria-label="Search documents"
                className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </label>
          </div>
        </div>

        {docs === null ? (
          <p className="p-10 text-center text-sm text-slate-400">Loading…</p>
        ) : docs.length === 0 ? (
          <div className="p-12 text-center">
            <FileIcon className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 font-medium">{EMPTY[view][0]}</p>
            <p className="text-sm text-slate-400">{EMPTY[view][1]}</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {docs.map((d) => (
              <li key={d.id}>
                <button onClick={() => setOpenId(d.id)} className="flex w-full items-center gap-4 px-4 py-3.5 text-left hover:bg-slate-50">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-600"><FileIcon /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium">{d.title}</span>
                      {d.version > 1 && <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">v{d.version}</span>}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      {d.folder} · {d.uploader.name} · {d.archived ? `archived ${timeAgo(d.archived.at)}` : timeAgo(d.uploadedAt)}
                    </span>
                    {d.status === 'rejected' && d.rejectionReason && (
                      <span className="mt-1 block truncate text-xs text-rose-600">Reason: {d.rejectionReason}</span>
                    )}
                  </span>
                  <StatusBadge status={d.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {uploading && (
        <UploadModal
          onClose={() => setUploading(false)}
          onUploaded={(doc) => {
            setUploading(false);
            refresh();
            flash(`"${doc.title}" submitted. It shows as Awaiting approval until reviewed.`);
          }}
        />
      )}
      {openId && <DocumentDrawer docId={openId} onClose={closeDrawer} onChanged={refresh} />}
      {toast && (
        <div role="status" className="animate-fade-in fixed bottom-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
