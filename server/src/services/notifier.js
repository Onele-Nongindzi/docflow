/**
 * Creates in-app notifications and hands each one to a mailer.
 *
 * The default mailer only logs, so the app runs with zero external services.
 * Swap in an SMTP / SendGrid implementation with the same `send()` signature
 * to deliver real emails; credentials belong in environment variables.
 */
export const consoleMailer = {
  async send({ to, subject }) {
    console.log(`[mail] to=${to} subject="${subject}"`);
  },
};

export function createNotifier(db, mailer = consoleMailer, events = null) {
  const insert = db.prepare(
    'INSERT INTO notifications (user_id, document_id, type, message) VALUES (?, ?, ?, ?)'
  );
  const reviewers = db.prepare(
    "SELECT id, email FROM users WHERE role IN ('approver', 'admin') AND is_active = 1 AND id != ?"
  );
  const userById = db.prepare('SELECT id, email FROM users WHERE id = ?');

  const notify = (user, documentId, type, message) => {
    insert.run(user.id, documentId, type, message);
    events?.sendTo(user.id, { type: 'notification' });
    // Fire-and-forget: a mail outage must never fail the request.
    Promise.resolve(mailer.send({ to: user.email, subject: message })).catch((err) =>
      console.error('[mail] failed:', err.message)
    );
  };

  return {
    documentSubmitted(doc, uploader) {
      for (const r of reviewers.all(uploader.id)) {
        notify(r, doc.id, 'submitted', `${uploader.full_name} submitted "${doc.title}" for approval`);
      }
    },
    documentResubmitted(doc, uploader) {
      for (const r of reviewers.all(uploader.id)) {
        notify(r, doc.id, 'submitted', `${uploader.full_name} resubmitted "${doc.title}" (version ${doc.version}) for approval`);
      }
    },
    /** Tells the uploader when someone else (an admin) archives or restores their document. */
    documentArchiveChanged(doc, actor, archived) {
      if (doc.uploader_id === actor.id) return;
      const owner = userById.get(doc.uploader_id);
      if (!owner) return;
      const message = archived
        ? `"${doc.title}" was archived by ${actor.full_name}`
        : `"${doc.title}" was restored by ${actor.full_name}`;
      notify(owner, doc.id, archived ? 'archived' : 'restored', message);
    },
    documentReviewed(doc) {
      const owner = userById.get(doc.uploader_id);
      if (!owner) return;
      const message =
        doc.status === 'approved'
          ? `"${doc.title}" was approved`
          : `"${doc.title}" was rejected: ${doc.rejection_reason}`;
      notify(owner, doc.id, doc.status, message);
    },
  };
}
