import { useCallback, useEffect, useRef, useState } from 'react';

/** Returns [toastElement, flash]. flash(message, tone?) shows a short-lived message. */
export function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);

  const flash = useCallback((message, tone = 'default') => {
    clearTimeout(timer.current);
    setToast({ message, tone });
    timer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  const element = toast && (
    <div
      role="status"
      className={`animate-fade-in fixed bottom-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-lg px-4 py-3 text-sm text-white shadow-lg ${
        toast.tone === 'error' ? 'bg-rose-600' : 'bg-slate-900'
      }`}
    >
      {toast.message}
    </div>
  );
  return [element, flash];
}
