import { useEffect, useState } from 'react';
import { describeEvent, eventDetail } from '../../lib/activity.js';
import { api } from '../../lib/api.js';
import { formatDate, timeAgo } from '../../lib/format.js';

const FILTERS = [
  ['', 'Everything'],
  ['document', 'Documents'],
  ['user', 'Users'],
  ['folder', 'Folders'],
];

const DOT = { document: 'bg-indigo-500', user: 'bg-amber-500', folder: 'bg-emerald-500' };

/** The organisation-wide audit trail: who did what, and when. */
export default function ActivityPanel() {
  const [type, setType] = useState('');
  const [items, setItems] = useState(null);
  const [next, setNext] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const load = (offset) => api(`/admin/activity?${new URLSearchParams({ ...(type && { type }), offset })}`);

  useEffect(() => {
    let alive = true;
    setItems(null);
    load(0)
      .then((page) => alive && (setItems(page.items), setNext(page.nextOffset)))
      .catch((e) => setError(e.message));
    return () => { alive = false; };
  }, [type]); // load() only depends on type

  const more = async () => {
    setLoadingMore(true);
    try {
      const page = await load(next);
      setItems((list) => [...list, ...page.items]);
      setNext(page.nextOffset);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex gap-1 overflow-x-auto border-b border-slate-100 p-3" role="tablist">
        {FILTERS.map(([value, label]) => (
          <button
            key={label} role="tab" aria-selected={type === value} onClick={() => setType(value)}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${type === value ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="p-6 text-sm text-rose-600">{error}</p>}
      {!error && items === null && <p className="p-10 text-center text-sm text-slate-400">Loading…</p>}
      {items?.length === 0 && <p className="p-10 text-center text-sm text-slate-400">Nothing recorded yet.</p>}
      {items?.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {items.map((e) => (
            <li key={e.id} className="flex gap-3 px-4 py-3">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[e.action.split('.')[0]] ?? 'bg-slate-300'}`} />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-slate-700">{describeEvent(e)}</p>
                {eventDetail(e) && <p className="truncate text-xs text-slate-500">{eventDetail(e)}</p>}
              </div>
              <time className="shrink-0 text-xs text-slate-400" dateTime={e.createdAt} title={formatDate(e.createdAt)}>
                {timeAgo(e.createdAt)}
              </time>
            </li>
          ))}
        </ul>
      )}
      {next !== null && items && (
        <div className="border-t border-slate-100 p-3 text-center">
          <button onClick={more} disabled={loadingMore} className="rounded-lg px-4 py-1.5 text-sm font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-60">
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </div>
  );
}
