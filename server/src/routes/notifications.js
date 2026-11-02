import { Router } from 'express';
import { notFound } from '../errors.js';

const toPublic = (n) => ({
  id: n.id,
  documentId: n.document_id,
  type: n.type,
  message: n.message,
  read: Boolean(n.is_read),
  createdAt: n.created_at,
});

export function notificationRoutes(db) {
  const router = Router();

  router.get('/', (req, res) => {
    const items = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30')
      .all(req.user.id)
      .map(toPublic);
    const { unread } = db
      .prepare('SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(req.user.id);
    res.json({ unread, items });
  });

  router.post('/read-all', (req, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
    res.status(204).end();
  });

  router.post('/:id/read', (req, res) => {
    const { changes } = db
      .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
      .run(Number(req.params.id), req.user.id);
    if (!changes) throw notFound('Notification not found');
    res.status(204).end();
  });

  return router;
}
