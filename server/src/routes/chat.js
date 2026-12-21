import { Router } from 'express';
import { z } from 'zod';
import { all, get, run } from '../db.js';
import { auth, wrap, parse, bad, notFound, forbidden, emit, notify } from '../util.js';
import { createSignedAssetUrl, isAuthorizedAssetReference, isPrivateAssetReference } from '../storage.js';

const r = Router();

export async function ensureConversation(customerId, providerId, bookingId = null) {
  let c = await get('SELECT * FROM conversations WHERE customer_id=? AND provider_id=?', customerId, providerId);
  if (!c) { const { lastInsertRowid: id } = await run('INSERT INTO conversations (customer_id,provider_id,booking_id) VALUES (?,?,?)', customerId, providerId, bookingId); c = await get('SELECT * FROM conversations WHERE id=?', id); }
  else if (bookingId) await run('UPDATE conversations SET booking_id=? WHERE id=?', bookingId, c.id);
  return c;
}
export async function addMessage(conv, senderId, { body = '', image_url = null, booking_id = null, kind = 'text' }) {
  const { lastInsertRowid: id } = await run('INSERT INTO messages (conversation_id,sender_id,body,image_url,booking_id,kind) VALUES (?,?,?,?,?,?)', conv.id, senderId, body, image_url, booking_id, kind);
  const msg = await get('SELECT * FROM messages WHERE id=?', id);
  if (!isPrivateAssetReference(msg.image_url)) {
    for (const uid of [conv.customer_id, conv.provider_id]) emit(uid, 'message', { conversation_id: conv.id, message: msg });
  }
  return msg;
}
const visibleMessage = async (message) => ({
  ...message,
  image_url: isPrivateAssetReference(message.image_url) ? await createSignedAssetUrl(message.image_url) : message.image_url,
});

const mine = (c, uid) => c && (c.customer_id === uid || c.provider_id === uid);

r.get('/conversations', auth, async (req, res) => {
  const rows = await all(`
    SELECT c.id,c.booking_id,c.customer_id,c.provider_id,
      CASE WHEN c.customer_id=? THEN p.id ELSE cu.id END other_id,
      CASE WHEN c.customer_id=? THEN p.name ELSE cu.name END other_name,
      CASE WHEN c.customer_id=? THEN p.avatar ELSE cu.avatar END other_avatar,
      (SELECT body FROM messages m WHERE m.conversation_id=c.id ORDER BY m.id DESC LIMIT 1) last_body,
      (SELECT image_url FROM messages m WHERE m.conversation_id=c.id ORDER BY m.id DESC LIMIT 1) last_image,
      (SELECT created_at FROM messages m WHERE m.conversation_id=c.id ORDER BY m.id DESC LIMIT 1) last_at,
      (SELECT COUNT(*) FROM messages m WHERE m.conversation_id=c.id AND m.sender_id!=? AND m.read_at IS NULL) unread
    FROM conversations c JOIN users cu ON cu.id=c.customer_id JOIN users p ON p.id=c.provider_id
    WHERE c.customer_id=? OR c.provider_id=? ORDER BY last_at DESC`, ...Array(3).fill(req.user.id), req.user.id, req.user.id, req.user.id);
  res.json(await Promise.all(rows.filter((x) => x.last_at).map(async (row) => ({
    ...row,
    last_image: isPrivateAssetReference(row.last_image) ? await createSignedAssetUrl(row.last_image) : row.last_image,
  }))));
});

// Start (or reopen) a chat with a provider before booking.
r.post('/conversations', auth, wrap(async (req, res) => {
  const { provider_id } = parse(z.object({ provider_id: z.number().int() }), req.body);
  if (provider_id === req.user.id) throw bad("You can't message yourself");
  if (!await get('SELECT 1 FROM provider_profiles WHERE user_id=? AND paused=0', provider_id)) throw notFound('Provider not found');
  res.json(await ensureConversation(req.user.id, provider_id));
}));

r.get('/conversations/:id', auth, wrap(async (req, res) => {
  const c = await get('SELECT * FROM conversations WHERE id=?', +req.params.id);
  if (!c) throw notFound(); if (!mine(c, req.user.id)) throw forbidden();
  const { booking_id: bookingId } = parse(z.object({ booking_id: z.coerce.number().int().positive().optional() }), req.query);
  if (bookingId && !await get('SELECT id FROM bookings WHERE id=? AND customer_id=? AND provider_id=?', bookingId, c.customer_id, c.provider_id)) throw notFound('Booking not found');
  const bookingFilter = bookingId ? ' AND booking_id=?' : '';
  const readAt = await run(`UPDATE messages SET read_at=to_char(NOW(), 'YYYY-MM-DD"T"HH24:MI:SS') WHERE conversation_id=? AND sender_id!=?${bookingFilter} AND read_at IS NULL`, c.id, req.user.id, ...(bookingId ? [bookingId] : []));
  if (readAt.changes) emit(c.customer_id === req.user.id ? c.provider_id : c.customer_id, 'read', { conversation_id: c.id });
  const otherId = c.customer_id === req.user.id ? c.provider_id : c.customer_id;
  res.json({
    ...c, other: await get('SELECT id,name,avatar FROM users WHERE id=?', otherId),
    booking: bookingId ? await get('SELECT id,status,quote_amount,agreed_amount FROM bookings WHERE id=?', bookingId) : c.booking_id ? await get('SELECT id,status,quote_amount,agreed_amount FROM bookings WHERE id=?', c.booking_id) : null,
    messages: await Promise.all((await all(`SELECT * FROM messages WHERE conversation_id=?${bookingFilter} ORDER BY id`, c.id, ...(bookingId ? [bookingId] : []))).map(visibleMessage)),
  });
}));

r.post('/conversations/:id/messages', auth, wrap(async (req, res) => {
  const c = await get('SELECT * FROM conversations WHERE id=?', +req.params.id);
  if (!c) throw notFound(); if (!mine(c, req.user.id)) throw forbidden();
  const d = parse(z.object({ body: z.string().trim().max(2000).default(''), image_url: z.string().max(2048).refine((value) => isAuthorizedAssetReference(value, req.user.id), 'Invalid image URL').optional(), booking_id: z.number().int().positive().optional() }).refine((x) => x.body || x.image_url, 'Write a message or attach an image'), req.body);
  if (d.booking_id && !await get('SELECT id FROM bookings WHERE id=? AND customer_id=? AND provider_id=?', d.booking_id, c.customer_id, c.provider_id)) throw notFound('Booking not found');
  const msg = await addMessage(c, req.user.id, { ...d, booking_id: d.booking_id ?? c.booking_id });
  const visible = await visibleMessage(msg);
  if (isPrivateAssetReference(msg.image_url)) {
    for (const uid of [c.customer_id, c.provider_id]) emit(uid, 'message', { conversation_id: c.id, message: visible });
  }
  const to = c.customer_id === req.user.id ? c.provider_id : c.customer_id;
  await notify(to, `New message from ${req.user.name}`, d.body ? d.body.slice(0, 80) : '📷 Photo', `/chat/${c.id}`);
  res.status(201).json(visible);
}));

export default r;
