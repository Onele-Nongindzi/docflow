/**
 * Append-only record of who did what. Call log() inside the same transaction
 * as the change it describes, so the two always succeed or fail together.
 */
export function createAudit(db) {
  const insert = db.prepare(
    'INSERT INTO audit_log (actor_id, action, document_id, target_user_id, detail) VALUES (?, ?, ?, ?, ?)'
  );
  return {
    log({ actor, action, documentId = null, targetUserId = null, detail = '' }) {
      insert.run(actor?.id ?? null, action, documentId, targetUserId, detail);
    },
  };
}

export const SELECT_AUDIT = `
  SELECT a.*, u.full_name AS actor_name, d.title AS document_title, t.full_name AS target_name
  FROM audit_log a
  LEFT JOIN users u ON u.id = a.actor_id
  LEFT JOIN documents d ON d.id = a.document_id
  LEFT JOIN users t ON t.id = a.target_user_id`;

export const toPublicEvent = (e) => ({
  id: e.id,
  action: e.action,
  actor: e.actor_id ? { id: e.actor_id, name: e.actor_name } : null,
  document: e.document_id ? { id: e.document_id, title: e.document_title } : null,
  targetUser: e.target_user_id ? { id: e.target_user_id, name: e.target_name } : null,
  detail: e.detail,
  createdAt: e.created_at,
});
