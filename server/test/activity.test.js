import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { backfillAudit, openDatabase } from '../src/db.js';
import { setup } from './helpers.js';

let ctx;
beforeEach(async () => (ctx = await setup()));
afterEach(() => ctx.cleanup());

const actions = (events) => events.map((e) => e.action);

describe('document activity', () => {
  test('records each step of the review flow, with who did it and why', async () => {
    const doc = await ctx.uploadDoc('uploader');
    await ctx.as('approver').post(`/api/documents/${doc.id}/reject`, { reason: 'Needs the 2027 rates' });
    await ctx.as('uploader').upload(`/api/documents/${doc.id}/resubmit`, { note: 'Updated rates' });
    await ctx.as('approver').post(`/api/documents/${doc.id}/approve`);

    const res = await ctx.as('uploader').get(`/api/documents/${doc.id}/activity`);
    assert.equal(res.status, 200);
    assert.deepEqual(actions(res.body), ['document.uploaded', 'document.rejected', 'document.resubmitted', 'document.approved']);
    assert.equal(res.body[1].actor.name, 'Ari Approver');
    assert.equal(res.body[1].detail, 'Needs the 2027 rates');
    assert.equal(res.body[2].detail, 'Updated rates');
    assert.equal(res.body[0].document.title, 'Travel Policy');

    // The document is approved and public, but its activity (with the rejection) is not.
    assert.equal((await ctx.as('other').get(`/api/documents/${doc.id}/activity`)).status, 403);
  });

  test('backfill rebuilds history for documents created before the audit log existed', () => {
    const db = openDatabase(':memory:');
    const u = Number(db.prepare("INSERT INTO users (full_name, email, password_hash, role, department) VALUES ('A', 'a@x', 'h', 'employee', 'HR')").run().lastInsertRowid);
    const r = Number(db.prepare("INSERT INTO users (full_name, email, password_hash, role, department) VALUES ('R', 'r@x', 'h', 'approver', 'HR')").run().lastInsertRowid);
    const d = Number(db.prepare(
      `INSERT INTO documents (title, folder, original_name, stored_name, mime_type, size_bytes, uploader_id, status, reviewer_id, reviewed_at, version)
       VALUES ('T', 'HR', 'a.txt', 's.txt', 'text/plain', 1, ?, 'approved', ?, datetime('now'), 2)`
    ).run(u, r).lastInsertRowid);
    db.prepare(
      `INSERT INTO document_versions (document_id, version, original_name, stored_name, mime_type, size_bytes, status, reviewer_id, rejection_reason, uploaded_at, reviewed_at)
       VALUES (?, 1, 'a.txt', 'old.txt', 'text/plain', 1, 'rejected', ?, 'No', datetime('now', '-2 hours'), datetime('now', '-1 hours'))`
    ).run(d, r);
    db.exec('DELETE FROM audit_log');
    backfillAudit(db);
    const rows = db.prepare('SELECT action FROM audit_log ORDER BY created_at, id').all().map((x) => x.action);
    assert.deepEqual(rows, ['document.uploaded', 'document.rejected', 'document.resubmitted', 'document.approved']);
  });
});

describe('archiving', () => {
  test('archived documents leave the directory and stats but can be restored', async () => {
    const doc = await ctx.uploadDoc('uploader');
    await ctx.as('approver').post(`/api/documents/${doc.id}/approve`);
    assert.equal((await ctx.as('other').get('/api/documents/stats')).body.approved, 1);

    const res = await ctx.as('uploader').post(`/api/documents/${doc.id}/archive`);
    assert.equal(res.status, 200);
    assert.equal(res.body.archived.by.name, 'Uma Uploader');

    assert.equal((await ctx.as('other').get('/api/documents')).body.length, 0);
    assert.equal((await ctx.as('other').get('/api/documents/stats')).body.total, 0);
    assert.equal((await ctx.as('other').get(`/api/documents/${doc.id}`)).status, 404);
    assert.equal((await ctx.as('other').get(`/api/documents/${doc.id}/download`)).status, 404);
    assert.equal((await ctx.as('other').get('/api/documents?archived=true')).body.length, 0);
    assert.equal((await ctx.as('uploader').get('/api/documents?archived=true')).body.length, 1);
    assert.equal((await ctx.as('approver').get('/api/documents?archived=true')).body.length, 1);

    assert.equal((await ctx.as('uploader').post(`/api/documents/${doc.id}/archive`)).status, 409);
    const restored = await ctx.as('uploader').post(`/api/documents/${doc.id}/restore`);
    assert.equal(restored.status, 200);
    assert.equal(restored.body.archived, null);
    assert.equal((await ctx.as('other').get('/api/documents')).body.length, 1);

    const log = actions((await ctx.as('uploader').get(`/api/documents/${doc.id}/activity`)).body);
    assert.deepEqual(log.slice(-2), ['document.archived', 'document.restored']);
  });

  test('only the uploader or an admin can archive, and the uploader is told when an admin does', async () => {
    const doc = await ctx.uploadDoc('uploader');
    assert.equal((await ctx.as('approver').post(`/api/documents/${doc.id}/archive`)).status, 403);
    assert.equal((await ctx.as('other').post(`/api/documents/${doc.id}/archive`)).status, 404);

    assert.equal((await ctx.as('admin').post(`/api/documents/${doc.id}/archive`)).status, 200);
    const notes = (await ctx.as('uploader').get('/api/notifications')).body.items;
    assert.match(notes[0].message, /archived by Ada Admin/);
  });

  test('archived documents cannot be reviewed or resubmitted', async () => {
    const pending = await ctx.uploadDoc('uploader');
    await ctx.as('uploader').post(`/api/documents/${pending.id}/archive`);
    assert.equal((await ctx.as('approver').post(`/api/documents/${pending.id}/approve`)).status, 409);

    const rejected = await ctx.uploadDoc('uploader');
    await ctx.as('approver').post(`/api/documents/${rejected.id}/reject`, { reason: 'Not needed any more' });
    await ctx.as('uploader').post(`/api/documents/${rejected.id}/archive`);
    assert.equal((await ctx.as('uploader').upload(`/api/documents/${rejected.id}/resubmit`)).status, 409);
  });
});

describe('admin audit trail', () => {
  test('lists document, user and folder events newest first, filterable by type', async () => {
    const doc = await ctx.uploadDoc('uploader');
    await ctx.as('admin').patch(`/api/admin/users/${ctx.ids.other}`, { role: 'approver' });
    await ctx.as('admin').patch(`/api/admin/users/${ctx.ids.other}`, { isActive: false });
    await ctx.as('admin').post('/api/admin/folders', { name: 'Legal' });
    await ctx.as('approver').post(`/api/documents/${doc.id}/approve`);

    const all = (await ctx.as('admin').get('/api/admin/activity')).body;
    assert.deepEqual(actions(all.items), [
      'document.approved', 'folder.created', 'user.deactivated', 'user.role_changed', 'document.uploaded',
    ]);
    assert.equal(all.nextOffset, null);
    const role = all.items.find((e) => e.action === 'user.role_changed');
    assert.equal(role.targetUser.name, 'Olu Other');
    assert.equal(role.actor.name, 'Ada Admin');
    assert.equal(role.detail, 'employee → approver');

    const users = (await ctx.as('admin').get('/api/admin/activity?type=user')).body;
    assert.deepEqual(actions(users.items), ['user.deactivated', 'user.role_changed']);
    assert.equal((await ctx.as('admin').get('/api/admin/activity?type=bogus')).status, 400);
    assert.equal((await ctx.as('approver').get('/api/admin/activity')).status, 403);
  });

  test('pages through long histories', async () => {
    for (let i = 0; i < 55; i++) await ctx.as('admin').post('/api/admin/folders', { name: `Folder ${i}` });
    const first = (await ctx.as('admin').get('/api/admin/activity')).body;
    assert.equal(first.items.length, 50);
    assert.equal(first.nextOffset, 50);
    const second = (await ctx.as('admin').get('/api/admin/activity?offset=50')).body;
    assert.equal(second.items.length, 5);
    assert.equal(second.nextOffset, null);
  });
});
