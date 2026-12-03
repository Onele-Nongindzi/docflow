import { useEffect, useState } from 'react';
import { describeEvent, EVENT_DOT, eventDetail } from '../lib/activity.js';
import { api } from '../lib/api.js';
import { formatDate, timeAgo } from '../lib/format.js';

/** Everything that has happened to one document, oldest first. */
export default function ActivityTimeline({ doc }) {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/documents/${doc.id}/activity`).then(setEvents).catch((e) => setError(e.message));
    // Reload whenever the document changes state.
  }, [doc.id, doc.version, doc.status, doc.archived?.at]);

  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!events) return <p className="text-sm text-slate-400">Loading activity…</p>;
  if (events.length === 0) return <p className="text-sm text-slate-400">No activity recorded yet.</p>;

  return (
    <ol className="space-y-3">
      {events.map((e) => (
        <li key={e.id} className="flex gap-3">
          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${EVENT_DOT[e.action] ?? 'bg-slate-300'}`} />
          <div className="min-w-0">
            <p className="text-sm text-slate-700">{describeEvent(e, { inDocument: true })}</p>
            {eventDetail(e) && <p className="text-xs text-slate-500">{eventDetail(e)}</p>}
            <p className="text-xs text-slate-400" title={formatDate(e.createdAt)}>{timeAgo(e.createdAt)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
