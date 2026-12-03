import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';

export const SECRET = 'test-secret-that-is-definitely-long-enough-0123456789';
export const PASSWORD = 'Passw0rd!';

const USERS = [
  ['uploader', 'Uma Uploader', 'uma@test.dev', 'employee', 'HR'],
  ['other', 'Olu Other', 'olu@test.dev', 'employee', 'Finance'],
  ['approver', 'Ari Approver', 'ari@test.dev', 'approver', 'Ops'],
  ['admin', 'Ada Admin', 'ada@test.dev', 'admin', 'IT'],
];

/**
 * Builds a fresh app on an in-memory database with one user per role.
 * Returns helpers bound to that app; call ctx.cleanup() when done.
 */
export async function setup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'docflow-test-'));
  const db = openDatabase(':memory:');
  const sentMail = [];
  const app = createApp({
    db,
    jwtSecret: SECRET,
    uploadDir: tmp,
    logErrors: false,
    mailer: { send: async (m) => sentMail.push(m) },
  });

  const hash = bcrypt.hashSync(PASSWORD, 4);
  const add = db.prepare('INSERT INTO users (full_name, email, password_hash, role, department) VALUES (?, ?, ?, ?, ?)');
  const ids = {};
  for (const [key, name, email, role, dept] of USERS) ids[key] = Number(add.run(name, email, hash, role, dept).lastInsertRowid);

  const login = (email, password = PASSWORD) => request(app).post('/api/auth/login').send({ email, password });
  const tokens = {};
  for (const [key, , email] of USERS) {
    const res = await login(email);
    assert.equal(res.status, 200, res.text);
    tokens[key] = res.body.token;
  }

  const as = (who) => {
    const auth = (r) => r.set('Authorization', `Bearer ${tokens[who] ?? who}`);
    return {
      get: (url) => auth(request(app).get(url)),
      post: (url, body) => auth(request(app).post(url)).send(body),
      patch: (url, body) => auth(request(app).patch(url)).send(body),
      delete: (url) => auth(request(app).delete(url)),
      upload: (url, fields = {}, file = { buf: Buffer.from('hello'), name: 'note.txt', type: 'text/plain' }) => {
        const req = auth(request(app).post(url));
        for (const [k, v] of Object.entries(fields)) req.field(k, v);
        return file ? req.attach('file', file.buf, { filename: file.name, contentType: file.type }) : req;
      },
    };
  };

  /** Uploads a document as `who` and returns its JSON. */
  const uploadDoc = async (who, fields = {}) => {
    const res = await as(who).upload('/api/documents', {
      title: 'Travel Policy', folder: 'Policies', description: 'Draft', ...fields,
    });
    assert.equal(res.status, 201, res.text);
    return res.body;
  };

  return {
    app, db, ids, tokens, sentMail, uploadDir: tmp, as, login, uploadDoc,
    cleanup: () => fs.rmSync(tmp, { recursive: true, force: true }),
  };
}
