import { useCallback, useEffect, useState } from 'react';
import { api, downloadDocument } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatBytes, formatDate, timeAgo } from '../lib/format.js';
import ActivityTimeline from './ActivityTimeline.jsx';
import ConfirmButton from './ConfirmButton.jsx';
import FilePreview, { canPreview } from './FilePreview.jsx';
import { ArchiveIcon, CloseIcon, DownloadIcon, EyeIcon, FileIcon } from './Icons.jsx';
import ResubmitForm from './ResubmitForm.jsx';
import StatusBadge from './StatusBadge.jsx';
import VersionHistory from './VersionHistory.jsx';

export default function DocumentDrawer({ docId, onClose, onChanged }) {
  const { user, isReviewer, isAdmin } = useAuth();
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [resubmitting, setResubmitting] = useState(false);
  const [preview, setPreview] = useState(null); // { path, fileName, mimeType, sizeBytes }

  useEffect(() => {
    setDoc(null);
    setError('');
    setRejecting(false);
    setReason('');
    setResubmitting(false);
    setPreview(null);
    api(`/documents/${docId}`).then(setDoc).catch((e) => setError(e.message));
    const esc = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [docId, onClose]);

  const decide = async (action) => {
    setBusy(true);
    setError('');
    try {
      const updated = await api(`/documents/${docId}/${action}`, {
        method: 'POST',
        body: action === 'reject' ? { reason } : {},
      });
      setDoc(updated);
      setRejecting(false);
      onChanged();
    } catch (e) {
      setError(e.details?.[0]?.message ?? e.message);
    } finally {
      setBusy(false);
    }
  };

  const setArchived = async (archive) => {
    setError('');
    try {
      setDoc(await api(`/documents/${docId}/${archive ? 'archive' : 'restore'}`, { method: 'POST' }));
      onChanged();
    } catch (e) {
      setError(e.message);
    }
  };

  const closePreview = useCallback(() => setPreview(null), []);
  const archived = Boolean(doc?.archived);
  const isOwner = doc && doc.uploader.id === user.id;
  const canReview = doc && !archived && isReviewer && doc.status === 'pending' && !isOwner;
  const canResubmit = isOwner && !archived && doc.status === 'rejected';
  const canArchive = isOwner || isAdmin;
  const canSeeHistory = isOwner || isReviewer;
  const showVersions = doc && doc.version > 1 && canSeeHistory;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="animate-slide-in flex h-full w-full max-w-md flex-col bg-white shadow-2xl" role="dialog" aria-modal="true" aria-label="Document details">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <p className="text-sm font-medium text-slate-500">Document details</p>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close"><CloseIcon /></button>
        </div>

        {!doc && !error && <p className="p-6 text-sm text-slate-400">Loading…</p>}
        {error && !doc && <p className="p-6 text-sm text-rose-600">{error}</p>}

        {doc && (
          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
            <div>
              <div className="flex items-center gap-2">
                <StatusBadge status={doc.status} />
                {doc.version > 1 && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">Version {doc.version}</span>}
              </div>
              <h2 className="mt-3 text-xl font-semibold">{doc.title}</h2>
              {doc.description && <p className="mt-2 text-sm text-slate-600">{doc.description}</p>}
            </div>

            {archived && (
              <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <ArchiveIcon className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
                <div>
                  <p className="text-sm font-medium text-slate-700">Archived</p>
                  <p className="text-sm text-slate-500">
                    By {doc.archived.by.name} {timeAgo(doc.archived.at)}. It's hidden from the directory{canArchive ? ' until restored' : ''}.
                  </p>
                </div>
              </div>
            )}

            {doc.status === 'rejected' && doc.rejectionReason && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-4">
                <p className="text-sm font-medium text-rose-800">Reason for rejection</p>
                <p className="mt-1 text-sm text-rose-700">{doc.rejectionReason}</p>
                {canResubmit && <p className="mt-2 text-xs text-rose-700/80">Fix the issue and upload a new version below. It goes back to the review queue.</p>}
              </div>
            )}

            {doc.status === 'pending' && doc.version > 1 && doc.changeNote && (
              <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-4">
                <p className="text-sm font-medium text-indigo-900">What changed in version {doc.version}</p>
                <p className="mt-1 text-sm text-indigo-800">{doc.changeNote}</p>
              </div>
            )}

            <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
              <FileIcon className="h-8 w-8 shrink-0 text-indigo-500" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{doc.fileName}</span>
                <span className="text-xs text-slate-400">{formatBytes(doc.sizeBytes)}</span>
              </span>
              {canPreview(doc.mimeType) && (
                <button
                  onClick={() => setPreview({ path: `/documents/${doc.id}/download`, fileName: doc.fileName, mimeType: doc.mimeType, sizeBytes: doc.sizeBytes })}
                  className="rounded-lg p-2 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                  aria-label="Preview" title="Preview"
                >
                  <EyeIcon className="h-5 w-5" />
                </button>
              )}
              <button
                onClick={() => downloadDocument(doc).catch((e) => setError(e.message))}
                className="rounded-lg p-2 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                aria-label="Download" title="Download"
              >
                <DownloadIcon className="h-5 w-5" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <dt className="text-slate-400">Folder</dt><dd>{doc.folder}</dd>
              <dt className="text-slate-400">Uploaded by</dt><dd>{doc.uploader.name}</dd>
              <dt className="text-slate-400">Uploaded</dt><dd title={formatDate(doc.uploadedAt)}>{timeAgo(doc.uploadedAt)}</dd>
              {doc.reviewer && (<><dt className="text-slate-400">Reviewed by</dt><dd>{doc.reviewer.name}</dd></>)}
              {doc.reviewedAt && (<><dt className="text-slate-400">Reviewed</dt><dd>{timeAgo(doc.reviewedAt)}</dd></>)}
            </dl>

            {showVersions && (
              <section>
                <h3 className="mb-3 text-sm font-semibold text-slate-700">Version history</h3>
                <VersionHistory doc={doc} onPreview={setPreview} />
              </section>
            )}

            {canSeeHistory && (
              <section>
                <h3 className="mb-3 text-sm font-semibold text-slate-700">Activity</h3>
                <ActivityTimeline doc={doc} />
              </section>
            )}

            {canArchive && (
              <div className="border-t border-slate-100 pt-4">
                {archived ? (
                  <button onClick={() => setArchived(false)} className="text-sm font-medium text-indigo-600 hover:text-indigo-800">
                    Restore this document
                  </button>
                ) : (
                  <ConfirmButton
                    tone="danger"
                    confirmLabel="Archive"
                    onConfirm={() => setArchived(true)}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-rose-600"
                  >
                    <ArchiveIcon className="h-4 w-4" /> Archive this document
                  </ConfirmButton>
                )}
              </div>
            )}

            {isReviewer && doc.status === 'pending' && doc.uploader.id === user.id && (
              <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">You uploaded this, so another approver needs to review it.</p>
            )}
            {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
          </div>
        )}

        {canResubmit && (
          <div className="border-t border-slate-100 px-6 py-4">
            {resubmitting ? (
              <ResubmitForm
                doc={doc}
                onCancel={() => setResubmitting(false)}
                onDone={(updated) => {
                  setDoc(updated);
                  setResubmitting(false);
                  onChanged();
                }}
              />
            ) : (
              <button onClick={() => setResubmitting(true)} className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
                Upload a new version
              </button>
            )}
          </div>
        )}

        {canReview && (
          <div className="border-t border-slate-100 px-6 py-4">
            {rejecting ? (
              <div className="space-y-3">
                <label className="block text-sm font-medium">Why are you rejecting this?
                  <textarea
                    autoFocus rows={3} value={reason} onChange={(e) => setReason(e.target.value)}
                    placeholder="The uploader will see this reason."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button onClick={() => setRejecting(false)} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Back</button>
                  <button disabled={busy || reason.trim().length < 5} onClick={() => decide('reject')} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50">
                    Confirm rejection
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <button onClick={() => setRejecting(true)} className="flex-1 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-50">Reject</button>
                <button disabled={busy} onClick={() => decide('approve')} className="flex-1 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60">Approve</button>
              </div>
            )}
          </div>
        )}
      </aside>
      {preview && <FilePreview {...preview} onClose={closePreview} />}
    </div>
  );
}
