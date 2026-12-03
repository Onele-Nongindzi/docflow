import { Router } from 'express';

const HEARTBEAT_MS = 25_000;

/** GET /api/events: a server-sent-events stream for the signed-in user. */
export function eventRoutes(hub, { heartbeatMs = HEARTBEAT_MS } = {}) {
  const router = Router();

  router.get('/', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // stop nginx-style proxies from buffering the stream
    });
    res.flushHeaders();
    res.write('retry: 5000\n\nevent: ready\ndata: {}\n\n');

    const unsubscribe = hub.subscribe(req.user.id, res);
    // Comments keep idle connections from being closed by proxies.
    const heartbeat = setInterval(() => res.write(': ping\n\n'), heartbeatMs);
    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  return router;
}
