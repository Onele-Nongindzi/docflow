import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { formatBytes } from '../lib/format.js';
import { CloseIcon, FileIcon, UploadIcon } from './Icons.jsx';

const ACCEPT = '.pdf,.docx,.xlsx,.png,.jpg,.jpeg,.txt';
const MAX = 10 * 1024 * 1024;

export default function UploadModal({ onClose, onUploaded }) {
  const [folders, setFolders] = useState([]);
  const [form, setForm] = useState({ title: '', description: '', folder: '' });
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    api('/documents/folders').then((f) => {
      setFolders(f);
      setForm((s) => ({ ...s, folder: s.folder || f[0] }));
    });
    const esc = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  const pick = (f) => {
    if (!f) return;
    if (f.size > MAX) return setError('That file is larger than 10 MB.');
    setError('');
    setFile(f);
    if (!form.title) setForm((s) => ({ ...s, title: f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!file) return setError('Choose a file to upload.');
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    fd.append('file', file);
    setBusy(true);
    try {
      const doc = await api('/documents', { method: 'POST', form: fd });
      onUploaded(doc);
    } catch (err) {
      setError(err.details?.[0]?.message ?? err.message);
      setBusy(false);
    }
  };

  const field = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={submit} className="animate-fade-in w-full max-w-lg rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="upload-title">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 id="upload-title" className="text-lg font-semibold">Upload document</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close"><CloseIcon /></button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => (e.preventDefault(), setDrag(true))}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => (e.preventDefault(), setDrag(false), pick(e.dataTransfer.files[0]))}
            className={`flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
              drag ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 hover:border-slate-400'
            }`}
          >
            <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => pick(e.target.files[0])} data-testid="file-input" />
            {file ? (
              <div className="flex items-center gap-3 text-left">
                <FileIcon className="h-8 w-8 text-indigo-500" />
                <div>
                  <p className="text-sm font-medium">{file.name}</p>
                  <p className="text-xs text-slate-400">{formatBytes(file.size)} · click to change</p>
                </div>
              </div>
            ) : (
              <>
                <UploadIcon className="h-8 w-8 text-slate-400" />
                <p className="mt-2 text-sm"><span className="font-medium text-indigo-600">Click to choose</span> or drag a file here</p>
                <p className="text-xs text-slate-400">PDF, Word, Excel, image or text · up to 10 MB</p>
              </>
            )}
          </div>

          <label className="block text-sm font-medium">Title
            <input className={field} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={3} maxLength={120} />
          </label>
          <label className="block text-sm font-medium">Folder
            <select className={field} value={form.folder} onChange={(e) => setForm({ ...form, folder: e.target.value })}>
              {folders.map((f) => <option key={f}>{f}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">Description <span className="font-normal text-slate-400">(optional)</span>
            <textarea className={field} rows={3} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>

          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Your document appears in the directory straight away as <strong>Awaiting approval</strong>. Only you and approvers can see it until it's approved.
          </p>
          {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Cancel</button>
          <button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
            {busy ? 'Uploading…' : 'Submit for approval'}
          </button>
        </div>
      </form>
    </div>
  );
}
