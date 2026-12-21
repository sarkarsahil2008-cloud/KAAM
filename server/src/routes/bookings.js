import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { all, get, run, tx } from '../db.js';
import { auth, providerOnly, wrap, parse, bad, notFound, forbidden, HttpError, haversine, notify, commissionFor } from '../util.js';
import { slotsFor } from './catalog.js';
import { ensureConversation, addMessage } from './chat.js';
import { createSignedAssetUrl, isAuthorizedAssetReference, isPrivateAssetReference } from '../storage.js';

const r = Router();
const TERMINAL = ['completed', 'cancelled'];
const REVEAL = ['confirmed', 'en_route', 'in_progress', 'completed', 'disputed'];
const LABEL = { pending: 'Pending', accepted: 'Accepted', quotation_sent: 'Quotation sent', confirmed: 'Confirmed', en_route: 'Provider en route', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled', disputed: 'Disputed' };
const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');

const SELECT = `
  SELECT b.*, l.title listing_title, l.pricing_model, l.price listing_price, l.duration_min, l.location_type, c.name category, c.icon category_icon,
         cu.name customer_name, cu.avatar customer_avatar, cu.phone customer_phone, pu.name provider_name, pu.avatar provider_avatar, pu.phone provider_phone, p.city provider_city,
         (SELECT id FROM conversations WHERE customer_id=b.customer_id AND provider_id=b.provider_id) conversation_id,
         (SELECT status FROM transactions t WHERE t.booking_id=b.id ORDER BY t.id DESC LIMIT 1) payment_status,
         (SELECT id FROM reviews rv WHERE rv.booking_id=b.id) review_id
  FROM bookings b JOIN listings l ON l.id=b.listing_id JOIN categories c ON c.id=l.category_id
  JOIN users cu ON cu.id=b.customer_id JOIN users pu ON pu.id=b.provider_id JOIN provider_profiles p ON p.user_id=b.provider_id`;

// What each side may see. Exact address only goes to the provider once the booking is confirmed.
async function view(b, uid, admin = false) {
  const isProvider = b.provider_id === uid, out = { ...b, photos: JSON.parse(b.photos), status_label: LABEL[b.status] };
  out.photos = await Promise.all(out.photos.map((photo) => isPrivateAssetReference(photo) ? createSignedAssetUrl(photo) : photo));
  if (!admin && REVEAL.includes(b.status)) out.contact_phone = isProvider ? b.customer_phone : b.provider_phone;
  delete out.customer_phone; delete out.provider_phone;
  const snap = b.address_snapshot ? JSON.parse(b.address_snapshot) : null;
  if (snap) {
    out.address = (!isProvider && !admin) || REVEAL.includes(b.status) ? snap : { label: snap.label, city: snap.city, line: 'Exact address is shared once you confirm the booking' };
  }
  delete out.address_snapshot; delete out.address_id;
  return out;
}
const load = async (id) => await get(SELECT + ' WHERE b.id=?', id);
async function access(id, user) {
  const b = await load(id);
  if (!b) throw notFound('Booking not found');
  if (![b.customer_id, b.provider_id].includes(user.id) && user.role !== 'admin') throw forbidden();
  return b;
}
const event = async (bid, status, actor, note = null) => await run('INSERT INTO booking_events (booking_id,status,actor_id,note) VALUES (?,?,?,?)', bid, status, actor, note);
const setStatus = async (b, status, actor, note, extra = {}) => {
  const cols = Object.keys(extra);
  await run(`UPDATE bookings SET status=?,updated_at=NOW()${cols.map((c) => `,${c}=?`).join('')} WHERE id=?`, status, ...cols.map((c) => extra[c]), b.id);
  await event(b.id, status, actor, note);
};

// ---------- create ----------
r.post('/bookings', auth, wrap(async (req, res) => {
  const d = parse(z.object({
    listing_id: z.number().int(), address_id: z.number().int().optional(), description: z.string().trim().min(10, 'Describe the problem in a few words').max(1500),
    photos: z.array(z.string().max(2048).refine((value) => isAuthorizedAssetReference(value, req.user.id), 'Invalid image URL')).max(5).default([]), scheduled_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Pick a date and time'),
    is_emergency: z.boolean().default(false),
  }), req.body);
  const l = await get(`SELECT l.*,p.lat,p.lng,p.radius_km,p.emergency pe,p.paused ppaused,u.status ustatus FROM listings l JOIN provider_profiles p ON p.user_id=l.provider_id JOIN users u ON u.id=l.provider_id WHERE l.id=?`, d.listing_id);
  if (!l || l.status !== 'active' || l.ustatus !== 'active' || l.ppaused) throw notFound('This service is no longer available');
  if (l.provider_id === req.user.id) throw bad("You can't book your own service");
  const date = d.scheduled_at.slice(0, 10), time = d.scheduled_at.slice(11, 13) + ':00';
  if (d.is_emergency) { if (!l.emergency && !l.pe) throw bad('This provider does not offer emergency service'); }
  else {
    if (d.scheduled_at <= localNow()) throw bad('Pick a time in the future');
    if (!(await slotsFor(l.provider_id, date)).some((s) => s.time === time && s.free)) throw new HttpError(409, 'That slot is not available. Pick another time.');
  }
  let snap = null;
  if (l.location_type !== 'remote') {
    const a = d.address_id && await get('SELECT * FROM addresses WHERE id=? AND user_id=?', d.address_id, req.user.id);
    if (!a) throw bad('Choose a service address');
    if (haversine(a.lat, a.lng, l.lat, l.lng) > l.radius_km) throw bad(`This provider only serves within ${l.radius_km} km of their base`);
    snap = JSON.stringify({ label: a.label, line: a.line, city: a.city, lat: a.lat, lng: a.lng });
  }
  const id = await tx(async () => {
    const { lastInsertRowid: id } = await run('INSERT INTO bookings (customer_id,provider_id,listing_id,address_id,address_snapshot,description,photos,scheduled_at,is_emergency) VALUES (?,?,?,?,?,?,?,?,?)',
      req.user.id, l.provider_id, l.id, d.address_id ?? null, snap, d.description, JSON.stringify(d.photos), d.scheduled_at, +d.is_emergency);
    await event(id, 'pending', req.user.id, 'Request sent');
    const conv = await ensureConversation(req.user.id, l.provider_id, id);
    await addMessage(conv, req.user.id, { body: d.description, booking_id: id });
    for (const p of d.photos) await addMessage(conv, req.user.id, { image_url: p, booking_id: id });
    return id;
  });
  await notify(l.provider_id, d.is_emergency ? '🚨 Emergency booking request' : 'New booking request', `${req.user.name} · ${l.title}`, `/bookings/${id}`);
  res.status(201).json(await view(await load(id), req.user.id));
}));

// ---------- list / detail ----------
r.get('/bookings', auth, wrap(async (req, res) => {
  const { role, status } = parse(z.object({ role: z.enum(['customer', 'provider']).default('customer'), status: z.string().optional() }), req.query);
  if (role === 'provider' && !req.user.is_provider) throw forbidden('Not a provider');
  const col = role === 'customer' ? 'b.customer_id' : 'b.provider_id';
  const statuses = status ? status.split(',') : null;
  const rows = await all(`${SELECT} WHERE ${col}=? ${statuses ? `AND b.status IN (${statuses.map(() => '?').join(',')})` : ''} ORDER BY b.scheduled_at DESC`, req.user.id, ...(statuses || []));
  res.json(await Promise.all(rows.map((b) => view(b, req.user.id))));
}));

r.get('/bookings/:id', auth, wrap(async (req, res) => {
  const b = await access(+req.params.id, req.user);
  res.json({
    ...await view(b, req.user.id, req.user.role === 'admin'),
    events: await all('SELECT e.status,e.note,e.created_at,u.name actor FROM booking_events e LEFT JOIN users u ON u.id=e.actor_id WHERE booking_id=? ORDER BY e.id', b.id),
    transaction: await get('SELECT * FROM transactions WHERE booking_id=? ORDER BY id DESC LIMIT 1', b.id) ?? null,
    review: await get('SELECT id,rating,comment,reply,created_at FROM reviews WHERE booking_id=?', b.id) ?? null,
    commission_rate: await commissionFor(b.provider_id),
  });
}));

// ---------- state machine ----------
const hoursFor = (l) => Math.max(1, Math.ceil((l.duration_min || 60) / 60));
const ACTIONS = {
  // provider actions
  accept: { who: 'provider', from: ['pending'], async run(b, u) {
    if (b.pricing_model === 'quote') throw bad('This is a quotation-based service. Send a quotation instead.');
    const amount = b.pricing_model === 'hourly' ? b.listing_price * hoursFor(b) : b.listing_price;
    await setStatus(b, 'accepted', u.id, `Accepted at ${inr(amount)}`, { quote_amount: amount, quote_note: b.pricing_model === 'hourly' ? `${inr(b.listing_price)}/hr × ${hoursFor(b)} hr estimate` : null });
    return [b.customer_id, 'Booking accepted', `${b.provider_name} accepted at ${inr(amount)}. Confirm to lock it in.`]; } },
  reject: { who: 'provider', from: ['pending'], schema: z.object({ reason: z.string().trim().max(300).optional() }), async run(b, u, d) {
    await setStatus(b, 'cancelled', u.id, d.reason || 'Declined by provider', { cancelled_by: u.id, cancel_reason: d.reason ?? 'Declined by provider' });
    return [b.customer_id, 'Booking declined', `${b.provider_name} can't take this one${d.reason ? ': ' + d.reason : ''}.`]; } },
  quote: { who: 'provider', from: ['pending', 'accepted', 'quotation_sent'], schema: z.object({ amount: z.number().int().min(1).max(10_000_000), note: z.string().trim().max(500).optional() }), async run(b, u, d) {
    await setStatus(b, 'quotation_sent', u.id, `Quotation ${inr(d.amount)}`, { quote_amount: d.amount, quote_note: d.note ?? null });
    return [b.customer_id, 'New quotation', `${b.provider_name} quoted ${inr(d.amount)}${d.note ? ' — ' + d.note : ''}`]; } },
  en_route: { who: 'provider', from: ['confirmed'], async run(b, u) { await setStatus(b, 'en_route', u.id); return [b.customer_id, 'Provider is on the way', `${b.provider_name} is heading to you.`]; } },
  start: { who: 'provider', from: ['confirmed', 'en_route'], async run(b, u) { await setStatus(b, 'in_progress', u.id, 'Job started'); return [b.customer_id, 'Job started', `${b.provider_name} has started the work.`]; } },
  complete: { who: 'provider', from: ['in_progress'], async run(b, u) {
    await run('UPDATE bookings SET provider_done=1,updated_at=NOW() WHERE id=?', b.id); await event(b.id, 'in_progress', u.id, 'Provider marked the job done');
    return [b.customer_id, 'Job marked as done', `Please confirm ${b.listing_title} is complete.`]; } },
  provider_cancel: { who: 'provider', from: ['accepted', 'quotation_sent', 'confirmed'], schema: z.object({ reason: z.string().trim().min(3).max(300) }), async run(b, u, d) {
    await setStatus(b, 'cancelled', u.id, d.reason, { cancelled_by: u.id, cancel_reason: d.reason });
    return [b.customer_id, 'Booking cancelled by provider', d.reason]; } },
  // customer actions
  confirm: { who: 'customer', from: ['accepted', 'quotation_sent'], async run(b, u) {
    if (!b.quote_amount) throw bad('Nothing to confirm yet');
    if (!(await slotsFor(b.provider_id, b.scheduled_at.slice(0, 10), b.id)).some((s) => s.time === b.scheduled_at.slice(11, 13) + ':00' && s.free) && !b.is_emergency) throw new HttpError(409, 'That slot was just taken. Ask the provider to reschedule.');
    await setStatus(b, 'confirmed', u.id, `Confirmed at ${inr(b.quote_amount)}`, { agreed_amount: b.quote_amount });
    return [b.provider_id, 'Booking confirmed', `${u.name} confirmed at ${inr(b.quote_amount)}. Address is now visible.`]; } },
  counter: { who: 'customer', from: ['pending', 'accepted', 'quotation_sent'], schema: z.object({ amount: z.number().int().min(1).max(10_000_000), note: z.string().trim().max(300).optional() }), async run(b, u, d) {
    await event(b.id, b.status, u.id, `Counter-offer ${inr(d.amount)}`);
    await addMessage(await ensureConversation(b.customer_id, b.provider_id), u.id, { kind: 'system', body: `💬 Counter-offer: ${inr(d.amount)}${d.note ? ' — ' + d.note : ''}`, booking_id: b.id });
    return [b.provider_id, 'Counter-offer received', `${u.name} offered ${inr(d.amount)}. Reply with a new quotation.`]; } },
  cancel: { who: 'customer', from: ['pending', 'accepted', 'quotation_sent', 'confirmed'], schema: z.object({ reason: z.string().trim().max(300).optional() }), async run(b, u, d) {
    await setStatus(b, 'cancelled', u.id, d.reason || 'Cancelled by customer', { cancelled_by: u.id, cancel_reason: d.reason ?? null });
    return [b.provider_id, 'Booking cancelled', `${u.name} cancelled${d.reason ? ': ' + d.reason : ''}.`]; } },
  approve: { who: 'customer', from: ['in_progress'], async run(b, u) {
    if (!b.provider_done) throw bad('The provider has not marked this job as done yet');
    await setStatus(b, 'completed', u.id, 'Customer confirmed completion');
    return [b.provider_id, 'Job confirmed complete', `${u.name} confirmed completion. Payment of ${inr(b.agreed_amount)} is due.`]; } },
  dispute: { who: 'customer', from: ['confirmed', 'en_route', 'in_progress', 'completed'], schema: z.object({ reason: z.string().trim().min(10, 'Tell us what went wrong').max(1000) }), async run(b, u, d) {
    await setStatus(b, 'disputed', u.id, d.reason);
    await run("INSERT INTO reports (reporter_id,target_type,target_id,kind,reason) VALUES (?,?,?,?,?)", u.id, 'booking', b.id, 'dispute', d.reason);
    return [b.provider_id, 'Booking disputed', 'The customer raised a dispute. Our team will review it.']; } },
};

r.post('/bookings/:id/:action', auth, wrap(async (req, res, next) => {
  const a = ACTIONS[req.params.action];
  if (!a) return next();
  const b = await access(+req.params.id, req.user);
  const role = b.provider_id === req.user.id ? 'provider' : b.customer_id === req.user.id ? 'customer' : null;
  if (role !== a.who) throw forbidden(`Only the ${a.who} can do this`);
  if (!a.from.includes(b.status)) throw new HttpError(409, `Can't do that while the booking is "${LABEL[b.status]}"`);
  if (req.params.action === 'complete' && b.provider_done) throw new HttpError(409, 'Already marked done');
  const d = a.schema ? parse(a.schema, req.body) : {};
  const n = await tx(async () => await a.run(b, req.user, d));
  if (n) await notify(n[0], n[1], n[2], `/bookings/${b.id}`);
  res.json(await view(await load(b.id), req.user.id));
}));

// ---------- payments (sandbox only: no real money moves) ----------
r.post('/bookings/:id/pay', auth, wrap(async (req, res) => {
  const { method } = parse(z.object({ method: z.enum(['upi', 'card', 'netbanking', 'cash']) }), req.body);
  const b = await access(+req.params.id, req.user);
  if (b.customer_id !== req.user.id) throw forbidden('Only the customer pays');
  if (b.status !== 'completed') throw new HttpError(409, 'Pay after the job is confirmed complete');
  const prev = await get("SELECT id FROM transactions WHERE booking_id=? AND status IN ('paid','pending_cash')", b.id);
  if (prev) throw new HttpError(409, 'Payment already recorded for this booking');
  if (method !== 'cash' && process.env.PAYMENT_MODE === 'live') throw new HttpError(501, 'Live payment gateway is not configured on this server');
  const rate = await commissionFor(b.provider_id), amount = b.agreed_amount, fee = Math.round((amount * rate) / 100);
  const sandbox = method !== 'cash';
  const { lastInsertRowid: id } = await run('INSERT INTO transactions (booking_id,payer_id,payee_id,method,amount,commission_rate,commission_amount,provider_amount,status,is_test,gateway_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    b.id, b.customer_id, b.provider_id, method, amount, rate, fee, amount - fee, method === 'cash' ? 'pending_cash' : 'paid', +sandbox, sandbox ? 'sbx_' + crypto.randomBytes(6).toString('hex') : null);
  await event(b.id, 'completed', req.user.id, method === 'cash' ? 'Cash payment chosen' : `Paid via ${method.toUpperCase()} (sandbox)`);
  await notify(b.provider_id, method === 'cash' ? 'Customer will pay cash' : 'Payment received (test mode)', `${inr(amount)} for ${b.listing_title}${method === 'cash' ? '. Confirm once you have the cash.' : ''}`, `/bookings/${b.id}`);
  res.status(201).json({ ...(await get('SELECT * FROM transactions WHERE id=?', id)), sandbox });
}));

r.post('/bookings/:id/cash-received', auth, providerOnly, wrap(async (req, res) => {
  const b = await access(+req.params.id, req.user);
  if (b.provider_id !== req.user.id) throw forbidden();
  const t = await get("SELECT * FROM transactions WHERE booking_id=? AND status='pending_cash'", b.id);
  if (!t) throw new HttpError(409, 'No pending cash payment on this booking');
  await run("UPDATE transactions SET status='paid' WHERE id=?", t.id);
  await event(b.id, 'completed', req.user.id, 'Provider confirmed cash received');
  await notify(b.customer_id, 'Payment settled', `${b.provider_name} confirmed your cash payment. Leave a review!`, `/bookings/${b.id}`);
  res.json(await get('SELECT * FROM transactions WHERE id=?', t.id));
}));

// ---------- reviews ----------
r.post('/bookings/:id/review', auth, wrap(async (req, res) => {
  const d = parse(z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).default('') }), req.body);
  const b = await access(+req.params.id, req.user);
  if (b.customer_id !== req.user.id) throw forbidden('Only the customer can review');
  if (b.status !== 'completed') throw new HttpError(409, 'You can review once the job is completed');
  if (await get('SELECT 1 FROM reviews WHERE booking_id=?', b.id)) throw new HttpError(409, 'You already reviewed this booking');
  await run('INSERT INTO reviews (booking_id,customer_id,provider_id,rating,comment) VALUES (?,?,?,?,?)', b.id, b.customer_id, b.provider_id, d.rating, d.comment);
  await notify(b.provider_id, `New ${d.rating}★ review`, d.comment.slice(0, 80), '/provider/reviews');
  res.status(201).json({ ok: true });
}));
r.post('/reviews/:id/reply', auth, providerOnly, wrap(async (req, res) => {
  const { reply } = parse(z.object({ reply: z.string().trim().min(1).max(500) }), req.body);
  const rv = await get('SELECT provider_id FROM reviews WHERE id=?', +req.params.id);
  if (!rv) throw notFound(); if (rv.provider_id !== req.user.id) throw forbidden();
  await run('UPDATE reviews SET reply=? WHERE id=?', reply, +req.params.id); res.json({ ok: true });
}));
r.get('/provider/reviews', auth, providerOnly, async (req, res) => res.json({
  summary: await get('SELECT ROUND(AVG(rating),1) avg, COUNT(*) count FROM reviews WHERE provider_id=?', req.user.id),
  distribution: await all('SELECT rating, COUNT(*) n FROM reviews WHERE provider_id=? GROUP BY rating', req.user.id),
  items: await all('SELECT r.*, u.name customer, l.title listing FROM reviews r JOIN users u ON u.id=r.customer_id JOIN bookings b ON b.id=r.booking_id JOIN listings l ON l.id=b.listing_id WHERE r.provider_id=? ORDER BY r.id DESC', req.user.id),
}));

// ---------- reports ----------
r.post('/reports', auth, wrap(async (req, res) => {
  const d = parse(z.object({ target_type: z.enum(['user', 'listing', 'booking']), target_id: z.number().int(), kind: z.enum(['report', 'complaint']).default('report'), reason: z.string().trim().min(10, 'Please give a few details').max(1000) }), req.body);
  const exists = { user: 'users', listing: 'listings', booking: 'bookings' }[d.target_type];
  if (!await get(`SELECT 1 FROM ${exists} WHERE id=?`, d.target_id)) throw notFound('Nothing to report');
  if (d.target_type === 'user' && d.target_id === req.user.id) throw bad("You can't report yourself");
  await run('INSERT INTO reports (reporter_id,target_type,target_id,kind,reason) VALUES (?,?,?,?,?)', req.user.id, d.target_type, d.target_id, d.kind, d.reason);
  res.status(201).json({ ok: true });
}));
r.post('/support', auth, wrap(async (req, res) => {
  const { message } = parse(z.object({ message: z.string().trim().min(10, 'Please give a few details').max(1000) }), req.body);
  const admin = await get("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1");
  await run("INSERT INTO reports (reporter_id,target_type,target_id,kind,reason) VALUES (?,?,?,?,?)", req.user.id, 'user', admin.id, 'complaint', 'Support request: ' + message);
  res.status(201).json({ ok: true });
}));
r.get('/reports/mine', auth, async (req, res) => res.json(await all('SELECT * FROM reports WHERE reporter_id=? ORDER BY id DESC', req.user.id)));

// ---------- transactions, earnings, dashboards ----------
r.get('/transactions', auth, async (req, res) => res.json(await all(`
  SELECT t.*, l.title listing_title, cu.name customer_name, pu.name provider_name, (SELECT COALESCE(SUM(amount),0) FROM refunds WHERE transaction_id=t.id) refunded
  FROM transactions t JOIN bookings b ON b.id=t.booking_id JOIN listings l ON l.id=b.listing_id JOIN users cu ON cu.id=t.payer_id JOIN users pu ON pu.id=t.payee_id
  WHERE t.payer_id=? OR t.payee_id=? ORDER BY t.id DESC`, req.user.id, req.user.id)));

r.get('/provider/earnings', auth, providerOnly, async (req, res) => {
  const sum = async (where) => await get(`SELECT COALESCE(SUM(amount),0) gross, COALESCE(SUM(commission_amount),0) commission, COALESCE(SUM(provider_amount),0) net, COUNT(*) n FROM transactions WHERE payee_id=? AND ${where}`, req.user.id);
  res.json({
    settled: await sum("status='paid'"), pending_cash: await sum("status='pending_cash'"), refunded: await sum("status='refunded'"),
    this_month: await sum("status='paid' AND to_char(created_at,'YYYY-MM')=to_char(NOW(),'YYYY-MM')"),
    monthly: (await all("SELECT to_char(created_at,'YYYY-MM') month, SUM(amount) gross, SUM(commission_amount) commission, SUM(provider_amount) net FROM transactions WHERE payee_id=? AND status='paid' GROUP BY month ORDER BY month DESC LIMIT 6", req.user.id)).reverse(),
    commission_rate: await commissionFor(req.user.id),
    awaiting_payment: await all(`SELECT b.id,l.title,b.agreed_amount FROM bookings b JOIN listings l ON l.id=b.listing_id WHERE b.provider_id=? AND b.status='completed' AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.booking_id=b.id AND t.status IN ('paid','pending_cash'))`, req.user.id),
  });
});

r.get('/provider/dashboard', auth, providerOnly, async (req, res) => {
  const id = req.user.id, n = async (w) => (await get(`SELECT COUNT(*) n FROM bookings WHERE provider_id=? AND ${w}`, id)).n;
  res.json({
    pending: await n("status='pending'"), awaiting_customer: await n("status IN ('accepted','quotation_sent')"),
    active: await n("status IN ('confirmed','en_route','in_progress')"), completed: await n("status='completed'"),
    today: await Promise.all((await all(`${SELECT} WHERE b.provider_id=? AND substr(b.scheduled_at,1,10)=CURRENT_DATE::text AND b.status IN ('confirmed','en_route','in_progress') ORDER BY b.scheduled_at`, id)).map((b) => view(b, id))),
    rating: await get('SELECT ROUND(AVG(rating),1) avg, COUNT(*) count FROM reviews WHERE provider_id=?', id),
    month_net: (await get("SELECT COALESCE(SUM(provider_amount),0) v FROM transactions WHERE payee_id=? AND status='paid' AND to_char(created_at,'YYYY-MM')=to_char(NOW(),'YYYY-MM')", id)).v,
    verification: (await get('SELECT verification v FROM provider_profiles WHERE user_id=?', id)).v,
  });
});
r.get('/provider/calendar', auth, providerOnly, wrap(async (req, res) => {
  const { month } = parse(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }), req.query);
  res.json({
    bookings: await Promise.all((await all(`${SELECT} WHERE b.provider_id=? AND substr(b.scheduled_at,1,7)=? AND b.status NOT IN ('cancelled') ORDER BY b.scheduled_at`, req.user.id, month)).map((b) => view(b, req.user.id))),
    time_off: await all("SELECT id,date,note FROM time_off WHERE provider_id=? AND substr(date,1,7)=?", req.user.id, month),
  });
}));

export default r;
