import { Router } from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { all, get, run, tx } from '../db.js';
import { auth, providerOnly, wrap, parse, bad, notFound, signToken, addClient, removeClient, userFromToken, HttpError } from '../util.js';
import { hasStorageConfig, isPublicAssetReference, uploadToStorage } from '../storage.js';

const r = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_q, f, cb) => cb(/^image\/(png|jpe?g|webp|gif)$/.test(f.mimetype) ? null : new HttpError(400, 'Only PNG, JPG, WEBP or GIF images allowed'), true),
});
r.post('/upload', auth, upload.single('file'), wrap(async (req, res) => {
  if (!req.file) throw bad('No file');
  const privateAsset = req.body.visibility === 'private';
  const verificationDocument = req.body.purpose === 'verification';
  if (verificationDocument && (!privateAsset || !req.user.is_provider)) throw new HttpError(403, 'Provider verification documents only');
  if (hasStorageConfig()) {
    res.json(await uploadToStorage(req.file, req.user.id, privateAsset));
    return;
  }
  if (process.env.NODE_ENV === 'production') throw new Error('Supabase Storage is not configured');
  const filename = crypto.randomUUID() + path.extname(req.file.originalname).toLowerCase().replace(/[^.\w]/g, '');
  await fs.mkdir(path.resolve('uploads'), { recursive: true });
  await fs.writeFile(path.resolve('uploads', filename), req.file.buffer);
  res.json({ url: '/uploads/' + filename });
}));

// ---------- auth ----------
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, standardHeaders: true, legacyHeaders: false });
const phone = z.string().regex(/^[+\d][\d\s-]{7,14}$/, 'Enter a valid phone number');
const session = async (u) => ({ token: signToken(u), user: await publicUser(u.id) });
export const publicUser = async (id) => await get('SELECT id,name,email,phone,role,avatar,is_provider,status,created_at FROM users WHERE id=?', id);

r.post('/auth/register', limiter, wrap(async (req, res) => {
  const d = parse(z.object({
    name: z.string().trim().min(2).max(60), email: z.string().trim().toLowerCase().email(),
    phone: phone.optional(), password: z.string().min(8, 'Password needs at least 8 characters').max(100),
  }), req.body);
  if (await get('SELECT 1 FROM users WHERE email=?', d.email)) throw new HttpError(409, 'An account with this email already exists');
  const { lastInsertRowid: id } = await run('INSERT INTO users (name,email,phone,password_hash) VALUES (?,?,?,?)', d.name, d.email, d.phone ?? null, bcrypt.hashSync(d.password, 10));
  res.status(201).json(await session({ id }));
}));

r.post('/auth/login', limiter, wrap(async (req, res) => {
  const d = parse(z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) }), req.body);
  const u = await get('SELECT * FROM users WHERE email=?', d.email);
  if (!u || !bcrypt.compareSync(d.password, u.password_hash)) throw new HttpError(401, 'Incorrect email or password');
  if (u.status === 'suspended') throw new HttpError(403, 'Your account is suspended. Contact support.');
  res.json(await session(u));
}));

r.get('/me', auth, wrap(async (req, res) => res.json(await publicUser(req.user.id))));
r.patch('/me', auth, wrap(async (req, res) => {
  const d = parse(z.object({ name: z.string().trim().min(2).max(60).optional(), phone: phone.nullable().optional(), avatar: z.string().max(300).nullable().optional() }), req.body);
  await run('UPDATE users SET name=COALESCE(?,name), phone=CASE WHEN ? THEN ? ELSE phone END, avatar=CASE WHEN ? THEN ? ELSE avatar END WHERE id=?',
    d.name ?? null, d.phone !== undefined, d.phone ?? null, d.avatar !== undefined, d.avatar ?? null, req.user.id);
  res.json(await publicUser(req.user.id));
}));
r.post('/me/password', auth, wrap(async (req, res) => {
  const d = parse(z.object({ current: z.string(), next: z.string().min(8).max(100) }), req.body);
  const u = await get('SELECT password_hash h FROM users WHERE id=?', req.user.id);
  if (!bcrypt.compareSync(d.current, u.h)) throw new HttpError(400, 'Current password is incorrect');
  await run('UPDATE users SET password_hash=? WHERE id=?', bcrypt.hashSync(d.next, 10), req.user.id);
  res.json({ ok: true });
}));

// ---------- addresses ----------
const addrSchema = z.object({ label: z.string().trim().min(1).max(30), line: z.string().trim().min(3).max(200), city: z.string().trim().min(2).max(60), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), is_default: z.boolean().optional() });
r.get('/addresses', auth, async (req, res) => res.json(await all('SELECT * FROM addresses WHERE user_id=? ORDER BY is_default DESC,id', req.user.id)));
r.post('/addresses', auth, wrap(async (req, res) => {
  const d = parse(addrSchema, req.body);
  const first = !await get('SELECT 1 FROM addresses WHERE user_id=?', req.user.id);
  await tx(async () => {
    if (d.is_default || first) await run('UPDATE addresses SET is_default=0 WHERE user_id=?', req.user.id);
    await run('INSERT INTO addresses (user_id,label,line,city,lat,lng,is_default) VALUES (?,?,?,?,?,?,?)', req.user.id, d.label, d.line, d.city, d.lat, d.lng, d.is_default || first ? 1 : 0);
  });
  res.status(201).json(await all('SELECT * FROM addresses WHERE user_id=? ORDER BY is_default DESC,id', req.user.id));
}));
r.delete('/addresses/:id', auth, async (req, res) => {
  await run('DELETE FROM addresses WHERE id=? AND user_id=?', req.params.id, req.user.id);
  res.json(await all('SELECT * FROM addresses WHERE user_id=? ORDER BY is_default DESC,id', req.user.id));
});

// ---------- favourites ----------
r.get('/favorites', auth, async (req, res) => res.json((await all('SELECT f.provider_id FROM favorites f JOIN provider_profiles p ON p.user_id=f.provider_id WHERE f.user_id=? AND p.paused=0', req.user.id)).map((x) => x.provider_id)));
r.post('/favorites/:pid', auth, wrap(async (req, res) => {
  const pid = +req.params.pid;
  if (!await get('SELECT 1 FROM provider_profiles WHERE user_id=? AND paused=0', pid)) throw notFound('Provider not found');
  if (pid === req.user.id) throw bad("You can't save yourself");
  if (await get('SELECT 1 FROM favorites WHERE user_id=? AND provider_id=?', req.user.id, pid)) {
    await run('DELETE FROM favorites WHERE user_id=? AND provider_id=?', req.user.id, pid); res.json({ saved: false });
  } else { await run('INSERT INTO favorites VALUES (?,?)', req.user.id, pid); res.json({ saved: true }); }
}));

// ---------- notifications ----------
r.get('/notifications', auth, async (req, res) => {
  const items = await all('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100', req.user.id);
  const ann = await all(`SELECT id,title,body,created_at FROM announcements WHERE audience IN ('all',?) ORDER BY id DESC LIMIT 5`, req.user.is_provider ? 'providers' : 'customers');
  res.json({ items, unread: items.filter((i) => !i.read).length, announcements: ann });
});
r.post('/notifications/read', auth, async (req, res) => { await run('UPDATE notifications SET read=1 WHERE user_id=?', req.user.id); res.json({ ok: true }); });

// ---------- real-time stream (SSE). EventSource can't set headers, so token goes in query ----------
r.get('/stream', wrap(async (req, res) => {
  const u = await userFromToken(String(req.query.token || ''));
  if (!u || u.status !== 'active') return res.status(401).end();
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders(); res.write('retry: 3000\n\n');
  addClient(u.id, res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); removeClient(u.id, res); });
}));

// ---------- provider self-management ----------
const profileSchema = z.object({
  headline: z.string().trim().min(3).max(80), bio: z.string().trim().max(1000).default(''),
  skills: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  experience_years: z.number().int().min(0).max(60).default(0),
  city: z.string().trim().min(2).max(60), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
  radius_km: z.number().int().min(1).max(200).default(10),
  home_visit: z.boolean().default(true), remote: z.boolean().default(false), emergency: z.boolean().default(false),
  available_now: z.boolean().default(true),
  categories: z.array(z.number().int()).min(1, 'Pick at least one category').max(8),
});
const DEFAULT_HOURS = [1, 2, 3, 4, 5, 6];

async function saveProfile(uid, d, create) {
  if (!d.home_visit && !d.remote) throw bad('Choose home visits, remote, or both');
  const cats = await all(`SELECT id FROM categories WHERE active=1 AND id IN (${d.categories.map(() => '?').join(',')})`, ...d.categories);
  if (cats.length !== new Set(d.categories).size) throw bad('Unknown category selected');
  await tx(async () => {
    const v = [d.headline, d.bio, d.skills.join(','), d.experience_years, d.city, d.lat, d.lng, d.radius_km, +d.home_visit, +d.remote, +d.emergency, +d.available_now];
    if (create) {
      await run('INSERT INTO provider_profiles (user_id,headline,bio,skills,experience_years,city,lat,lng,radius_km,home_visit,remote,emergency,available_now) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', uid, ...v);
      await run('UPDATE users SET is_provider=1 WHERE id=?', uid);
      for (const wd of DEFAULT_HOURS) await run('INSERT INTO working_hours VALUES (?,?,?,?)', uid, wd, '09:00', '18:00');
    } else await run('UPDATE provider_profiles SET headline=?,bio=?,skills=?,experience_years=?,city=?,lat=?,lng=?,radius_km=?,home_visit=?,remote=?,emergency=?,available_now=? WHERE user_id=?', ...v, uid);
    await run('DELETE FROM provider_categories WHERE provider_id=?', uid);
    for (const c of cats) await run('INSERT INTO provider_categories VALUES (?,?)', uid, c.id);
  });
}
export const ownProfile = async (uid) => {
  const p = await get('SELECT * FROM provider_profiles WHERE user_id=?', uid);
  if (!p) return null;
  return {
    ...p, skills: p.skills ? p.skills.split(',') : [],
    categories: await all('SELECT c.id,c.name,c.icon FROM provider_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.provider_id=?', uid),
    portfolio: await all('SELECT id,url,caption FROM portfolio WHERE provider_id=?', uid),
    hours: await all('SELECT weekday,start_time,end_time FROM working_hours WHERE provider_id=? ORDER BY weekday', uid),
    time_off: await all("SELECT id,date,note FROM time_off WHERE provider_id=? AND date>=CURRENT_DATE::text ORDER BY date", uid),
  };
};

r.post('/provider/profile', auth, wrap(async (req, res) => {
  if (req.user.is_provider) throw new HttpError(409, 'You already have a provider profile');
  await saveProfile(req.user.id, parse(profileSchema, req.body), true);
  res.status(201).json(await ownProfile(req.user.id));
}));
r.get('/provider/profile', auth, providerOnly, wrap(async (req, res) => res.json(await ownProfile(req.user.id))));
r.put('/provider/profile', auth, providerOnly, wrap(async (req, res) => { await saveProfile(req.user.id, parse(profileSchema, req.body), false); res.json(await ownProfile(req.user.id)); }));
r.post('/provider/pause', auth, providerOnly, wrap(async (req, res) => {
  const { paused } = parse(z.object({ paused: z.boolean() }), req.body);
  const result = await run('UPDATE provider_profiles SET paused=? WHERE user_id=?', +paused, req.user.id);
  if (!result.changes) throw notFound('Provider profile not found');
  res.json({ paused });
}));
r.post('/provider/available-now', auth, providerOnly, wrap(async (req, res) => {
  const { value } = parse(z.object({ value: z.boolean() }), req.body);
  await run('UPDATE provider_profiles SET available_now=? WHERE user_id=?', +value, req.user.id); res.json({ value });
}));

const t = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
r.put('/provider/hours', auth, providerOnly, wrap(async (req, res) => {
  const hours = parse(z.array(z.object({ weekday: z.number().int().min(0).max(6), start_time: t, end_time: t }).refine((h) => h.start_time < h.end_time, 'End must be after start')), req.body);
  await tx(async () => {
    await run('DELETE FROM working_hours WHERE provider_id=?', req.user.id);
    for (const h of hours) await run('INSERT INTO working_hours VALUES (?,?,?,?) ON CONFLICT (provider_id,weekday) DO UPDATE SET start_time=EXCLUDED.start_time,end_time=EXCLUDED.end_time', req.user.id, h.weekday, h.start_time, h.end_time);
  });
  res.json((await ownProfile(req.user.id)).hours);
}));
r.post('/provider/time-off', auth, providerOnly, wrap(async (req, res) => {
  const d = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: z.string().max(100).optional() }), req.body);
  await run('INSERT INTO time_off (provider_id,date,note) VALUES (?,?,?)', req.user.id, d.date, d.note ?? null);
  res.status(201).json((await ownProfile(req.user.id)).time_off);
}));
r.delete('/provider/time-off/:id', auth, providerOnly, async (req, res) => {
  await run('DELETE FROM time_off WHERE id=? AND provider_id=?', req.params.id, req.user.id); res.json((await ownProfile(req.user.id)).time_off);
});
r.post('/provider/portfolio', auth, providerOnly, wrap(async (req, res) => {
  const d = parse(z.object({ url: z.string().max(2048).refine(isPublicAssetReference, 'Invalid image URL'), caption: z.string().max(100).optional() }), req.body);
  if ((await get('SELECT COUNT(*) n FROM portfolio WHERE provider_id=?', req.user.id)).n >= 12) throw bad('Portfolio is limited to 12 images');
  await run('INSERT INTO portfolio (provider_id,url,caption) VALUES (?,?,?)', req.user.id, d.url, d.caption ?? null);
  res.status(201).json((await ownProfile(req.user.id)).portfolio);
}));
r.delete('/provider/portfolio/:id', auth, providerOnly, async (req, res) => {
  await run('DELETE FROM portfolio WHERE id=? AND provider_id=?', req.params.id, req.user.id); res.json((await ownProfile(req.user.id)).portfolio);
});
r.post('/provider/verification', auth, providerOnly, wrap(async (req, res) => {
  const d = parse(z.object({ doc_url: z.string().max(2048).refine((value) =>
    value.startsWith('/uploads/') || (hasStorageConfig() && value.startsWith(`storage-private:${req.user.id}/`)),
  'Upload a private verification document first') }), req.body);
  const p = await get('SELECT verification v FROM provider_profiles WHERE user_id=?', req.user.id);
  if (p.v === 'verified') throw new HttpError(409, 'Already verified');
  await run("UPDATE provider_profiles SET verification='pending', verification_doc=? WHERE user_id=?", d.doc_url, req.user.id);
  res.json({ verification: 'pending' });
}));

export default r;
