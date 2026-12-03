import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { timeAgo } from '../lib/format.js';
import { BellIcon } from './Icons.jsx';

// Live events normally trigger reloads; polling is only a safety net while disconnected.
const POLL_MS = 15_000;
const dot = {
  submitted: 'bg-amber-400', approved: 'bg-emerald-500', rejected: 'bg-rose-500', archived: 'bg-slate-400', restored: 'bg-sky-500',
};

/**
 * Bell lives in the sticky header, so it stays put while the page scrolls.
 * The dropdown is absolutely positioned under the bell, capped to the viewport
 * height and scrolls internally, so it never pushes or overlaps page content.
 */
export default function NotificationBell({ reloadKey, live, onChange, onOpenDocument }) {
  const [data, setData] = useState({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const lastSeen = useRef(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api('/notifications')
        .then((d) => {
          if (!alive) return;
          setData(d);
          const newest = d.items[0]?.id ?? 0;
          // While polling, a new notification is the only sign that a document changed status.
          // (When live, the server sends a separate "documents" event for that.)
          if (!live && lastSeen.current !== null && newest !== lastSeen.current) onChange?.();
          lastSeen.current = newest;
        })
        .catch(() => {});
    load();
    const t = live ? null : setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [onChange, reloadKey, live]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e.key === 'Escape' || (e.type === 'mousedown' && !ref.current?.contains(e.target))) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const markAll = async () => {
    await api('/notifications/read-all', { method: 'POST' });
    setData((d) => ({ unread: 0, items: d.items.map((n) => ({ ...n, read: true })) }));
  };

  const openItem = async (n) => {
    if (!n.read) {
      await api(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
      setData((d) => ({
        unread: Math.max(0, d.unread - 1),
        items: d.items.map((x) => (x.id === n.id ? { ...x, read: true } : x)),
      }));
    }
    setOpen(false);
    if (n.documentId) onOpenDocument?.(n.documentId);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        aria-label={`Notifications${data.unread ? `, ${data.unread} unread` : ''}`}
        aria-expanded={open}
      >
        <BellIcon className="h-6 w-6" />
        {data.unread > 0 && (
          <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white">
            {data.unread > 9 ? '9+' : data.unread}
          </span>
        )}
      </button>

      {open && (
        <div className="animate-fade-in fixed inset-x-3 top-16 z-50 flex max-h-[calc(100vh-5rem)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="font-semibold">Notifications</p>
            {data.unread > 0 && (
              <button onClick={markAll} className="text-sm font-medium text-indigo-600 hover:text-indigo-700">
                Mark all read
              </button>
            )}
          </div>
          <ul className="overflow-y-auto">
            {data.items.length === 0 && (
              <li className="px-4 py-10 text-center text-sm text-slate-400">You're all caught up.</li>
            )}
            {data.items.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => openItem(n)}
                  className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50 ${n.read ? '' : 'bg-indigo-50/50'}`}
                >
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-slate-200' : dot[n.type] ?? 'bg-indigo-500'}`} />
                  <span>
                    <span className="block text-sm text-slate-700">{n.message}</span>
                    <span className="text-xs text-slate-400">{timeAgo(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
