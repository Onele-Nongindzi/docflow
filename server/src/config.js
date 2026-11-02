import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Load server/.env if present (Node 22 built-in; no dotenv dependency).
try {
  process.loadEnvFile(path.join(root, '.env'));
} catch {
  /* no .env file; rely on real environment variables */
}

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production');
  }
  // Dev convenience: a random secret means sessions reset on restart,
  // but no secret is ever committed to the repository.
  jwtSecret = crypto.randomBytes(48).toString('hex');
  console.warn('[config] JWT_SECRET not set; using a random secret for this run.');
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret,
  dbFile: process.env.DB_FILE ?? path.join(root, 'data', 'docflow.db'),
  uploadDir: process.env.UPLOAD_DIR ?? path.join(root, 'data', 'uploads'),
  staticDir: path.join(root, '..', 'client', 'dist'),
};
