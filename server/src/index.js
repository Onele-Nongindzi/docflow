import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { config } from './config.js';
import { openDatabase } from './db.js';
import { DEMO_PASSWORD, seed } from './seed.js';

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
const db = openDatabase(config.dbFile);

// First run in development: load demo data so the app is usable immediately.
const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get();
if (n === 0 && process.env.NODE_ENV !== 'production') {
  seed(db, config.uploadDir);
  console.log(`[seed] Demo data loaded. Try sipho@docflow.dev / ${DEMO_PASSWORD}`);
}

const app = createApp({ db, ...config });

app.listen(config.port, () => {
  console.log(`DocFlow API listening on http://localhost:${config.port}`);
});
