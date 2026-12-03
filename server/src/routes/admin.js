import { Router } from 'express';
import { z } from 'zod';
import { transaction } from '../db.js';
import { badRequest, conflict, notFound, validate } from '../errors.js';
import { SELECT_AUDIT, toPublicEvent } from '../services/audit.js';

const ROLES = ['employee', 'approver', 'admin'];

const userPatchSchema = z
  .object({
    role: z.enum(ROLES, { error: 'Choose a valid role' }).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((d) => d.role !== undefined || d.isActive !== undefined, 'Nothing to update');

const folderSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Folder name must be at least 2 characters')
    .max(40, 'Folder name must be 40 characters or fewer'),
});

const toPublicUser = (u) => ({
  id: u.id,
  fullName: u.full_name,
  email: u.email,
  role: u.role,
  department: u.department,
  isActive: Boolean(u.is_active),
  documentCount: u.document_count,
  createdAt: u.created_at,
});

const activitySchema = z.object({
  type: z.enum(['document', 'user', 'folder']).optional(),
  offset: z.coerce.number().int().min(0).optional().default(0),
});
const PAGE = 50;

const toPublicFolder = (f) => ({ id: f.id, name: f.name, documentCount: f.document_count });

/** Admin-only endpoints. Mounted behind requireAuth + requireAdmin. */
export function adminRoutes(db, { audit, events }) {
  const router = Router();

  const SELECT_USERS = `
    SELECT u.id, u.full_name, u.email, u.role, u.department, u.is_active, u.created_at,
           (SELECT COUNT(*) FROM documents d WHERE d.uploader_id = u.id) AS document_count
    FROM users u`;
  const getUser = db.prepare(`${SELECT_USERS} WHERE u.id = ?`);

  router.get('/users', (_req, res) => {
    res.json(db.prepare(`${SELECT_USERS} ORDER BY u.full_name COLLATE NOCASE`).all().map(toPublicUser));
  });

  router.patch('/users/:id', (req, res) => {
    const data = validate(userPatchSchema, req.body ?? {});
    const before = getUser.get(Number(req.params.id));
    if (!before) throw notFound('User not found');
    // Admins can't demote or deactivate themselves, so there is always at least one admin.
    if (before.id === req.user.id) throw badRequest('You cannot change your own role or status');

    const after = transaction(db, () => {
      if (data.role !== undefined) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(data.role, before.id);
      if (data.isActive !== undefined) {
        db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(data.isActive ? 1 : 0, before.id);
      }
      const updated = getUser.get(before.id);
      const log = (action, detail = '') => audit.log({ actor: req.user, action, targetUserId: before.id, detail });
      if (updated.role !== before.role) log('user.role_changed', `${before.role} → ${updated.role}`);
      if (updated.is_active !== before.is_active) log(updated.is_active ? 'user.reactivated' : 'user.deactivated');
      return updated;
    });
    // Deactivated users lose their live stream at once; others re-read their account.
    if (!after.is_active) events?.disconnect(after.id);
    else events?.sendTo(after.id, { type: 'account' });
    res.json(toPublicUser(after));
  });

  const SELECT_FOLDERS = `
    SELECT f.id, f.name,
           (SELECT COUNT(*) FROM documents d WHERE d.folder = f.name COLLATE NOCASE) AS document_count
    FROM folders f`;
  const getFolder = db.prepare(`${SELECT_FOLDERS} WHERE f.id = ?`);
  const folderByName = db.prepare('SELECT id FROM folders WHERE name = ? COLLATE NOCASE');

  router.get('/folders', (_req, res) => {
    res.json(db.prepare(`${SELECT_FOLDERS} ORDER BY f.name COLLATE NOCASE`).all().map(toPublicFolder));
  });

  router.post('/folders', (req, res) => {
    const { name } = validate(folderSchema, req.body ?? {});
    if (folderByName.get(name)) throw conflict('A folder with that name already exists');
    const folder = transaction(db, () => {
      const { lastInsertRowid } = db.prepare('INSERT INTO folders (name) VALUES (?)').run(name);
      const created = getFolder.get(lastInsertRowid);
      audit.log({ actor: req.user, action: 'folder.created', detail: created.name });
      return created;
    });
    events?.broadcast({ type: 'folders' });
    res.status(201).json(toPublicFolder(folder));
  });

  router.patch('/folders/:id', (req, res) => {
    const { name } = validate(folderSchema, req.body ?? {});
    const before = getFolder.get(Number(req.params.id));
    if (!before) throw notFound('Folder not found');
    const clash = folderByName.get(name);
    if (clash && clash.id !== before.id) throw conflict('A folder with that name already exists');
    const after = transaction(db, () => {
      db.prepare('UPDATE folders SET name = ? WHERE id = ?').run(name, before.id);
      // Documents store the folder by name, so move them with it.
      db.prepare('UPDATE documents SET folder = ? WHERE folder = ? COLLATE NOCASE').run(name, before.name);
      const updated = getFolder.get(before.id);
      if (updated.name !== before.name) {
        audit.log({ actor: req.user, action: 'folder.renamed', detail: `${before.name} → ${updated.name}` });
      }
      return updated;
    });
    events?.broadcast({ type: 'folders' });
    res.json(toPublicFolder(after));
  });

  router.delete('/folders/:id', (req, res) => {
    const folder = getFolder.get(Number(req.params.id));
    if (!folder) throw notFound('Folder not found');
    if (folder.document_count > 0) {
      throw conflict(`"${folder.name}" still has ${folder.document_count} document(s), so it can't be deleted. Rename it instead.`);
    }
    transaction(db, () => {
      db.prepare('DELETE FROM folders WHERE id = ?').run(folder.id);
      audit.log({ actor: req.user, action: 'folder.deleted', detail: folder.name });
    });
    events?.broadcast({ type: 'folders' });
    res.status(204).end();
  });

  router.get('/activity', (req, res) => {
    const { type, offset } = validate(activitySchema, req.query);
    const where = type ? "WHERE a.action LIKE ? || '.%'" : '';
    const rows = db
      .prepare(`${SELECT_AUDIT} ${where} ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`)
      .all(...(type ? [type] : []), PAGE + 1, offset);
    res.json({
      items: rows.slice(0, PAGE).map(toPublicEvent),
      nextOffset: rows.length > PAGE ? offset + PAGE : null,
    });
  });

  return router;
}
