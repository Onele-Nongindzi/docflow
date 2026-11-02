import { after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';

const SECRET = 'test-secret-that-is-definitely-long-enough-0123456789';
const PASSWORD = 'Passw0rd!';
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'docflow-test-'));
after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

let app, db, sentMail, tokens, uploadDir;

async function login(email) {
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  assert.equal(res.status, 200, res.text);
  return res.body.token;
}

function uploadAs(token, fields = {}, file = { buf: Buffer.from('hello'), name: 'note.txt', type: 'text/plain' }) {
  const req = request(app).post('/api/documents').set('Authorization', `Bearer ${token}`);
  const data = { title: 'Travel Policy', folder: 'Policies', description: 'Draft', ...fields };
  for (const [k, v] of Object.entries(data)) req.field(k, v);
  return file ? req.attach('file', file.buf, { filename: file.name, contentType: file.type }) : req;
}

const as = (token) => ({
  get: (url) => request(app).get(url).set('Authorization', `Bearer ${token}`),
  post: (url, body) => request(app).post(url).set('Authorization', `Bearer ${token}`).send(body),
});

beforeEach(async () => {
  db = openDatabase(':memory:');
  uploadDir = fs.mkdtempSync(path.join(tmpRoot, 'uploads-'));
  sentMail = [];
  app = createApp({
    db,
    jwtSecret: SECRET,
    uploadDir,
    logErrors: false,
    mailer: { send: async (m) => sentMail.push(m) },
  });
  const hash = bcrypt.hashSync(PASSWORD, 4);
  const add = db.prepare('INSERT INTO users (full_name, email, password_hash, role, department) VALUES (?, ?, ?, ?, ?)');
  add.run('Uma Uploader', 'uma@test.dev', hash, 'employee', 'HR');
  add.run('Olu Other', 'olu@test.dev', hash, 'employee', 'Finance');
  add.run('Ari Approver', 'ari@test.dev', hash, 'approver', 'Ops');
  tokens = {
    uploader: await login('uma@test.dev'),
    other: await login('olu@test.dev'),
    approver: await login('ari@test.dev'),
  };
});

describe('auth', () => {
  test('rejects a wrong password with a generic message', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'uma@test.dev', password: 'nope' });
    assert.equal(res.status, 401);
    assert.equal(res.body.error, 'Incorrect email or password');
  });

  test('register always creates an employee and validates input', async () => {
    const bad = await request(app).post('/api/auth/register').send({ fullName: 'X', email: 'bad', password: 'short' });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.details.length >= 3);

    const res = await request(app).post('/api/auth/register')
      .send({ fullName: 'New Person', email: 'New@Test.dev', password: 'abcdef12', department: 'HR', role: 'admin' });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'employee');
    assert.equal(res.body.user.email, 'new@test.dev');

    const dup = await request(app).post('/api/auth/register')
      .send({ fullName: 'New Person', email: 'new@test.dev', password: 'abcdef12', department: 'HR' });
    assert.equal(dup.status, 409);
  });

  test('protected routes need a valid token', async () => {
    assert.equal((await request(app).get('/api/documents')).status, 401);
    assert.equal((await as('garbage').get('/api/documents')).status, 401);
  });
});

describe('document workflow', () => {
  test('a new upload is pending and visible only to its uploader and approvers', async () => {
    const up = await uploadAs(tokens.uploader);
    assert.equal(up.status, 201, up.text);
    assert.equal(up.body.status, 'pending');

    const ids = async (t) => (await as(t).get('/api/documents')).body.map((d) => d.id);
    assert.deepEqual(await ids(tokens.uploader), [up.body.id]);
    assert.deepEqual(await ids(tokens.approver), [up.body.id]);
    assert.deepEqual(await ids(tokens.other), []);
    assert.equal((await as(tokens.other).get(`/api/documents/${up.body.id}`)).status, 404);
    assert.equal((await as(tokens.other).get(`/api/documents/${up.body.id}/download`)).status, 404);
  });

  test('approvers are notified on submit; approval makes it visible to everyone', async () => {
    const { body: doc } = await uploadAs(tokens.uploader);
    const approverInbox = (await as(tokens.approver).get('/api/notifications')).body;
    assert.equal(approverInbox.unread, 1);
    assert.match(approverInbox.items[0].message, /Uma Uploader submitted "Travel Policy"/);

    const res = await as(tokens.approver).post(`/api/documents/${doc.id}/approve`);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'approved');
    assert.equal(res.body.reviewer.name, 'Ari Approver');

    const seenByOther = (await as(tokens.other).get('/api/documents')).body;
    assert.equal(seenByOther.length, 1);
    const uploaderInbox = (await as(tokens.uploader).get('/api/notifications')).body;
    assert.match(uploaderInbox.items[0].message, /was approved/);
    assert.ok(sentMail.some((m) => m.to === 'uma@test.dev'));
  });

  test('rejection requires a reason, which the uploader can see', async () => {
    const { body: doc } = await uploadAs(tokens.uploader);
    const noReason = await as(tokens.approver).post(`/api/documents/${doc.id}/reject`, {});
    assert.equal(noReason.status, 400);

    const res = await as(tokens.approver).post(`/api/documents/${doc.id}/reject`, { reason: 'Wrong template used' });
    assert.equal(res.status, 200);
    const mine = (await as(tokens.uploader).get(`/api/documents/${doc.id}`)).body;
    assert.equal(mine.status, 'rejected');
    assert.equal(mine.rejectionReason, 'Wrong template used');
    assert.equal((await as(tokens.other).get(`/api/documents/${doc.id}`)).status, 404);
    const inbox = (await as(tokens.uploader).get('/api/notifications')).body;
    assert.match(inbox.items[0].message, /rejected: Wrong template used/);
  });

  test('employees cannot review, nobody reviews their own upload, and decisions are final', async () => {
    const { body: doc } = await uploadAs(tokens.uploader);
    assert.equal((await as(tokens.uploader).post(`/api/documents/${doc.id}/approve`)).status, 403);
    assert.equal((await as(tokens.other).post(`/api/documents/${doc.id}/approve`)).status, 403);

    const own = await uploadAs(tokens.approver, { title: 'Approver Doc' });
    assert.equal((await as(tokens.approver).post(`/api/documents/${own.body.id}/approve`)).status, 403);

    assert.equal((await as(tokens.approver).post(`/api/documents/${doc.id}/approve`)).status, 200);
    const again = await as(tokens.approver).post(`/api/documents/${doc.id}/reject`, { reason: 'Changed my mind' });
    assert.equal(again.status, 409);
  });

  test('upload validation: missing file, bad type, bad folder', async () => {
    assert.equal((await uploadAs(tokens.uploader, {}, null)).status, 400);
    const exe = await uploadAs(tokens.uploader, {}, { buf: Buffer.from('MZ'), name: 'x.exe', type: 'application/x-msdownload' });
    assert.equal(exe.status, 400);
    assert.match(exe.body.error, /Unsupported file type/);
    const folder = await uploadAs(tokens.uploader, { folder: 'Secret' });
    assert.equal(folder.status, 400);
    assert.equal(fs.readdirSync(uploadDir).length, 0, 'rejected uploads must not leave files behind');
  });

  test('filters, search and stats respect visibility', async () => {
    await uploadAs(tokens.uploader, { title: 'Budget 2027', folder: 'Finance' });
    await uploadAs(tokens.other, { title: 'Payroll Calendar', folder: 'Finance' });

    const search = (await as(tokens.approver).get('/api/documents?q=budget')).body;
    assert.deepEqual(search.map((d) => d.title), ['Budget 2027']);
    const pct = (await as(tokens.approver).get('/api/documents?q=%25')).body;
    assert.equal(pct.length, 0, '% must be treated literally');

    const stats = (await as(tokens.uploader).get('/api/documents/stats')).body;
    assert.deepEqual(stats, { pending: 1, approved: 0, rejected: 0, total: 1 });
    const all = (await as(tokens.approver).get('/api/documents/stats')).body;
    assert.equal(all.pending, 2);
  });

  test('notifications can be marked read', async () => {
    await uploadAs(tokens.uploader);
    const { items } = (await as(tokens.approver).get('/api/notifications')).body;
    assert.equal((await as(tokens.approver).post(`/api/notifications/${items[0].id}/read`)).status, 204);
    assert.equal((await as(tokens.approver).get('/api/notifications')).body.unread, 0);
    assert.equal((await as(tokens.uploader).post(`/api/notifications/${items[0].id}/read`)).status, 404);
  });
});
