import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

let ctx;
beforeEach(async () => (ctx = await setup()));
afterEach(() => ctx.cleanup());

describe('admin: users', () => {
  test('only admins can reach the admin API', async () => {
    for (const who of ['uploader', 'approver']) {
      assert.equal((await ctx.as(who).get('/api/admin/users')).status, 403);
    }
    const res = await ctx.as('admin').get('/api/admin/users');
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 4);
    assert.ok(res.body.every((u) => u.isActive && 'documentCount' in u && !('password_hash' in u)));
  });

  test('promoting an employee to approver takes effect on their next request', async () => {
    const doc = await ctx.uploadDoc('other');
    assert.equal((await ctx.as('uploader').post(`/api/documents/${doc.id}/approve`)).status, 403);

    const res = await ctx.as('admin').patch(`/api/admin/users/${ctx.ids.uploader}`, { role: 'approver' });
    assert.equal(res.status, 200);
    assert.equal(res.body.role, 'approver');

    // Same token as before: the role is read from the database, not the JWT.
    assert.equal((await ctx.as('uploader').post(`/api/documents/${doc.id}/approve`)).status, 200);
  });

  test('deactivating a user blocks sign-in and their existing session', async () => {
    const res = await ctx.as('admin').patch(`/api/admin/users/${ctx.ids.uploader}`, { isActive: false });
    assert.equal(res.status, 200);
    assert.equal(res.body.isActive, false);

    assert.equal((await ctx.as('uploader').get('/api/documents')).status, 401);
    const login = await ctx.login('uma@test.dev');
    assert.equal(login.status, 403);
    assert.match(login.body.error, /deactivated/);
    // A wrong password still gets the generic message, so deactivation isn't revealed.
    assert.equal((await ctx.login('uma@test.dev', 'wrong')).body.error, 'Incorrect email or password');

    await ctx.as('admin').patch(`/api/admin/users/${ctx.ids.uploader}`, { isActive: true });
    assert.equal((await ctx.login('uma@test.dev')).status, 200);
  });

  test('deactivated approvers are not notified of submissions', async () => {
    await ctx.as('admin').patch(`/api/admin/users/${ctx.ids.approver}`, { isActive: false });
    await ctx.uploadDoc('uploader');
    const to = ctx.sentMail.map((m) => m.to);
    assert.deepEqual(to, ['ada@test.dev']);
  });

  test('admins cannot change themselves, and input is validated', async () => {
    const self = await ctx.as('admin').patch(`/api/admin/users/${ctx.ids.admin}`, { role: 'employee' });
    assert.equal(self.status, 400);
    assert.equal((await ctx.as('admin').patch(`/api/admin/users/${ctx.ids.uploader}`, { role: 'owner' })).status, 400);
    assert.equal((await ctx.as('admin').patch(`/api/admin/users/${ctx.ids.uploader}`, {})).status, 400);
    assert.equal((await ctx.as('admin').patch('/api/admin/users/999', { role: 'approver' })).status, 404);
  });
});

describe('admin: folders', () => {
  test('lists the default folders with document counts', async () => {
    await ctx.uploadDoc('uploader', { folder: 'HR' });
    const res = await ctx.as('admin').get('/api/admin/folders');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((f) => f.name), ['Finance', 'HR', 'Onboarding', 'Operations', 'Policies']);
    assert.equal(res.body.find((f) => f.name === 'HR').documentCount, 1);
  });

  test('a new folder can be used for uploads straight away', async () => {
    const res = await ctx.as('admin').post('/api/admin/folders', { name: '  Legal ' });
    assert.equal(res.status, 201);
    assert.equal(res.body.name, 'Legal');
    assert.ok((await ctx.as('uploader').get('/api/documents/folders')).body.includes('Legal'));
    const doc = await ctx.uploadDoc('uploader', { folder: 'legal' });
    assert.equal(doc.folder, 'Legal');

    assert.equal((await ctx.as('admin').post('/api/admin/folders', { name: 'LEGAL' })).status, 409);
    assert.equal((await ctx.as('admin').post('/api/admin/folders', { name: 'x' })).status, 400);
    assert.equal((await ctx.as('uploader').post('/api/admin/folders', { name: 'Mine' })).status, 403);
  });

  test('renaming a folder moves its documents with it', async () => {
    const doc = await ctx.uploadDoc('uploader', { folder: 'HR' });
    const hr = (await ctx.as('admin').get('/api/admin/folders')).body.find((f) => f.name === 'HR');

    assert.equal((await ctx.as('admin').patch(`/api/admin/folders/${hr.id}`, { name: 'Finance' })).status, 409);
    const res = await ctx.as('admin').patch(`/api/admin/folders/${hr.id}`, { name: 'People' });
    assert.equal(res.status, 200);
    assert.equal(res.body.documentCount, 1);
    assert.equal((await ctx.as('uploader').get(`/api/documents/${doc.id}`)).body.folder, 'People');
  });

  test('only empty folders can be deleted', async () => {
    await ctx.uploadDoc('uploader', { folder: 'HR' });
    const folders = (await ctx.as('admin').get('/api/admin/folders')).body;
    const hr = folders.find((f) => f.name === 'HR');
    const finance = folders.find((f) => f.name === 'Finance');

    assert.equal((await ctx.as('admin').delete(`/api/admin/folders/${hr.id}`)).status, 409);
    assert.equal((await ctx.as('admin').delete(`/api/admin/folders/${finance.id}`)).status, 204);
    const upload = await ctx.as('uploader').upload('/api/documents', { title: 'Budget', folder: 'Finance' });
    assert.equal(upload.status, 400);
  });
});
