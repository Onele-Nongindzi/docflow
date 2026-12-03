import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { HttpError } from './errors.js';
import { requireAdmin, requireAuth } from './middleware/auth.js';
import { adminRoutes } from './routes/admin.js';
import { eventRoutes } from './routes/events.js';
import { authRoutes } from './routes/auth.js';
import { documentRoutes, MAX_BYTES } from './routes/documents.js';
import { notificationRoutes } from './routes/notifications.js';
import { createAudit } from './services/audit.js';
import { createEventHub } from './services/events.js';
import { createNotifier } from './services/notifier.js';

/**
 * Builds the Express app. Dependencies are injected so tests can use an
 * in-memory database, a temp upload folder and a fake mailer.
 */
export function createApp({ db, jwtSecret, uploadDir, mailer, staticDir, logErrors = true }) {
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('JWT secret must be at least 32 characters');
  }
  const app = express();
  const auth = requireAuth(db, jwtSecret);
  const events = createEventHub();
  const notifier = createNotifier(db, mailer, events);
  const audit = createAudit(db);
  app.locals.events = events;

  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        // File previews render protected files from blob: URLs (images and PDFs).
        directives: { 'img-src': ["'self'", 'data:', 'blob:'], 'frame-src': ["'self'", 'blob:'] },
      },
    })
  );
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes(db, { jwtSecret, requireAuth: auth }));
  app.use('/api/documents', auth, documentRoutes(db, { uploadDir, notifier, audit, events }));
  app.use('/api/notifications', auth, notificationRoutes(db));
  app.use('/api/events', auth, eventRoutes(events));
  app.use('/api/admin', auth, requireAdmin, adminRoutes(db, { audit, events }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // In production the built React app is served from the same origin.
  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get('/{*path}', (_req, res) => res.sendFile(path.join(staticDir, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      const msg = err.code === 'LIMIT_FILE_SIZE'
        ? `File is too large (max ${MAX_BYTES / 1024 / 1024} MB)`
        : err.message;
      return res.status(400).json({ error: msg });
    }
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message, details: err.details });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Malformed JSON body' });
    }
    if (logErrors) console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side' });
  });

  return app;
}
