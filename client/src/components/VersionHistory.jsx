import { useEffect, useState } from 'react';
import { api, downloadFile } from '../lib/api.js';
import { formatBytes, formatDate, timeAgo } from '../lib/format.js';
import { canPreview } from './FilePreview.jsx';
import { DownloadIcon, EyeIcon } from './Icons.jsx';
import StatusBadge from './StatusBadge.jsx';

/** Every version of a document, newest first, with the decision each one got. */
export default function VersionHistory({ doc, onPreview }) {
  const [versions, setVersions] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setVersions(null);
    api(`/documents/${doc.id}/versions`).then(setVersions).catch((e) => setError(e.message));
    // Reload when the document moves to a new version or gets a decision.
  }, [doc.id, doc.version, doc.status]);

  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!versions) return <p className="text-sm text-slate-400">Loading history…</p>;

  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {versions.map((v) => (
        <li key={v.version} className="relative">
          <span className={`absolute -left-[26px] top-1 h-3 w-3 rounded-full ring-4 ring-white ${v.current ? 'bg-indigo-500' : 'bg-slate-300'}`} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">Version {v.version}</span>
            {v.current && <span className="text-xs text-slate-400">current</span>}
            <StatusBadge status={v.status} />
          </div>
          <p className="mt-0.5 text-xs text-slate-500" title={formatDate(v.uploadedAt)}>
            Submitted {timeAgo(v.uploadedAt)}
            {v.reviewer && ` · ${v.status === 'approved' ? 'approved' : 'rejected'} by ${v.reviewer.name}`}
          </p>
          {v.changeNote && <p className="mt-1 text-sm text-slate-600">“{v.changeNote}”</p>}
          {v.rejectionReason && <p className="mt-1 text-sm text-rose-700">Reason: {v.rejectionReason}</p>}
          <button
            onClick={() => downloadFile(`/documents/${doc.id}/versions/${v.version}/download`, v.fileName).catch((e) => setError(e.message))}
            className="mt-1.5 inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800"
          >
            <DownloadIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{v.fileName}</span>
            <span className="shrink-0 font-normal text-slate-400">({formatBytes(v.sizeBytes)})</span>
          </button>
          {onPreview && canPreview(v.mimeType) && (
            <button
              onClick={() => onPreview({ path: `/documents/${doc.id}/versions/${v.version}/download`, fileName: v.fileName, mimeType: v.mimeType, sizeBytes: v.sizeBytes })}
              className="ml-3 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-indigo-700"
            >
              <EyeIcon className="h-3.5 w-3.5" /> Preview
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}
