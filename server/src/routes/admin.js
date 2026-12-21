import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, tx } from '../db.js';
import { auth, adminOnly, wrap, parse, bad, notFound, HttpError, notify, setting } from '../util.js';
import { createSignedAssetUrl } from '../storage.js';

const r = Router();
r.use(auth, adminOnly);
const like = (q) => `%${q.replace(/[%_]/g, '')}%`;

r.get('/analytics', async (_q, res) => {
  const n = async (sql, ...a) => (await get(sql, ...a)).n;
  res.json({
    users: await n('SELECT COUNT(*) n FROM users WHERE role!=\'admin\''), providers: await n('SELECT COUNT(*) n FROM provider_profiles'),
    verified: await n("SELECT COUNT(*) n FROM provider_profiles WHERE verification='verified'"), pending_verifications: await n("SELECT COUNT(*) n FROM provider_profiles WHERE verification='pending'"),
    listings: await n("SELECT COUNT(*) n FROM listings WHERE status='active'"), bookings: await n('SELECT COUNT(*) n FROM bookings'),
    open_reports: await n("SELECT COUNT(*) n FROM reports WHERE status='open'"),
    gmv: await n("SELECT COALESCE(SUM(amount),0) n FROM transactions WHERE status='paid'"), commission: await n("SELECT COALESCE(SUM(commission_amount),0) n FROM transactions WHERE status='paid'"),
    refunds: await n('SELECT COALESCE(SUM(amount),0) n FROM refunds'),
    by_status: await all('SELECT status, COUNT(*) n FROM bookings GROUP BY status'),
    by_category: await all("SELECT c.icon,c.name,COUNT(b.id) bookings FROM categories c LEFT JOIN listings l ON l.category_id=c.id LEFT JOIN bookings b ON b.listing_id=l.id GROUP BY c.id ORDER BY bookings DESC LIMIT 8"),
    signups: await all("SELECT created_at::date day, COUNT(*) n FROM users WHERE created_at>=(CURRENT_DATE - INTERVAL '13 days') GROUP BY day ORDER BY day"),
    bookings_daily: await all("SELECT created_at::date day, COUNT(*) n FROM bookings WHERE created_at>=(CURRENT_DATE - INTERVAL '13 days') GROUP BY day ORDER BY day"),
    commission_rate: Number(await setting('commission_rate')),
  });
});
r.get('/activity', async (_q, res) => res.json(await all(`
  SELECT e.created_at,e.status,e.note,e.booking_id,u.name actor FROM booking_events e LEFT JOIN users u ON u.id=e.actor_id ORDER BY e.id DESC LIMIT 30`)));

// ----- users -----
r.get('/users', async (req, res) => {
  const { q = '', role = '', status = '' } = req.query;
  const w = ['1=1'], a = [];
  if (q) { w.push('(u.name ILIKE ? OR u.email ILIKE ?)'); a.push(like(String(q)), like(String(q))); }
  if (role === 'provider') w.push('u.is_provider=1'); else if (role === 'customer') w.push('u.is_provider=0'); else if (role === 'admin') w.push("u.role='admin'");
  if (status) { w.push('u.status=?'); a.push(status); }
  res.json(await all(`SELECT u.id,u.name,u.email,u.phone,u.role,u.is_provider,u.status,u.created_at,
    (SELECT COUNT(*) FROM bookings WHERE customer_id=u.id) bookings_made,(SELECT COUNT(*) FROM bookings WHERE provider_id=u.id) bookings_received
    FROM users u WHERE ${w.join(' AND ')} ORDER BY u.id DESC LIMIT 200`, ...a));
});
r.post('/users/:id/status', wrap(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['active', 'suspended']) }), req.body);
  const u = await get('SELECT id,role FROM users WHERE id=?', +req.params.id);
  if (!u) throw notFound(); if (u.role === 'admin') throw bad("Admin accounts can't be suspended here");
  await run('UPDATE users SET status=? WHERE id=?', status, u.id); res.json({ ok: true, status });
}));

// ----- providers -----
r.get('/providers', wrap(async (req, res) => {
  const v = req.query.verification;
  res.json(await all(`SELECT u.id,u.name,u.email,u.status,p.headline,p.city,p.verification,
    (p.verification_doc IS NOT NULL) has_verification_doc,p.featured,p.commission_override,
    (SELECT COUNT(*) FROM listings WHERE provider_id=u.id AND status='active') listings,
    (SELECT ROUND(AVG(rating),1) FROM reviews WHERE provider_id=u.id) rating
    FROM users u JOIN provider_profiles p ON p.user_id=u.id ${v ? 'WHERE p.verification=?' : ''} ORDER BY (p.verification='pending') DESC, u.id DESC`, ...(v ? [v] : [])));
}));
r.get('/providers/:id/verification-doc', wrap(async (req, res) => {
  const provider = await get('SELECT verification_doc FROM provider_profiles WHERE user_id=?', +req.params.id);
  if (!provider?.verification_doc) throw notFound('Verification document not found');
  const url = provider.verification_doc.startsWith('storage-private:')
    ? await createSignedAssetUrl(provider.verification_doc)
    : provider.verification_doc;
  res.json({ url });
}));
r.post('/providers/:id/verify', wrap(async (req, res) => {
  const { decision, note } = parse(z.object({ decision: z.enum(['verified', 'rejected', 'unverified']), note: z.string().max(300).optional() }), req.body);
  const id = +req.params.id;
  if (!(await run('UPDATE provider_profiles SET verification=? WHERE user_id=?', decision, id)).changes) throw notFound();
  if (decision !== 'unverified') await notify(id, decision === 'verified' ? '✅ You are now verified' : 'Verification not approved', note || (decision === 'verified' ? 'Your profile now shows the verified badge.' : 'Please upload a clearer ID document and resubmit.'), '/provider/profile');
  res.json({ ok: true });
}));
r.post('/providers/:id/featured', wrap(async (req, res) => {
  const { value } = parse(z.object({ value: z.boolean() }), req.body);
  if (!(await run('UPDATE provider_profiles SET featured=? WHERE user_id=?', +value, +req.params.id)).changes) throw notFound(); res.json({ ok: true });
}));
r.post('/providers/:id/commission', wrap(async (req, res) => {
  const { rate } = parse(z.object({ rate: z.number().min(0).max(50).nullable() }), req.body);
  if (!(await run('UPDATE provider_profiles SET commission_override=? WHERE user_id=?', rate, +req.params.id)).changes) throw notFound(); res.json({ ok: true });
}));

// ----- categories -----
const cat = z.object({ name: z.string().trim().min(2).max(40), icon: z.string().trim().min(1).max(8), keywords: z.string().trim().max(400).default(''), active: z.boolean().default(true) });
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
r.get('/categories', async (_q, res) => res.json(await all('SELECT c.*,(SELECT COUNT(*) FROM listings l WHERE l.category_id=c.id) listings FROM categories c ORDER BY c.name')));
r.post('/categories', wrap(async (req, res) => {
  const d = parse(cat, req.body);
  if (await get('SELECT 1 FROM categories WHERE slug=? OR name=?', slug(d.name), d.name)) throw new HttpError(409, 'Category already exists');
  await run('INSERT INTO categories (name,slug,icon,keywords,active) VALUES (?,?,?,?,?)', d.name, slug(d.name), d.icon, d.keywords.toLowerCase(), +d.active);
  res.status(201).json({ ok: true });
}));
r.put('/categories/:id', wrap(async (req, res) => {
  const d = parse(cat, req.body);
  if (!(await run('UPDATE categories SET name=?,icon=?,keywords=?,active=? WHERE id=?', d.name, d.icon, d.keywords.toLowerCase(), +d.active, +req.params.id)).changes) throw notFound();
  res.json({ ok: true });
}));

// ----- listings (moderation) -----
r.get('/listings', async (req, res) => res.json(await all(`SELECT l.id,l.title,l.status,l.pricing_model,l.price,c.name category,u.name provider,u.id provider_id,
  (SELECT COUNT(*) FROM reports WHERE target_type='listing' AND target_id=l.id AND status='open') open_reports
  FROM listings l JOIN categories c ON c.id=l.category_id JOIN users u ON u.id=l.provider_id ${req.query.status ? 'WHERE l.status=?' : ''} ORDER BY open_reports DESC,l.id DESC LIMIT 200`, ...(req.query.status ? [req.query.status] : []))));
r.post('/listings/:id/status', wrap(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['active', 'paused', 'removed']) }), req.body);
  const l = await get('SELECT provider_id,title FROM listings WHERE id=?', +req.params.id); if (!l) throw notFound();
  await run('UPDATE listings SET status=? WHERE id=?', status, +req.params.id);
  if (status === 'removed') await notify(l.provider_id, 'Listing removed', `"${l.title}" was removed by moderators.`, '/provider/listings');
  res.json({ ok: true });
}));

// ----- bookings & transactions -----
r.get('/bookings', async (req, res) => res.json(await all(`SELECT b.id,b.status,b.scheduled_at,b.agreed_amount,b.quote_amount,l.title,cu.name customer,pu.name provider,b.created_at FROM bookings b JOIN listings l ON l.id=b.listing_id
  JOIN users cu ON cu.id=b.customer_id JOIN users pu ON pu.id=b.provider_id ${req.query.status ? 'WHERE b.status=?' : ''} ORDER BY b.id DESC LIMIT 200`, ...(req.query.status ? [req.query.status] : []))));
r.get('/transactions', async (_q, res) => res.json(await all(`SELECT t.*,b.id booking,cu.name customer,pu.name provider,(SELECT COALESCE(SUM(amount),0) FROM refunds WHERE transaction_id=t.id) refunded
  FROM transactions t JOIN bookings b ON b.id=t.booking_id JOIN users cu ON cu.id=t.payer_id JOIN users pu ON pu.id=t.payee_id ORDER BY t.id DESC LIMIT 200`)));

async function refund(txn, adminId, reason) {
  const left = txn.amount - (await get('SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE transaction_id=?', txn.id)).s;
  if (txn.status !== 'paid' || left <= 0) throw new HttpError(409, 'Nothing left to refund on this transaction');
  await run('INSERT INTO refunds (transaction_id,amount,reason,created_by) VALUES (?,?,?,?)', txn.id, left, reason ?? null, adminId);
  await run("UPDATE transactions SET status='refunded' WHERE id=?", txn.id);
  await notify(txn.payer_id, 'Refund recorded', `₹${left.toLocaleString('en-IN')} refunded${txn.is_test ? ' (test transaction)' : ''}.`, `/bookings/${txn.booking_id}`);
}
r.post('/transactions/:id/refund', wrap(async (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().trim().min(3).max(300) }), req.body);
  const t = await get('SELECT * FROM transactions WHERE id=?', +req.params.id); if (!t) throw notFound();
  await refund(t, req.user.id, reason); res.json({ ok: true });
}));

// ----- reports, complaints, disputes -----
r.get('/reports', async (req, res) => res.json(await all(`SELECT r.*,u.name reporter,
  CASE r.target_type WHEN 'user' THEN (SELECT name FROM users WHERE id=r.target_id) WHEN 'listing' THEN (SELECT title FROM listings WHERE id=r.target_id) ELSE 'Booking #'||r.target_id END target_label
  FROM reports r JOIN users u ON u.id=r.reporter_id ${req.query.status ? 'WHERE r.status=?' : ''} ORDER BY (r.status='open') DESC, r.id DESC LIMIT 200`, ...(req.query.status ? [req.query.status] : []))));
r.post('/reports/:id/resolve', wrap(async (req, res) => {
  const d = parse(z.object({ status: z.enum(['resolved', 'dismissed']), resolution: z.string().trim().min(3).max(500), booking_outcome: z.enum(['completed', 'cancelled']).optional(), refund: z.boolean().optional() }), req.body);
  const rep = await get('SELECT * FROM reports WHERE id=?', +req.params.id); if (!rep) throw notFound();
  if (rep.status !== 'open') throw new HttpError(409, 'Already handled');
  await tx(async () => {
    if (rep.kind === 'dispute' && rep.target_type === 'booking') {
      const b = await get('SELECT * FROM bookings WHERE id=?', rep.target_id);
      if (d.booking_outcome) { await run('UPDATE bookings SET status=?,updated_at=NOW() WHERE id=?', d.booking_outcome, b.id); await run('INSERT INTO booking_events (booking_id,status,actor_id,note) VALUES (?,?,?,?)', b.id, d.booking_outcome, req.user.id, `Dispute resolved: ${d.resolution}`); }
      if (d.refund) { const t = await get("SELECT * FROM transactions WHERE booking_id=? AND status='paid'", b.id); if (!t) throw bad('No paid transaction to refund'); await refund(t, req.user.id, d.resolution); }
      for (const uid of [b.customer_id, b.provider_id]) await notify(uid, 'Dispute resolved', d.resolution, `/bookings/${b.id}`);
    } else await notify(rep.reporter_id, 'Your report was reviewed', d.resolution);
    await run('UPDATE reports SET status=?,resolution=? WHERE id=?', d.status, d.resolution, rep.id);
  });
  res.json({ ok: true });
}));

// ----- settings & announcements -----
r.get('/settings', async (_q, res) => res.json({ commission_rate: Number(await setting('commission_rate')) }));
r.put('/settings', wrap(async (req, res) => {
  const { commission_rate } = parse(z.object({ commission_rate: z.number().min(0).max(50) }), req.body);
  await run("INSERT INTO settings (key,value) VALUES ('commission_rate',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", String(commission_rate)); res.json({ commission_rate });
}));
r.get('/announcements', async (_q, res) => res.json(await all('SELECT * FROM announcements ORDER BY id DESC LIMIT 50')));
r.post('/announcements', wrap(async (req, res) => {
  const d = parse(z.object({ title: z.string().trim().min(3).max(100), body: z.string().trim().min(3).max(600), audience: z.enum(['all', 'customers', 'providers']).default('all') }), req.body);
  await tx(async () => {
    await run('INSERT INTO announcements (title,body,audience) VALUES (?,?,?)', d.title, d.body, d.audience);
    const w = { all: '', customers: 'AND is_provider=0', providers: 'AND is_provider=1' }[d.audience];
    for (const u of await all(`SELECT id FROM users WHERE status='active' AND role!='admin' ${w}`)) await notify(u.id, '📣 ' + d.title, d.body);
  });
  res.status(201).json({ ok: true });
}));

export default r;
