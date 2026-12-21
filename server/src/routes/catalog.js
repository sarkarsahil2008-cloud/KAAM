import { Router } from 'express';
import { z } from 'zod';
import { all, get, run } from '../db.js';
import { auth, optionalAuth, providerOnly, wrap, parse, bad, notFound, forbidden, haversine, fuzz } from '../util.js';
import { isPublicAssetReference } from '../storage.js';

const r = Router();
const STOP = new Set('i need someone to a an the my me for of on in at with please want looking find get can you who someone anyone do have is are help fix'.split(' '));
const ACTIVE_BLOCK = "('accepted','quotation_sent','confirmed','en_route','in_progress')";
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const PROVIDER_SQL = `
  SELECT u.id,u.name,u.avatar,p.headline,p.bio,p.skills,p.experience_years,p.city,p.lat,p.lng,p.radius_km,p.home_visit,p.remote,
         p.emergency,p.verification,p.featured,p.available_now,
         (SELECT ROUND(AVG(rating),1) FROM reviews WHERE provider_id=u.id) rating,
         (SELECT COUNT(*) FROM reviews WHERE provider_id=u.id) review_count,
         (SELECT COUNT(*) FROM bookings WHERE provider_id=u.id AND status='completed') jobs,
         (SELECT MIN(price) FROM listings WHERE provider_id=u.id AND status='active' AND price IS NOT NULL) min_price
  FROM users u JOIN provider_profiles p ON p.user_id=u.id WHERE u.status='active' AND p.paused=0`;

export function openNow(pid, hours, off, now = new Date()) {
  const h = hours.get(pid)?.get(now.getDay());
  return !!h && !off.get(pid)?.has(ymd(now)) && hhmm(now) >= h.start_time && hhmm(now) < h.end_time;
}
const loadSchedule = async () => {
  const hours = new Map(), off = new Map();
  for (const h of await all('SELECT * FROM working_hours')) (hours.get(h.provider_id) || hours.set(h.provider_id, new Map()).get(h.provider_id)).set(h.weekday, h);
  for (const o of await all("SELECT * FROM time_off WHERE date>=(CURRENT_DATE - INTERVAL '1 day')::date::text")) (off.get(o.provider_id) || off.set(o.provider_id, new Set()).get(o.provider_id)).add(o.date);
  return { hours, off };
};

// Public shape: strips exact coordinates and returns a jittered map point + distance only.
export async function card(p, loc, sched) {
  const { lat, lng, skills, ...rest } = p;
  const dist = loc ? +haversine(loc.lat, loc.lng, lat, lng).toFixed(1) : null;
  return {
    ...rest, skills: skills ? skills.split(',') : [], distance_km: dist, map: fuzz(lat, lng, p.id),
    is_open_now: !!p.available_now && openNow(p.id, sched.hours, sched.off),
    categories: await all('SELECT c.id,c.name,c.slug,c.icon FROM provider_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.provider_id=?', p.id),
  };
}
const locOf = (q) => (q.lat && q.lng && !isNaN(+q.lat) && !isNaN(+q.lng) ? { lat: +q.lat, lng: +q.lng } : null);

// ---------- categories ----------
r.get('/categories', async (_q, res) => res.json(await all(`
  SELECT c.id,c.name,c.slug,c.icon,
    (SELECT COUNT(*) FROM listings l JOIN users u ON u.id=l.provider_id JOIN provider_profiles p ON p.user_id=u.id WHERE l.category_id=c.id AND l.status='active' AND u.status='active' AND p.paused=0) listing_count
  FROM categories c WHERE c.active=1 ORDER BY listing_count DESC, c.name`)));

// ---------- search ----------
function relevance(row, q) {
  const text = q.toLowerCase();
  const tokens = text.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t && !STOP.has(t)).map((t) => t.replace(/(es|s)$/, ''));
  if (!tokens.length) return 1;
  const title = row.title.toLowerCase(), desc = row.description.toLowerCase(), cat = (row.cat_name + ' ' + row.cat_keywords).toLowerCase();
  const prof = (row.headline + ' ' + row.skills).toLowerCase();
  let s = 0;
  for (const phrase of row.cat_keywords.split(',').map((x) => x.trim()).filter(Boolean)) if (text.includes(phrase)) s += 6;
  for (const t of tokens) {
    if (title.includes(t)) s += 3;
    if (cat.includes(t)) s += 3;
    if (prof.includes(t)) s += 2;
    if (desc.includes(t)) s += 1;
  }
  return s;
}

r.get('/search', optionalAuth, wrap(async (req, res) => {
  const q = parse(z.object({
    q: z.string().max(200).default(''), category: z.string().optional(), pricing: z.enum(['fixed', 'hourly', 'quote']).optional(),
    mode: z.enum(['home', 'remote']).optional(), sort: z.enum(['relevance', 'distance', 'rating', 'price_low', 'price_high']).default('relevance'),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    maxDistance: z.coerce.number().positive().optional(), minPrice: z.coerce.number().min(0).optional(), maxPrice: z.coerce.number().min(0).optional(),
    minRating: z.coerce.number().min(0).max(5).optional(), minExperience: z.coerce.number().min(0).optional(),
    verified: z.enum(['1', '0']).optional(), availableNow: z.enum(['1', '0']).optional(), emergency: z.enum(['1', '0']).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20), offset: z.coerce.number().int().min(0).default(0),
  }), req.query);
  const loc = locOf(req.query), sched = await loadSchedule();
  const where = ["l.status='active'", "u.status='active'", 'c.active=1'], args = [];
  if (q.category) { where.push(/^\d+$/.test(q.category) ? 'c.id=?' : 'c.slug=?'); args.push(q.category); }
  if (q.pricing) { where.push('l.pricing_model=?'); args.push(q.pricing); }
  if (q.mode === 'home') where.push("l.location_type IN ('home_visit','both')");
  if (q.mode === 'remote') where.push("l.location_type IN ('remote','both')");
  if (q.emergency === '1') where.push('(l.emergency=1 OR p.emergency=1)');
  if (q.verified === '1') where.push("p.verification='verified'");
  if (q.minExperience) { where.push('p.experience_years>=?'); args.push(q.minExperience); }
  if (q.minPrice != null) { where.push('(l.price IS NULL OR l.price>=?)'); args.push(q.minPrice); }
  if (q.maxPrice != null) { where.push('(l.price IS NULL OR l.price<=?)'); args.push(q.maxPrice); }
  const rows = await all(`
    SELECT l.id listing_id,l.title,l.description,l.pricing_model,l.price,l.duration_min,l.location_type,l.emergency listing_emergency,l.photos,
           c.id cat_id,c.name cat_name,c.icon cat_icon,c.keywords cat_keywords, pr.*
    FROM listings l JOIN users u ON u.id=l.provider_id JOIN categories c ON c.id=l.category_id
    JOIN provider_profiles p ON p.user_id=u.id
    JOIN (${PROVIDER_SQL}) pr ON pr.id=u.id
    WHERE ${where.join(' AND ')}`, ...args);

  const provs = new Map((await all(PROVIDER_SQL)).map((x) => [x.id, x])), cards = new Map();
  let out = [];
  for (const row of rows) {
    const score = relevance(row, q.q);
    if (!score) continue;
    const dist = loc ? haversine(loc.lat, loc.lng, row.lat, row.lng) : null;
    const remoteOk = row.location_type !== 'home_visit';
    if (dist != null && !remoteOk && dist > row.radius_km) continue;        // outside provider's service radius
    if (q.maxDistance && dist != null && dist > q.maxDistance && !(remoteOk && q.mode === 'remote')) continue;
    if (q.minRating && (row.rating ?? 0) < q.minRating) continue;
    const open = !!row.available_now && openNow(row.id, sched.hours, sched.off);
    if (q.availableNow === '1' && !open) continue;
    if (q.date) {
      const wd = new Date(q.date + 'T12:00').getDay();
      if (!sched.hours.get(row.id)?.has(wd) || sched.off.get(row.id)?.has(q.date)) continue;
    }
    if (!cards.has(row.id)) cards.set(row.id, await card(provs.get(row.id), loc, sched));
    out.push({
      score, listing: { id: row.listing_id, title: row.title, description: row.description.slice(0, 160), pricing_model: row.pricing_model, price: row.price, duration_min: row.duration_min, location_type: row.location_type, emergency: !!row.listing_emergency, category: { id: row.cat_id, name: row.cat_name, icon: row.cat_icon } },
      provider: cards.get(row.id),
    });
  }
  const price = (x) => x.listing.price ?? Infinity;
  const by = {
    relevance: (a, b) => b.score - a.score || b.provider.featured - a.provider.featured || (b.provider.rating ?? 0) - (a.provider.rating ?? 0),
    distance: (a, b) => (a.provider.distance_km ?? 1e9) - (b.provider.distance_km ?? 1e9),
    rating: (a, b) => (b.provider.rating ?? 0) - (a.provider.rating ?? 0) || b.provider.review_count - a.provider.review_count,
    price_low: (a, b) => price(a) - price(b), price_high: (a, b) => (b.listing.price ?? -1) - (a.listing.price ?? -1),
  };
  const top = Math.max(0, ...out.map((x) => x.score));
  if (q.q.trim() && top >= 6) out = out.filter((x) => x.score >= top * 0.4); // drop weak keyword-only matches when strong ones exist
  out.sort(by[q.sort]);
  res.json({ total: out.length, results: out.slice(q.offset, q.offset + q.limit).map(({ score, ...x }) => x) });
}));

// ---------- home feed ----------
r.get('/home', optionalAuth, async (req, res) => {
  const loc = locOf(req.query), sched = await loadSchedule();
  const everyone = (await all(PROVIDER_SQL + ' AND EXISTS (SELECT 1 FROM listings l WHERE l.provider_id=u.id AND l.status=\'active\')')).filter((p) => p.id !== req.user?.id);
  const reachable = everyone.filter((p) => !loc || haversine(loc.lat, loc.lng, p.lat, p.lng) <= Math.max(p.radius_km, 25));
  const cards = new Map(await Promise.all(everyone.map(async (p) => [p.id, await card(p, loc, sched)])));
  const pick = (arr, n = 8) => arr.slice(0, n).map((p) => cards.get(p.id));
  const dist = (p) => cards.get(p.id).distance_km ?? 0;
  const viewed = req.user ? (await all('SELECT provider_id FROM recently_viewed WHERE user_id=? ORDER BY viewed_at DESC LIMIT 8', req.user.id)).map((x) => cards.get(x.provider_id)).filter(Boolean) : [];
  const mine = req.user ? (await all(`SELECT DISTINCT l.category_id FROM bookings b JOIN listings l ON l.id=b.listing_id WHERE b.customer_id=?`, req.user.id)).map((x) => x.category_id) : [];
  const recPool = mine.length ? reachable.filter((p) => cards.get(p.id).categories.some((c) => mine.includes(c.id))) : reachable;
  const rated = (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.review_count - a.review_count;
  res.json({
    categories: await all(`SELECT c.id,c.name,c.slug,c.icon FROM categories c WHERE c.active=1 ORDER BY (SELECT COUNT(*) FROM listings l JOIN provider_profiles p ON p.user_id=l.provider_id WHERE l.category_id=c.id AND l.status='active' AND p.paused=0) DESC, c.name`),
    nearby: pick([...reachable].sort((a, b) => dist(a) - dist(b))),
    top_rated: pick([...reachable].filter((p) => p.review_count >= 2).sort(rated)),
    available_now: pick(reachable.filter((p) => cards.get(p.id).is_open_now).sort((a, b) => dist(a) - dist(b))),
    featured: pick(everyone.filter((p) => p.featured)),
    recommended: pick([...recPool].sort(rated)),
    recently_viewed: viewed,
  });
});

// ---------- provider public profile ----------
r.get('/providers/:id', optionalAuth, wrap(async (req, res) => {
  const id = +req.params.id, loc = locOf(req.query);
  const p = await get(PROVIDER_SQL + ' AND u.id=?', id);
  if (!p) throw notFound('Provider not found');
  const c = await card(p, loc, await loadSchedule());
  if (req.user && req.user.id !== id) await run('INSERT INTO recently_viewed (user_id,provider_id) VALUES (?,?) ON CONFLICT(user_id,provider_id) DO UPDATE SET viewed_at=NOW()', req.user.id, id);
  res.json({
    ...c,
    portfolio: await all('SELECT id,url,caption FROM portfolio WHERE provider_id=?', id),
    hours: await all('SELECT weekday,start_time,end_time FROM working_hours WHERE provider_id=? ORDER BY weekday', id),
    listings: (await all(`SELECT l.id,l.title,l.description,l.pricing_model,l.price,l.duration_min,l.location_type,l.emergency,l.photos,c.name category,c.icon FROM listings l JOIN categories c ON c.id=l.category_id WHERE l.provider_id=? AND l.status='active'`, id)).map((l) => ({ ...l, photos: JSON.parse(l.photos) })),
    reviews: await reviewsFor(id, 10),
    is_favorite: req.user ? !!await get('SELECT 1 FROM favorites WHERE user_id=? AND provider_id=?', req.user.id, id) : false,
  });
}));
export const reviewsFor = async (pid, limit = 50) => await all(`
  SELECT r.id,r.rating,r.comment,r.reply,r.created_at, substr(u.name,1,strpos(u.name||' ',' ')-1)||' '||CASE WHEN strpos(u.name,' ')>0 THEN substr(u.name,strpos(u.name,' ')+1,1)||'.' ELSE '' END customer
  FROM reviews r JOIN users u ON u.id=r.customer_id WHERE r.provider_id=? ORDER BY r.id DESC LIMIT ?`, pid, limit);
r.get('/providers/:id/reviews', wrap(async (req, res) => res.json(await reviewsFor(+req.params.id))));

// ---------- availability slots ----------
r.get('/providers/:id/availability', wrap(async (req, res) => {
  const { date } = parse(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD') }), req.query);
  const pid = +req.params.id;
  if (!await get('SELECT 1 FROM provider_profiles WHERE user_id=? AND paused=0', pid)) throw notFound('Provider not found');
  res.json({ date, slots: await slotsFor(pid, date) });
}));
export async function slotsFor(pid, date, excludeId = 0) {
  const wd = new Date(date + 'T12:00').getDay();
  const h = await get('SELECT * FROM working_hours WHERE provider_id=? AND weekday=?', pid, wd);
  if (!h || await get('SELECT 1 FROM time_off WHERE provider_id=? AND date=?', pid, date)) return [];
  const taken = new Set();
  for (const b of await all(`SELECT b.scheduled_at,l.duration_min FROM bookings b JOIN listings l ON l.id=b.listing_id WHERE b.provider_id=? AND b.status IN ${ACTIVE_BLOCK} AND substr(b.scheduled_at,1,10)=? AND b.id!=?`, pid, date, excludeId)) {
    const start = +b.scheduled_at.slice(11, 13);
    for (let i = 0; i < Math.max(1, Math.ceil((b.duration_min || 60) / 60)); i++) taken.add(start + i);
  }
  const now = new Date(), slots = [];
  for (let hr = +h.start_time.slice(0, 2); hr < +h.end_time.slice(0, 2); hr++) {
    const time = `${pad(hr)}:00`;
    slots.push({ time, free: !taken.has(hr) && !(date === ymd(now) && `${date}T${time}` <= `${ymd(now)}T${hhmm(now)}`) && date >= ymd(now) });
  }
  return slots;
}

// ---------- listings ----------
const listingSchema = z.object({
  title: z.string().trim().min(3).max(100), category_id: z.number().int(), description: z.string().trim().min(10).max(2000),
  pricing_model: z.enum(['fixed', 'hourly', 'quote']), price: z.number().int().min(1).max(10_000_000).nullable().optional(),
  duration_min: z.number().int().min(15).max(24 * 60).nullable().optional(),
  location_type: z.enum(['home_visit', 'remote', 'both']).default('home_visit'),
  requirements: z.string().max(500).default(''), emergency: z.boolean().default(false),
  photos: z.array(z.string().max(2048).refine(isPublicAssetReference, 'Invalid image URL')).max(6).default([]),
}).refine((d) => d.pricing_model === 'quote' || d.price, { message: 'Set a price (fixed or hourly listings need one)', path: ['price'] });

const checkCategory = async (pid, cid) => {
  if (!await get('SELECT 1 FROM categories WHERE id=? AND active=1', cid)) throw bad('Unknown category');
  await run('INSERT INTO provider_categories VALUES (?,?) ON CONFLICT DO NOTHING', pid, cid);
};
const listingRow = async (id) => { const l = await get('SELECT * FROM listings WHERE id=?', id); return l && { ...l, photos: JSON.parse(l.photos) }; };

r.get('/listings/mine', auth, providerOnly, async (req, res) => res.json((await all(`
  SELECT l.*,c.name category,c.icon,(SELECT COUNT(*) FROM bookings b WHERE b.listing_id=l.id) bookings
  FROM listings l JOIN categories c ON c.id=l.category_id WHERE l.provider_id=? AND l.status!='removed' ORDER BY l.id DESC`, req.user.id)).map((l) => ({ ...l, photos: JSON.parse(l.photos) }))));

r.get('/listings/:id', optionalAuth, wrap(async (req, res) => {
  const l = await get(`SELECT l.*,c.name category,c.icon FROM listings l JOIN categories c ON c.id=l.category_id WHERE l.id=?`, +req.params.id);
  if (!l || l.status === 'removed' || (l.status === 'paused' && req.user?.id !== l.provider_id)) throw notFound('Listing not found');
  const p = await get(PROVIDER_SQL + ' AND u.id=?', l.provider_id);
  if (!p) throw notFound('Provider unavailable');
  res.json({ ...l, photos: JSON.parse(l.photos), provider: await card(p, locOf(req.query), await loadSchedule()) });
}));
r.post('/listings', auth, providerOnly, wrap(async (req, res) => {
  const d = parse(listingSchema, req.body); await checkCategory(req.user.id, d.category_id);
  const { lastInsertRowid: id } = await run('INSERT INTO listings (provider_id,category_id,title,description,pricing_model,price,duration_min,location_type,requirements,emergency,photos) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    req.user.id, d.category_id, d.title, d.description, d.pricing_model, d.pricing_model === 'quote' ? null : d.price, d.duration_min ?? null, d.location_type, d.requirements, +d.emergency, JSON.stringify(d.photos));
  res.status(201).json(await listingRow(id));
}));
r.put('/listings/:id', auth, providerOnly, wrap(async (req, res) => {
  const l = await get('SELECT provider_id FROM listings WHERE id=?', +req.params.id);
  if (!l) throw notFound(); if (l.provider_id !== req.user.id) throw forbidden();
  const d = parse(listingSchema, req.body); await checkCategory(req.user.id, d.category_id);
  await run('UPDATE listings SET category_id=?,title=?,description=?,pricing_model=?,price=?,duration_min=?,location_type=?,requirements=?,emergency=?,photos=? WHERE id=?',
    d.category_id, d.title, d.description, d.pricing_model, d.pricing_model === 'quote' ? null : d.price, d.duration_min ?? null, d.location_type, d.requirements, +d.emergency, JSON.stringify(d.photos), +req.params.id);
  res.json(await listingRow(+req.params.id));
}));
r.patch('/listings/:id/status', auth, providerOnly, wrap(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['active', 'paused']) }), req.body);
  const l = await get('SELECT provider_id,status FROM listings WHERE id=?', +req.params.id);
  if (!l) throw notFound(); if (l.provider_id !== req.user.id) throw forbidden();
  if (l.status === 'removed') throw bad('This listing was removed by an admin');
  await run('UPDATE listings SET status=? WHERE id=?', status, +req.params.id); res.json(await listingRow(+req.params.id));
}));
r.delete('/listings/:id', auth, providerOnly, wrap(async (req, res) => {
  const l = await get('SELECT provider_id FROM listings WHERE id=?', +req.params.id);
  if (!l) throw notFound(); if (l.provider_id !== req.user.id) throw forbidden();
  await run("UPDATE listings SET status='removed' WHERE id=?", +req.params.id); res.json({ ok: true });
}));

export default r;
