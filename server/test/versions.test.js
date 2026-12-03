import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setup } from './helpers.js';

let ctx;
beforeEach(async () => (ctx = await setup()));
afterEach(() => ctx.cleanup());

const v2File = { buf: Buffer.from('second draft'), name: 'travel-v2.txt', type: 'text/plain' };

async function rejected() {
  const doc = await ctx.uploadDoc('uploader');
  const res = await ctx.as('approver').post(`/api/documents/${doc.id}/reject`, { reason: 'Missing the per diem rates' });
  assert.equal(res.status, 200);
  return res.body;
}

describe('resubmitting a rejected document', () => {
  test('creates a new pending version and keeps the old one with its decision', async () => {
    const doc = await rejected();
    assert.equal(doc.version, 1);
    ctx.sentMail.length = 0;

    const res = await ctx.as('uploader').upload(`/api/documents/${doc.id}/resubmit`, { note: 'Added per diem rates' }, v2File);
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.status, 'pending');
    assert.equal(res.body.version, 2);
    assert.equal(res.body.fileName, 'travel-v2.txt');
    assert.equal(res.body.changeNote, 'Added per diem rates');
    assert.equal(res.body.rejectionReason, null);
    assert.equal(res.body.reviewer, null);
    assert.ok(ctx.sentMail.some((m) => m.to === 'ari@test.dev' && /resubmitted .*version 2/.test(m.subject)));

    const versions = (await ctx.as('approver').get(`/api/documents/${doc.id}/versions`)).body;
    assert.deepEqual(versions.map((v) => [v.version, v.current, v.status]), [[2, true, 'pending'], [1, false, 'rejected']]);
    assert.equal(versions[1].rejectionReason, 'Missing the per diem rates');
    assert.equal(versions[1].reviewer.name, 'Ari Approver');

    // Both files can still be downloaded.
    const old = await ctx.as('uploader').get(`/api/documents/${doc.id}/versions/1/download`);
    assert.equal(old.status, 200);
    assert.equal(old.text, 'hello');
    const cur = await ctx.as('uploader').get(`/api/documents/${doc.id}/versions/2/download`);
    assert.equal(cur.text, 'second draft');
    assert.equal((await ctx.as('uploader').get(`/api/documents/${doc.id}/versions/7/download`)).status, 404);

    // And the new version goes through review like any other.
    const approved = await ctx.as('approver').post(`/api/documents/${doc.id}/approve`);
    assert.equal(approved.status, 200);
    assert.equal(approved.body.version, 2);
  });

  test('only the uploader can resubmit, only when rejected, and a file is required', async () => {
    const pending = await ctx.uploadDoc('uploader');
    assert.equal((await ctx.as('uploader').upload(`/api/documents/${pending.id}/resubmit`, {}, v2File)).status, 409);

    const doc = await rejected();
    assert.equal((await ctx.as('approver').upload(`/api/documents/${doc.id}/resubmit`, {}, v2File)).status, 403);
    assert.equal((await ctx.as('other').upload(`/api/documents/${doc.id}/resubmit`, {}, v2File)).status, 404);
    assert.equal((await ctx.as('uploader').upload(`/api/documents/${doc.id}/resubmit`, {}, null)).status, 400);
    const bad = await ctx.as('uploader').upload(`/api/documents/${doc.id}/resubmit`, {}, { buf: Buffer.from('x'), name: 'a.exe', type: 'application/x-msdownload' });
    assert.equal(bad.status, 400);

    // Nothing was left on disk by the failed attempts: only the original file remains.
    assert.equal(fs.readdirSync(ctx.uploadDir).length, 2); // pending doc + rejected doc
    assert.equal((await ctx.as('uploader').upload(`/api/documents/${doc.id}/resubmit`, {}, v2File)).status, 200);
    assert.equal((await ctx.as('uploader').upload(`/api/documents/${doc.id}/resubmit`, {}, v2File)).status, 409);
  });

  test('earlier versions are hidden from everyone except the uploader and approvers', async () => {
    const doc = await rejected();
    await ctx.as('uploader').upload(`/api/documents/${doc.id}/resubmit`, {}, v2File);
    await ctx.as('approver').post(`/api/documents/${doc.id}/approve`);

    // The approved document is public, but its rejected history is not.
    assert.equal((await ctx.as('other').get(`/api/documents/${doc.id}`)).status, 200);
    assert.equal((await ctx.as('other').get(`/api/documents/${doc.id}/versions`)).status, 403);
    assert.equal((await ctx.as('other').get(`/api/documents/${doc.id}/versions/1/download`)).status, 403);
    assert.equal((await ctx.as('uploader').get(`/api/documents/${doc.id}/versions`)).status, 200);
  });
});
