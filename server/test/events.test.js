import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

let ctx, server, base;
const open = [];

beforeEach(async () => {
  ctx = await setup();
  server = ctx.app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(async () => {
  for (const c of open.splice(0)) c.abort();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  ctx.cleanup();
});

/** Opens /api/events as `who` and collects event names as they arrive. */
async function connect(who) {
  const controller = new AbortController();
  open.push(controller);
  const res = await fetch(`${base}/api/events`, {
    headers: { Authorization: `Bearer ${ctx.tokens[who]}` },
    signal: controller.signal,
  });
  const stream = { status: res.status, events: [], closed: false };
  if (res.status !== 200) return stream;
  stream.contentType = res.headers.get('content-type');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let i;
        while ((i = buffer.indexOf('\n\n')) >= 0) {
          const name = buffer.slice(0, i).match(/^event: (.+)$/m)?.[1];
          if (name) stream.events.push(name);
          buffer = buffer.slice(i + 2);
        }
      }
    } catch {
      /* aborted */
    }
    stream.closed = true;
  })();

  await waitFor(() => stream.events.includes('ready'));
  return stream;
}

async function waitFor(check, ms = 2000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('Timed out waiting for event');
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('live events', () => {
  test('requires a valid session', async () => {
    const res = await fetch(`${base}/api/events`);
    assert.equal(res.status, 401);
  });

  test('approvers hear about new submissions; everyone hears that documents changed', async () => {
    const approver = await connect('approver');
    const other = await connect('other');
    assert.match(approver.contentType, /^text\/event-stream/);
    assert.equal(ctx.app.locals.events.connections, 2);

    await ctx.uploadDoc('uploader');
    await waitFor(() => approver.events.includes('notification') && other.events.includes('documents'));
    assert.ok(approver.events.includes('documents'));
    // The other employee gets no notification, only the generic change signal.
    assert.ok(!other.events.includes('notification'));
  });

  test('the uploader hears about the decision', async () => {
    const doc = await ctx.uploadDoc('uploader');
    const uploader = await connect('uploader');
    await ctx.as('approver').post(`/api/documents/${doc.id}/approve`);
    await waitFor(() => uploader.events.includes('notification'));
  });

  test('a role change tells the user to reload their account; deactivation closes the stream', async () => {
    const stream = await connect('other');
    await ctx.as('admin').patch(`/api/admin/users/${ctx.ids.other}`, { role: 'approver' });
    await waitFor(() => stream.events.includes('account'));

    await ctx.as('admin').patch(`/api/admin/users/${ctx.ids.other}`, { isActive: false });
    await waitFor(() => stream.closed);
    assert.equal((await fetch(`${base}/api/events`, { headers: { Authorization: `Bearer ${ctx.tokens.other}` } })).status, 401);
  });

  test('closed tabs are forgotten', async () => {
    await connect('uploader');
    assert.equal(ctx.app.locals.events.connections, 1);
    open.splice(0).forEach((c) => c.abort());
    await waitFor(() => ctx.app.locals.events.connections === 0);
  });
});
