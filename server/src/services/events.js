/**
 * Keeps one server-sent-events stream per open browser tab and pushes small
 * "something changed" signals to them. Events never carry document data: the
 * client re-fetches through the normal, permission-checked endpoints.
 *
 * This is in-memory, so it works for a single server process. Running several
 * instances would need a shared channel (for example Redis pub/sub).
 */
export function createEventHub() {
  const streams = new Map(); // userId -> Set<res>

  const write = (res, { type, ...data }) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);

  return {
    subscribe(userId, res) {
      if (!streams.has(userId)) streams.set(userId, new Set());
      streams.get(userId).add(res);
      return () => {
        const set = streams.get(userId);
        set?.delete(res);
        if (set?.size === 0) streams.delete(userId);
      };
    },
    sendTo(userId, event) {
      for (const res of streams.get(userId) ?? []) write(res, event);
    },
    broadcast(event) {
      for (const set of streams.values()) for (const res of set) write(res, event);
    },
    /** Closes every stream a user has open, e.g. when their account is deactivated. */
    disconnect(userId) {
      for (const res of streams.get(userId) ?? []) res.end();
      streams.delete(userId);
    },
    get connections() {
      let n = 0;
      for (const set of streams.values()) n += set.size;
      return n;
    },
  };
}
