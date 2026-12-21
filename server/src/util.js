import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { all, get, run } from './db.js';

process.env.TZ ||= 'Asia/Kolkata';
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is required in production');
}
export const SECRET = process.env.JWT_SECRET || (console.warn('JWT_SECRET not set, using dev secret'), 'dev-only-secret-change-me');

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const bad = (m) => new HttpError(400, m);
export const forbidden = (m = 'Not allowed') => new HttpError(403, m);
export const notFound = (m = 'Not found') => new HttpError(404, m);

export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const parse = (schema, data) => {
  const r = schema.safeParse(data);
  if (!r.success) throw bad(r.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; '));
  return r.data;
};

export const signToken = (u) => jwt.sign({ id: u.id }, SECRET, { expiresIn: '14d' });

export async function userFromToken(token) {
  try {
    const { id } = jwt.verify(token, SECRET);
    return await get('SELECT id,name,email,phone,role,avatar,is_provider,status FROM users WHERE id=?', id);
  } catch { return null; }
}

export const auth = async (req, _res, next) => {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  const u = t && await userFromToken(t);
  if (!u) return next(new HttpError(401, 'Please log in'));
  if (u.status === 'suspended') return next(forbidden('Your account is suspended. Contact support.'));
  req.user = u; next();
};
export const optionalAuth = async (req, _res, next) => {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  const u = t && await userFromToken(t);
  if (u && u.status === 'active') req.user = u;
  next();
};
export const providerOnly = (req, _res, next) =>
  req.user.is_provider ? next() : next(forbidden('Create a provider profile first'));
export const adminOnly = (req, _res, next) =>
  req.user.role === 'admin' ? next() : next(forbidden('Admins only'));

// ---- geo ----
export const haversine = (a, b, c, d) => {
  const R = 6371, r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
// Privacy: public clients only ever see a stable ~500m-jittered point, never the stored one.
export const fuzz = (lat, lng, id) => {
  const s = Math.sin(id * 12.9898) * 43758.5453, t = Math.sin(id * 78.233) * 24634.6345;
  const j = (x) => (x - Math.floor(x) - 0.5) * 0.009;
  return { lat: +(lat + j(s)).toFixed(3), lng: +(lng + j(t)).toFixed(3) };
};

// ---- events (SSE) ----
const clients = new Map(); // userId -> Set(res)
export const addClient = (uid, res) => { (clients.get(uid) || clients.set(uid, new Set()).get(uid)).add(res); };
export const removeClient = (uid, res) => clients.get(uid)?.delete(res);
export const emit = (uid, type, data = {}) => {
  for (const r of clients.get(uid) || []) r.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
};
export const notify = async (uid, title, body = '', link = null) => {
  const r = await run('INSERT INTO notifications (user_id,title,body,link) VALUES (?,?,?,?)', uid, title, body, link);
  emit(uid, 'notification', { id: r.lastInsertRowid, title, body, link });
};

export const setting = async (k) => (await get('SELECT value FROM settings WHERE key=?', k))?.value;
export const commissionFor = async (providerId) =>
  (await get('SELECT commission_override c FROM provider_profiles WHERE user_id=?', providerId))?.c ?? Number(await setting('commission_rate'));

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const z_ = z;
