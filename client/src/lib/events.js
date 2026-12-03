import { notifyUnauthorized, tokenStore } from './api.js';

/**
 * Subscribes to /api/events (server-sent events) and calls onEvent(name) for
 * each event. Uses fetch rather than EventSource so the JWT travels in the
 * Authorization header instead of the URL. Reconnects with backoff if the
 * connection drops. Returns an unsubscribe function.
 */
export function subscribeEvents(onEvent, { onStatus } = {}) {
  let stopped = false;
  let controller;
  let retry = 1000;
  let timer;

  const connect = async () => {
    controller = new AbortController();
    try {
      const res = await fetch('/api/events', {
        headers: { Authorization: `Bearer ${tokenStore.get()}` },
        signal: controller.signal,
      });
      if (res.status === 401) {
        stopped = true;
        return notifyUnauthorized();
      }
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let i;
        while ((i = buffer.indexOf('\n\n')) >= 0) {
          const name = buffer.slice(0, i).match(/^event: (.+)$/m)?.[1];
          buffer = buffer.slice(i + 2);
          if (name === 'ready') {
            retry = 1000;
            onStatus?.(true);
          }
          if (name) onEvent(name);
        }
      }
    } catch {
      /* network error or aborted: fall through to reconnect */
    }
    onStatus?.(false);
    if (!stopped) {
      timer = setTimeout(connect, retry);
      retry = Math.min(retry * 2, 30_000);
    }
  };

  connect();
  return () => {
    stopped = true;
    clearTimeout(timer);
    controller?.abort();
  };
}
