import { useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { formatBytes } from '../lib/format.js';
import { FileIcon, UploadIcon } from './Icons.jsx';

const ACCEPT = '.pdf,.docx,.xlsx,.png,.jpg,.jpeg,.txt';
const MAX = 10 * 1024 * 1024;

/** Lets the uploader of a rejected document send in a corrected file. */
export default function ResubmitForm({ doc, onDone, onCancel }) {
  const [file, setFile] = useState(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  const pick = (f) => {
    if (!f) return;
    if (f.size > MAX) return setError('That file is larger than 10 MB.');
    setError('');
    setFile(f);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!file) return setError('Choose the updated file.');
    const fd = new FormData();
    fd.append('note', note);
    fd.append('file', file);
    setBusy(true);
    try {
      onDone(await api(`/documents/${doc.id}/resubmit`, { method: 'POST', form: fd }));
    } catch (err) {
      setError(err.details?.[0]?.message ?? err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm font-medium">Upload version {doc.version + 1}</p>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex w-full items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 px-3 py-3 text-left hover:border-indigo-400"
      >
        <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => pick(e.target.files[0])} data-testid="resubmit-file" />
        {file ? (
          <>
            <FileIcon className="h-6 w-6 shrink-0 text-indigo-500" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{file.name}</span>
              <span className="text-xs text-slate-400">{formatBytes(file.size)} · click to change</span>
            </span>
          </>
        ) : (
          <>
            <UploadIcon className="h-6 w-6 shrink-0 text-slate-400" />
            <span className="text-sm"><span className="font-medium text-indigo-600">Choose the updated file</span></span>
          </>
        )}
      </button>
      <label className="block text-sm font-medium">What did you change? <span className="font-normal text-slate-400">(optional)</span>
        <textarea
          rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder="Approvers will see this note."
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
      </label>
      {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Back</button>
        <button disabled={busy || !file} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
          {busy ? 'Submitting…' : 'Resubmit for approval'}
        </button>
      </div>
    </form>
  );
}
