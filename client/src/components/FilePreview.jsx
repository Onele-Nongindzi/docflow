import { useEffect, useState } from 'react';
import { downloadFile, fetchFile } from '../lib/api.js';
import { formatBytes } from '../lib/format.js';
import { CloseIcon, DownloadIcon, FileIcon } from './Icons.jsx';

const KIND = {
  'application/pdf': 'pdf',
  'image/png': 'image',
  'image/jpeg': 'image',
  'text/plain': 'text',
};
const MAX_TEXT = 200_000; // characters; longer text files are cut off with a note

export const canPreview = (mimeType) => Boolean(KIND[mimeType]);

/**
 * Shows a protected file in the browser. The file is fetched with the user's
 * token and displayed from a blob: URL, so it never sits at a shareable address.
 * Word and Excel files can't be rendered safely in the browser, so they are
 * download-only.
 */
export default function FilePreview({ path, fileName, mimeType, sizeBytes, onClose }) {
  const kind = KIND[mimeType];
  const [url, setUrl] = useState(null);
  const [text, setText] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!kind) return undefined;
    let objectUrl;
    let alive = true;
    fetchFile(path)
      .then(async (blob) => {
        if (!alive) return;
        if (kind === 'text') setText(await blob.text());
        else setUrl((objectUrl = URL.createObjectURL(blob)));
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, kind]);

  // Capture Escape before the drawer underneath sees it, so only the preview closes.
  useEffect(() => {
    const esc = (e) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [onClose]);

  const loading = kind && !error && !url && text === null;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-900/80 p-2 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="animate-fade-in mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-label={`Preview of ${fileName}`}>
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <FileIcon className="h-5 w-5 shrink-0 text-indigo-500" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{fileName}</p>
            {sizeBytes != null && <p className="text-xs text-slate-400">{formatBytes(sizeBytes)}</p>}
          </div>
          <button
            onClick={() => downloadFile(path, fileName).catch((e) => setError(e.message))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
          >
            <DownloadIcon className="h-4 w-4" /> <span className="hidden sm:inline">Download</span>
          </button>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close preview">
            <CloseIcon />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-slate-100">
          {error && <p className="p-10 text-center text-sm text-rose-600">{error}</p>}
          {loading && <p className="p-10 text-center text-sm text-slate-400">Loading preview…</p>}
          {!kind && !error && (
            <div className="p-12 text-center">
              <FileIcon className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-3 font-medium">No preview for this file type</p>
              <p className="text-sm text-slate-500">Download it to open it in Word or Excel.</p>
            </div>
          )}
          {kind === 'image' && url && (
            <div className="grid min-h-full place-items-center p-4">
              <img src={url} alt={fileName} className="max-h-full max-w-full rounded shadow" />
            </div>
          )}
          {kind === 'pdf' && url && <iframe src={url} title={fileName} className="h-full w-full border-0 bg-white" />}
          {kind === 'text' && text !== null && (
            <pre className="min-h-full whitespace-pre-wrap break-words bg-white p-6 font-mono text-sm text-slate-800">
              {text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n\n… (preview truncated, download for the full file)` : text}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
