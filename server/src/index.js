import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from './migrate.js';
import { HttpError } from './util.js';
import { assertStorageConfigured } from './storage.js';
import { db } from './db.js';
import account from './routes/account.js';
import catalog from './routes/catalog.js';
import bookings from './routes/bookings.js';
import chat from './routes/chat.js';
import admin from './routes/admin.js';

const production = process.env.NODE_ENV === 'production';
if (production) assertStorageConfigured();
await migrate();
export const app = express();
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));
const allowedOrigins = new Set((process.env.CORS_ORIGIN || '').split(',').map((origin) => origin.trim()).filter(Boolean));
if (production && !allowedOrigins.size) throw new Error('CORS_ORIGIN is required in production');
app.use(cors({
  origin(origin, callback) {
    if (!origin || !production || allowedOrigins.has(origin)) return callback(null, true);
    callback(new HttpError(403, 'Origin not allowed'));
  },
}));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(path.resolve('uploads'), { maxAge: '7d' }));

app.get('/api/health', async (_q, res) => {
  await db.exec('SELECT 1');
  res.json({ ok: true, payments: process.env.PAYMENT_MODE || 'sandbox' });
});
app.use('/api/admin', admin);
app.use('/api', account, catalog, bookings, chat);
app.use('/api', (_q, _r, next) => next(new HttpError(404, 'Not found')));

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, {
    setHeaders(res, filePath) {
      if (path.dirname(filePath) === path.join(dist, 'assets')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (path.basename(filePath) === 'index.html') {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }));
  app.use((req, res, next) => (req.method === 'GET' && !req.path.startsWith('/api') ? res.sendFile(path.join(dist, 'index.html')) : next()));
}

app.use((err, _q, res, _n) => {
  if (err.type === 'entity.parse.failed') err = new HttpError(400, 'Invalid JSON');
  if (err.code === 'LIMIT_FILE_SIZE') err = new HttpError(400, 'Image is too large (max 5 MB)');
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on our side. Please try again.' : err.message });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 4000;
  app.listen(port, '0.0.0.0', () => console.log(`KAAM API listening on port ${port}`));
}
