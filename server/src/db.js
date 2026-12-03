import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name     TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('employee', 'approver', 'admin')),
    department    TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS documents (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    title             TEXT NOT NULL,
    description       TEXT NOT NULL DEFAULT '',
    folder            TEXT NOT NULL,
    original_name     TEXT NOT NULL,
    stored_name       TEXT NOT NULL,
    mime_type         TEXT NOT NULL,
    size_bytes        INTEGER NOT NULL,
    status            TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'rejected')),
    uploader_id       INTEGER NOT NULL REFERENCES users(id),
    reviewer_id       INTEGER REFERENCES users(id),
    rejection_reason  TEXT,
    uploaded_at       TEXT NOT NULL DEFAULT (datetime('now')),
    reviewed_at       TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
  CREATE INDEX IF NOT EXISTS idx_documents_uploader ON documents(uploader_id);

  CREATE TABLE IF NOT EXISTS notifications (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL REFERENCES users(id),
    document_id  INTEGER REFERENCES documents(id),
    type         TEXT NOT NULL,
    message      TEXT NOT NULL,
    is_read      INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
`;

export const DEFAULT_FOLDERS = ['Finance', 'HR', 'Onboarding', 'Operations', 'Policies'];

/**
 * Schema changes after the first release. Each entry runs once, in order, and
 * PRAGMA user_version records how many have been applied, so existing
 * databases are upgraded in place on start-up.
 */
const MIGRATIONS = [
  // 1: admin user management and editable folders
  (db) => {
    db.exec(`
      ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
      CREATE TABLE folders (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT NOT NULL UNIQUE COLLATE NOCASE,
        created_at  TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    const add = db.prepare('INSERT OR IGNORE INTO folders (name) VALUES (?)');
    for (const name of DEFAULT_FOLDERS) add.run(name);
    // Keep any folder names already used by existing documents.
    db.exec('INSERT OR IGNORE INTO folders (name) SELECT DISTINCT folder FROM documents');
  },

  // 2: resubmitting rejected documents, with a history of earlier versions
  (db) => {
    db.exec(`
      ALTER TABLE documents ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE documents ADD COLUMN change_note TEXT NOT NULL DEFAULT '';
      CREATE TABLE document_versions (
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        document_id       INTEGER NOT NULL REFERENCES documents(id),
        version           INTEGER NOT NULL,
        original_name     TEXT NOT NULL,
        stored_name       TEXT NOT NULL,
        mime_type         TEXT NOT NULL,
        size_bytes        INTEGER NOT NULL,
        change_note       TEXT NOT NULL DEFAULT '',
        status            TEXT NOT NULL,
        reviewer_id       INTEGER REFERENCES users(id),
        rejection_reason  TEXT,
        uploaded_at       TEXT NOT NULL,
        reviewed_at       TEXT,
        UNIQUE (document_id, version)
      );
    `);
  },
];

function migrate(db) {
  const { user_version: current } = db.prepare('PRAGMA user_version').get();
  for (let v = current; v < MIGRATIONS.length; v++) {
    transaction(db, () => {
      MIGRATIONS[v](db);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}

/** Opens (or creates) the SQLite database, applies the schema and runs migrations. */
export function openDatabase(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

/** Runs fn inside a transaction, rolling back if it throws. */
export function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
