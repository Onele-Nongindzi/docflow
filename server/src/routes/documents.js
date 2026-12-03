import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { transaction } from '../db.js';
import { badRequest, conflict, forbidden, notFound, validate } from '../errors.js';
import { isReviewer, requireReviewer } from '../middleware/auth.js';
import { SELECT_AUDIT, toPublicEvent } from '../services/audit.js';

const ALLOWED_TYPES = {
  'application/pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'text/plain': '.txt',
};
export const MAX_BYTES = 10 * 1024 * 1024;

const uploadSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(120),
  description: z.string().trim().max(500).optional().default(''),
  folder: z.string({ error: 'Choose a valid folder' }).trim().min(1, 'Choose a valid folder').max(40),
});

const listSchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  folder: z.string().trim().max(40).optional(),
  q: z.string().trim().max(100).optional(),
  mine: z.enum(['true', 'false']).optional(),
  archived: z.enum(['true', 'false']).optional(),
});

const resubmitSchema = z.object({
  note: z.string().trim().max(500, 'Keep the note under 500 characters').optional().default(''),
});

const rejectSchema = z.object({
  reason: z.string().trim().min(5, 'Please give a reason of at least 5 characters').max(500),
});

const SELECT_DOC = `
  SELECT d.*, u.full_name AS uploader_name, r.full_name AS reviewer_name, a.full_name AS archiver_name
  FROM documents d
  JOIN users u ON u.id = d.uploader_id
  LEFT JOIN users r ON r.id = d.reviewer_id
  LEFT JOIN users a ON a.id = d.archived_by`;

const toPublic = (d) => ({
  id: d.id,
  title: d.title,
  description: d.description,
  folder: d.folder,
  fileName: d.original_name,
  mimeType: d.mime_type,
  sizeBytes: d.size_bytes,
  status: d.status,
  version: d.version,
  changeNote: d.change_note,
  uploader: { id: d.uploader_id, name: d.uploader_name },
  reviewer: d.reviewer_id ? { id: d.reviewer_id, name: d.reviewer_name } : null,
  rejectionReason: d.rejection_reason,
  uploadedAt: d.uploaded_at,
  reviewedAt: d.reviewed_at,
  archived: d.archived_at ? { at: d.archived_at, by: { id: d.archived_by, name: d.archiver_name } } : null,
});

/**
 * Earlier versions, activity and archived documents follow the pending/rejected
 * rule: only the uploader and reviewers can see them.
 */
const canSeeHistory = (user, doc) => doc.uploader_id === user.id || isReviewer(user);

/**
 * Visibility rule: approved documents are visible to everyone; pending,
 * rejected and archived documents only to their uploader and to reviewers.
 */
const canView = (user, doc) =>
  doc.archived_at ? canSeeHistory(user, doc) : doc.status === 'approved' || canSeeHistory(user, doc);

/** The uploader can archive their own document; admins can archive any. */
const canArchive = (user, doc) => doc.uploader_id === user.id || user.role === 'admin';

const toPublicVersion = (v, current) => ({
  version: v.version,
  current,
  fileName: v.original_name,
  mimeType: v.mime_type,
  sizeBytes: v.size_bytes,
  changeNote: v.change_note,
  status: v.status,
  reviewer: v.reviewer_id ? { id: v.reviewer_id, name: v.reviewer_name } : null,
  rejectionReason: v.rejection_reason,
  uploadedAt: v.uploaded_at,
  reviewedAt: v.reviewed_at,
});

export function documentRoutes(db, { uploadDir, notifier, audit, events }) {
  /** Tells every open tab that a document list may be out of date. */
  const changed = () => events?.broadcast({ type: 'documents' });
  const router = Router();
  fs.mkdirSync(uploadDir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: uploadDir,
      // Never trust the client filename on disk; store under a random name.
      filename: (_req, file, cb) => cb(null, crypto.randomUUID() + ALLOWED_TYPES[file.mimetype]),
    }),
    limits: { fileSize: MAX_BYTES, files: 1 },
    fileFilter: (_req, file, cb) =>
      ALLOWED_TYPES[file.mimetype]
        ? cb(null, true)
        : cb(badRequest('Unsupported file type. Upload a PDF, Word, Excel, image or text file.')),
  });

  const getDoc = db.prepare(`${SELECT_DOC} WHERE d.id = ?`);
  const listFolders = db.prepare('SELECT name FROM folders ORDER BY name COLLATE NOCASE');
  const folderByName = db.prepare('SELECT name FROM folders WHERE name = ? COLLATE NOCASE');
  /** Returns the folder's canonical name, or throws if it doesn't exist. */
  const resolveFolder = (name) => {
    const folder = folderByName.get(name);
    if (!folder) throw badRequest('Validation failed', [{ field: 'folder', message: 'Choose a valid folder' }]);
    return folder.name;
  };
  const loadVisible = (id, user) => {
    const doc = getDoc.get(Number(id));
    if (!doc || !canView(user, doc)) throw notFound('Document not found');
    return doc;
  };

  router.get('/', (req, res) => {
    const f = validate(listSchema, req.query);
    const where = [];
    const params = [];
    const archived = f.archived === 'true';
    where.push(archived ? 'd.archived_at IS NOT NULL' : 'd.archived_at IS NULL');
    if (!isReviewer(req.user)) {
      // Others' archived documents are hidden even if they were approved.
      where.push(archived ? 'd.uploader_id = ?' : "(d.status = 'approved' OR d.uploader_id = ?)");
      params.push(req.user.id);
    }
    if (f.status) (where.push('d.status = ?'), params.push(f.status));
    if (f.folder) (where.push('d.folder = ?'), params.push(f.folder));
    if (f.mine === 'true') (where.push('d.uploader_id = ?'), params.push(req.user.id));
    if (f.q) {
      where.push(
        "(d.title LIKE ? ESCAPE '\\' OR d.description LIKE ? ESCAPE '\\' OR d.original_name LIKE ? ESCAPE '\\')"
      );
      const like = `%${f.q.replace(/[%_]/g, '\\$&')}%`;
      params.push(like, like, like);
    }
    const order = archived ? 'd.archived_at DESC' : 'd.uploaded_at DESC';
    const sql = `${SELECT_DOC} WHERE ${where.join(' AND ')} ORDER BY ${order}, d.id DESC LIMIT 200`;
    res.json(db.prepare(sql).all(...params).map(toPublic));
  });

  router.get('/stats', (req, res) => {
    const scope = isReviewer(req.user) ? '' : "AND (status = 'approved' OR uploader_id = ?)";
    const rows = db
      .prepare(`SELECT status, COUNT(*) AS n FROM documents WHERE archived_at IS NULL ${scope} GROUP BY status`)
      .all(...(scope ? [req.user.id] : []));
    const stats = { pending: 0, approved: 0, rejected: 0 };
    for (const r of rows) stats[r.status] = r.n;
    res.json({ ...stats, total: stats.pending + stats.approved + stats.rejected });
  });

  router.get('/folders', (_req, res) => res.json(listFolders.all().map((f) => f.name)));

  router.get('/:id', (req, res) => res.json(toPublic(loadVisible(req.params.id, req.user))));

  router.get('/:id/download', (req, res) => {
    const doc = loadVisible(req.params.id, req.user);
    res.download(path.join(uploadDir, doc.stored_name), doc.original_name);
  });

  const loadWithHistory = (id, user) => {
    const doc = loadVisible(id, user);
    if (!canSeeHistory(user, doc)) throw forbidden('Only the uploader and approvers can see the history of this document');
    return doc;
  };
  const listVersions = db.prepare(`
    SELECT v.*, r.full_name AS reviewer_name FROM document_versions v
    LEFT JOIN users r ON r.id = v.reviewer_id
    WHERE v.document_id = ? ORDER BY v.version DESC`);

  router.get('/:id/versions', (req, res) => {
    const doc = loadWithHistory(req.params.id, req.user);
    res.json([toPublicVersion(doc, true), ...listVersions.all(doc.id).map((v) => toPublicVersion(v, false))]);
  });

  const listActivity = db.prepare(`${SELECT_AUDIT} WHERE a.document_id = ? ORDER BY a.created_at, a.id`);
  router.get('/:id/activity', (req, res) => {
    const doc = loadWithHistory(req.params.id, req.user);
    res.json(listActivity.all(doc.id).map(toPublicEvent));
  });

  router.get('/:id/versions/:version/download', (req, res) => {
    const doc = loadWithHistory(req.params.id, req.user);
    const wanted = Number(req.params.version);
    const file = wanted === doc.version ? doc : listVersions.all(doc.id).find((v) => v.version === wanted);
    if (!file) throw notFound('Version not found');
    res.download(path.join(uploadDir, file.stored_name), file.original_name);
  });

  router.post('/', upload.single('file'), (req, res) => {
    const cleanup = () => req.file && fs.rmSync(req.file.path, { force: true });
    try {
      if (!req.file) throw badRequest('Attach a file to upload');
      const data = validate(uploadSchema, req.body);
      data.folder = resolveFolder(data.folder);
      const doc = transaction(db, () => {
        const { lastInsertRowid } = db
          .prepare(
            `INSERT INTO documents (title, description, folder, original_name, stored_name, mime_type, size_bytes, uploader_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(data.title, data.description, data.folder, req.file.originalname,
               req.file.filename, req.file.mimetype, req.file.size, req.user.id);
        const created = getDoc.get(lastInsertRowid);
        audit.log({ actor: req.user, action: 'document.uploaded', documentId: created.id });
        notifier.documentSubmitted(created, req.user);
        return created;
      });
      changed();
      res.status(201).json(toPublic(doc));
    } catch (err) {
      cleanup();
      throw err;
    }
  });

  router.post('/:id/resubmit', upload.single('file'), (req, res) => {
    const cleanup = () => req.file && fs.rmSync(req.file.path, { force: true });
    try {
      const doc = loadVisible(req.params.id, req.user);
      if (doc.uploader_id !== req.user.id) throw forbidden('Only the uploader can resubmit this document');
      if (doc.archived_at) throw conflict('Restore this document before resubmitting it');
      if (doc.status !== 'rejected') throw conflict('Only rejected documents can be resubmitted');
      if (!req.file) throw badRequest('Attach the updated file');
      const { note } = validate(resubmitSchema, req.body ?? {});

      const updated = transaction(db, () => {
        db.prepare(
          `INSERT INTO document_versions (document_id, version, original_name, stored_name, mime_type, size_bytes,
                                          change_note, status, reviewer_id, rejection_reason, uploaded_at, reviewed_at)
           SELECT id, version, original_name, stored_name, mime_type, size_bytes,
                  change_note, status, reviewer_id, rejection_reason, uploaded_at, reviewed_at
           FROM documents WHERE id = ?`
        ).run(doc.id);
        // The status guard stops a double submit from creating two new versions.
        const { changes } = db
          .prepare(
            `UPDATE documents
             SET original_name = ?, stored_name = ?, mime_type = ?, size_bytes = ?, change_note = ?,
                 status = 'pending', reviewer_id = NULL, rejection_reason = NULL, reviewed_at = NULL,
                 uploaded_at = datetime('now'), version = version + 1
             WHERE id = ? AND status = 'rejected' AND archived_at IS NULL`
          )
          .run(req.file.originalname, req.file.filename, req.file.mimetype, req.file.size, note, doc.id);
        if (changes === 0) throw conflict('This document has already been resubmitted');
        const after = getDoc.get(doc.id);
        audit.log({ actor: req.user, action: 'document.resubmitted', documentId: doc.id, detail: note });
        notifier.documentResubmitted(after, req.user);
        return after;
      });
      changed();
      res.json(toPublic(updated));
    } catch (err) {
      cleanup();
      throw err;
    }
  });

  const review = (decision) => (req, res) => {
    const reason = decision === 'rejected' ? validate(rejectSchema, req.body ?? {}).reason : null;
    const doc = loadVisible(req.params.id, req.user);
    if (doc.uploader_id === req.user.id) {
      throw forbidden('You cannot review a document you uploaded');
    }
    if (doc.archived_at) throw conflict('This document is archived');
    const updated = transaction(db, () => {
      // The status guard makes this safe if two approvers act at the same time.
      const { changes } = db
        .prepare(
          `UPDATE documents SET status = ?, reviewer_id = ?, rejection_reason = ?, reviewed_at = datetime('now')
           WHERE id = ? AND status = 'pending' AND archived_at IS NULL`
        )
        .run(decision, req.user.id, reason, doc.id);
      if (changes === 0) throw conflict(`This document has already been ${doc.status}`);
      const after = getDoc.get(doc.id);
      audit.log({ actor: req.user, action: `document.${decision}`, documentId: doc.id, detail: reason ?? '' });
      notifier.documentReviewed(after);
      return after;
    });
    changed();
    res.json(toPublic(updated));
  };

  router.post('/:id/approve', requireReviewer, review('approved'));
  router.post('/:id/reject', requireReviewer, review('rejected'));

  /** Archiving takes a document out of circulation without deleting anything. */
  const setArchived = (archive) => (req, res) => {
    const doc = loadVisible(req.params.id, req.user);
    if (!canArchive(req.user, doc)) throw forbidden('Only the uploader or an admin can do that');
    const updated = transaction(db, () => {
      const { changes } = db
        .prepare(
          archive
            ? "UPDATE documents SET archived_at = datetime('now'), archived_by = ? WHERE id = ? AND archived_at IS NULL"
            : 'UPDATE documents SET archived_at = NULL, archived_by = NULL WHERE id = ? AND archived_at IS NOT NULL'
        )
        .run(...(archive ? [req.user.id, doc.id] : [doc.id]));
      if (changes === 0) throw conflict(archive ? 'This document is already archived' : 'This document is not archived');
      audit.log({ actor: req.user, action: archive ? 'document.archived' : 'document.restored', documentId: doc.id });
      const after = getDoc.get(doc.id);
      notifier.documentArchiveChanged(after, req.user, archive);
      return after;
    });
    changed();
    res.json(toPublic(updated));
  };

  router.post('/:id/archive', setArchived(true));
  router.post('/:id/restore', setArchived(false));

  return router;
}
