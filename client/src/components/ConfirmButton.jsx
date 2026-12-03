import { useState } from 'react';

/**
 * A button that asks "are you sure?" inline instead of with window.confirm.
 * The first click swaps it for Confirm / Cancel; the action only runs on Confirm.
 */
export default function ConfirmButton({ onConfirm, children, confirmLabel = 'Confirm', disabled, className = '', tone = 'danger', title }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirmCls = tone === 'danger' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700';

  if (!asking) {
    return (
      <button type="button" disabled={disabled} title={title} onClick={() => setAsking(true)} className={className}>
        {children}
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onConfirm();
          } finally {
            setBusy(false);
            setAsking(false);
          }
        }}
        className={`rounded-lg px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60 ${confirmCls}`}
      >
        {confirmLabel}
      </button>
      <button type="button" onClick={() => setAsking(false)} className="rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100">
        Cancel
      </button>
    </span>
  );
}
