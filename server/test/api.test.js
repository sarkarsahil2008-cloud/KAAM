import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET = 'test-secret';
await import('../src/seed.js');
const { app } = await import('../src/index.js');

let server, base;
before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}/api`; ok(); }); }));
after(() => server.close());

const call = async (method, path, token, body) => {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'Kaam@1234' })).body.token;
const slotDate = (offset = 3) => { const d = new Date(); d.setDate(d.getDate() + offset); while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const LOC = 'lat=26.1537&lng=91.788';

test('auth: wrong password rejected, register validates, duplicate email blocked', async () => {
  assert.equal((await call('POST', '/auth/login', null, { email: 'neha@kaam.in', password: 'nope' })).status, 401);
  assert.equal((await call('POST', '/auth/register', null, { name: 'X', email: 'bad', password: '123' })).status, 400);
  const ok = await call('POST', '/auth/register', null, { name: 'New Person', email: 'new@kaam.in', password: 'longenough1' });
  assert.equal(ok.status, 201); assert.ok(ok.body.token);
  assert.equal((await call('POST', '/auth/register', null, { name: 'New Person', email: 'new@kaam.in', password: 'longenough1' })).status, 409);
});

test('profile updates can set and clear the avatar and phone', async () => {
  const token = (await call('POST', '/auth/register', null, { name: 'Profile Tester', email: 'profile@kaam.in', password: 'longenough1' })).body.token;
  const avatar = '/uploads/profile-test.png';
  const updated = await call('PATCH', '/me', token, { avatar, phone: '+15551234567' });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.avatar, avatar);
  assert.equal(updated.body.phone, '+15551234567');

  const cleared = await call('PATCH', '/me', token, { avatar: null, phone: null });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.avatar, null);
  assert.equal(cleared.body.phone, null);
});

test('natural-language search finds the right provider and never leaks exact coordinates', async () => {
  const r = await call('GET', `/search?q=${encodeURIComponent('I need someone to repair my washing machine')}&${LOC}`);
  assert.equal(r.status, 200);
  assert.match(r.body.results[0].provider.name, /Tarun/);
  const raw = JSON.stringify(r.body);
  assert.ok(!/"lat"\s*:/.test(raw.replace(/"map":\{[^}]*\}/g, '')), 'exact lat leaked');
  assert.ok(r.body.results[0].provider.map.lat);
  const f = await call('GET', `/search?q=electrician&verified=1&minRating=4.5&sort=price_low&${LOC}`);
  assert.ok(f.body.results.length > 0 && f.body.results.every((x) => x.provider.verification === 'verified' && x.provider.rating >= 4.5));
  const far = await call('GET', '/search?q=electrician&lat=28.6&lng=77.2'); // Delhi: outside every service radius
  assert.equal(far.body.total, 0);
  for (const [query, title] of [
    ['water purifier filter replacement', 'RO purifier installation & filter replacement'],
    ['router setup troubleshooting', 'Wi-Fi router setup & troubleshooting'],
    ['online spoken English practice', 'Online spoken English practice session'],
  ]) {
    const demo = await call('GET', `/search?q=${encodeURIComponent(query)}`);
    assert.ok(demo.body.results.some((x) => x.listing.title === title), `demo service "${title}" should be searchable`);
  }
});

test('RBAC: customers cannot reach admin or provider-only routes', async () => {
  const neha = await login('neha@kaam.in');
  assert.equal((await call('GET', '/admin/analytics', neha)).status, 403);
  assert.equal((await call('GET', '/admin/analytics')).status, 401);
  assert.equal((await call('GET', '/provider/earnings', neha)).status, 403);
  assert.equal((await call('POST', '/listings', neha, {})).status, 403);
});

test('full booking lifecycle: request → accept → confirm → job → approve → pay → review', async () => {
  const neha = await login('neha@kaam.in'), rupam = await login('rupam@kaam.in');
  const prof = (await call('GET', '/providers/' + (await call('GET', '/search?q=electrician&' + LOC)).body.results.find((x) => x.provider.name === 'Rupam Das').provider.id)).body;
  const listing = prof.listings.find((l) => l.pricing_model === 'fixed');
  const addr = (await call('GET', '/addresses', neha)).body[0];
  const date = slotDate(); const scheduled_at = `${date}T10:00`;

  assert.equal((await call('POST', '/bookings', neha, { listing_id: listing.id, address_id: addr.id, description: 'x', scheduled_at })).status, 400, 'short description rejected');
  const b = await call('POST', '/bookings', neha, { listing_id: listing.id, address_id: addr.id, description: 'Fit a new ceiling fan in the study', scheduled_at });
  assert.equal(b.status, 201); assert.equal(b.body.status, 'pending');
  const id = b.body.id;
  const conversationId = b.body.conversation_id;
  assert.ok(conversationId);
  assert.equal(b.body.contact_phone, undefined, 'contact number stays private until confirmation');
  const bookingChat = await call('GET', `/conversations/${conversationId}?booking_id=${id}`, neha);
  assert.equal(bookingChat.status, 200);
  assert.ok(bookingChat.body.messages.length > 0 && bookingChat.body.messages.every((m) => m.booking_id === id));
  assert.equal((await call('GET', `/conversations/${conversationId}?booking_id=2147483647`, neha)).status, 404);
  const chatMessage = await call('POST', `/conversations/${conversationId}/messages`, neha, { body: 'Question about this booking', booking_id: id });
  assert.equal(chatMessage.status, 201);
  assert.equal(chatMessage.body.booking_id, id);
  assert.equal((await call('POST', `/conversations/${conversationId}/messages`, neha, { body: 'Wrong booking', booking_id: 2147483647 })).status, 404);

  // review & pay too early
  assert.equal((await call('POST', `/bookings/${id}/review`, neha, { rating: 5 })).status, 409);
  assert.equal((await call('POST', `/bookings/${id}/pay`, neha, { method: 'upi' })).status, 409);
  // customer cannot accept; provider can
  assert.equal((await call('POST', `/bookings/${id}/accept`, neha)).status, 403);
  const acc = await call('POST', `/bookings/${id}/accept`, rupam);
  assert.equal(acc.body.status, 'accepted'); assert.equal(acc.body.quote_amount, 299);
  assert.equal(acc.body.contact_phone, undefined, 'contact number stays private until customer confirmation');
  // provider sees only the area until the customer confirms
  assert.match(acc.body.address.line, /shared once you confirm/);

  const conf = await call('POST', `/bookings/${id}/confirm`, neha);
  assert.equal(conf.body.status, 'confirmed');
  const seen = (await call('GET', '/bookings/' + id, rupam)).body;
  assert.match(seen.address.line, /Christian Basti/);
  assert.equal(seen.contact_phone, (await call('GET', '/me', neha)).body.phone);
  assert.equal((await call('GET', '/bookings/' + id, neha)).body.contact_phone, (await call('GET', '/me', rupam)).body.phone);
  assert.equal((await call('GET', '/bookings/' + id, await login('admin@kaam.in'))).body.contact_phone, undefined, 'admin response does not expose participant phone numbers');

  // slot is now taken for others
  const sl = (await call('GET', `/providers/${prof.id}/availability?date=${date}`)).body.slots.find((s) => s.time === '10:00');
  assert.equal(sl.free, false);

  assert.equal((await call('POST', `/bookings/${id}/complete`, rupam)).status, 409, 'cannot complete before starting');
  assert.equal((await call('POST', `/bookings/${id}/en_route`, rupam)).body.status, 'en_route');
  assert.equal((await call('POST', `/bookings/${id}/start`, rupam)).body.status, 'in_progress');
  assert.equal((await call('POST', `/bookings/${id}/approve`, neha)).status, 400, 'customer cannot approve before provider is done');
  await call('POST', `/bookings/${id}/complete`, rupam);
  assert.equal((await call('POST', `/bookings/${id}/approve`, neha)).body.status, 'completed');

  const pay = await call('POST', `/bookings/${id}/pay`, neha, { method: 'upi' });
  assert.equal(pay.status, 201); assert.equal(pay.body.sandbox, true); assert.equal(pay.body.is_test, 1);
  assert.equal(pay.body.commission_amount, 30); assert.equal(pay.body.provider_amount, 269);
  assert.equal((await call('POST', `/bookings/${id}/pay`, neha, { method: 'card' })).status, 409, 'no double payment');

  assert.equal((await call('POST', `/bookings/${id}/review`, neha, { rating: 5, comment: 'Great' })).status, 201);
  assert.equal((await call('POST', `/bookings/${id}/review`, neha, { rating: 1 })).status, 409, 'one review per booking');
  const rev = (await call('GET', '/provider/reviews', rupam)).body;
  assert.ok(rev.items.some((x) => x.comment === 'Great'));
});

test('quotation + counter-offer, cash flow, cancellation rules', async () => {
  const ananya = await login('ananya@kaam.in'), anil = await login('anil@kaam.in'), neha = await login('neha@kaam.in');
  const anilId = (await call('GET', '/search?q=plumber&' + LOC)).body.results.find((x) => x.provider.name === 'Anil Kalita').provider.id;
  const l = (await call('GET', '/providers/' + anilId)).body.listings.find((x) => x.pricing_model === 'quote');
  const addr = (await call('GET', '/addresses', ananya)).body[0];
  const b = (await call('POST', '/bookings', ananya, { listing_id: l.id, address_id: addr.id, description: 'Need full bathroom fitting replaced', scheduled_at: `${slotDate(6)}T11:00` })).body;
  assert.equal((await call('POST', `/bookings/${b.id}/accept`, anil)).status, 400, 'quote listings cannot be auto-accepted');
  assert.equal((await call('POST', `/bookings/${b.id}/quote`, anil, { amount: 12000, note: 'Labour only' })).body.status, 'quotation_sent');
  assert.equal((await call('POST', `/bookings/${b.id}/counter`, ananya, { amount: 10000 })).status, 200);
  const q2 = await call('POST', `/bookings/${b.id}/quote`, anil, { amount: 11000 });
  assert.equal(q2.body.quote_amount, 11000);
  assert.equal((await call('POST', `/bookings/${b.id}/confirm`, neha)).status, 403, 'strangers cannot act');
  assert.equal((await call('POST', `/bookings/${b.id}/confirm`, ananya)).body.agreed_amount, 11000);
  assert.equal((await call('POST', `/bookings/${b.id}/cancel`, ananya, { reason: 'Changed my mind' })).body.status, 'cancelled');
  assert.equal((await call('POST', `/bookings/${b.id}/cancel`, ananya)).status, 409, 'cannot cancel twice');
});

test('cash payment must be confirmed by provider; admin refund is recorded', async () => {
  const rohit = await login('rohit@kaam.in'), jitu = await login('jitu@kaam.in'), admin = await login('admin@kaam.in');
  const mine = (await call('GET', '/bookings?role=customer', rohit)).body.find((b) => b.payment_status === 'pending_cash');
  assert.ok(mine);
  assert.equal((await call('POST', `/bookings/${mine.id}/cash-received`, rohit)).status, 403);
  assert.equal((await call('POST', `/bookings/${mine.id}/cash-received`, jitu)).body.status, 'paid');
  const online = (await call('GET', '/admin/transactions', admin)).body.find((t) => t.method === 'upi' && t.status === 'paid');
  assert.equal((await call('POST', `/admin/transactions/${online.id}/refund`, admin, { reason: 'Service issue' })).status, 200);
  assert.equal((await call('POST', `/admin/transactions/${online.id}/refund`, admin, { reason: 'Again' })).status, 409);
});

test('provider onboarding, listing freedom, pause/activate, admin verification & suspension', async () => {
  const t = (await call('POST', '/auth/register', null, { name: 'Sanjay Roy', email: 'sanjay@kaam.in', password: 'Kaam@1234' })).body.token;
  const cats = (await call('GET', '/categories')).body;
  const p = await call('POST', '/provider/profile', t, { headline: 'Mason & tile work', city: 'Beltola, Guwahati', lat: 26.127, lng: 91.79, categories: [cats.find((c) => c.name === 'Construction').id], skills: ['Tiles'], experience_years: 4 });
  assert.equal(p.status, 201);
  const l = await call('POST', '/listings', t, { title: 'Floor tiling per sq ft', category_id: cats.find((c) => c.name === 'Construction').id, description: 'Tile laying with fresh cement bed', pricing_model: 'fixed', price: 85 });
  assert.equal(l.status, 201);
  assert.equal((await call('POST', '/listings', t, { title: 'Bad', category_id: 1, description: 'No price set here', pricing_model: 'fixed' })).status, 400);
  assert.equal((await call('PATCH', `/listings/${l.body.id}/status`, t, { status: 'paused' })).body.status, 'paused');
  assert.equal((await call('GET', '/search?q=tiling')).body.total, 0, 'paused listings are hidden');
  await call('PATCH', `/listings/${l.body.id}/status`, t, { status: 'active' });
  assert.equal((await call('GET', '/search?q=tiling')).body.total, 1);
  const me = (await call('GET', '/me', t)).body;
  assert.equal((await call('POST', '/provider/pause', t, { paused: true })).body.paused, true);
  assert.equal((await call('GET', `/providers/${me.id}`)).status, 404, 'paused provider profiles are hidden');
  assert.equal((await call('GET', `/listings/${l.body.id}`)).status, 404, 'paused listings are hidden');
  assert.equal((await call('GET', '/search?q=tiling')).body.total, 0, 'paused providers are excluded from search');
  assert.equal((await call('POST', '/bookings', await login('neha@kaam.in'), {
    listing_id: l.body.id, description: 'Please tile the kitchen floor', scheduled_at: '2030-01-02T10:00',
  })).status, 404, 'paused providers cannot receive new bookings');
  assert.equal((await call('GET', '/provider/profile', t)).body.paused, 1, 'provider data remains available to its owner');
  assert.equal((await call('POST', '/provider/pause', t, { paused: false })).body.paused, false);
  assert.equal((await call('GET', `/providers/${me.id}`)).status, 200, 'provider profile is visible again after resuming');
  assert.equal((await call('GET', '/search?q=tiling')).body.total, 1, 'listings return to search after resuming');

  const admin = await login('admin@kaam.in');
  const pending = (await call('GET', '/admin/providers?verification=pending', admin)).body;
  assert.ok(pending.length >= 1);
  assert.equal((await call('POST', `/admin/providers/${pending[0].id}/verify`, admin, { decision: 'verified' })).status, 200);
  assert.equal((await call('POST', `/admin/users/${me.id}/status`, admin, { status: 'suspended' })).status, 200);
  assert.equal((await call('GET', '/me', t)).status, 403, 'suspended users are locked out');
  assert.equal((await call('POST', '/auth/login', null, { email: 'sanjay@kaam.in', password: 'Kaam@1234' })).status, 403);
});

test('dispute resolution by admin with refund; reports; chat read receipts', async () => {
  const admin = await login('admin@kaam.in'), neha = await login('neha@kaam.in'), rupam = await login('rupam@kaam.in');
  const reports = (await call('GET', '/admin/reports?status=open', admin)).body;
  const dispute = reports.find((r) => r.kind === 'dispute');
  assert.ok(dispute);
  assert.equal((await call('POST', `/admin/reports/${dispute.id}/resolve`, admin, { status: 'resolved', resolution: 'Partial rework agreed', booking_outcome: 'completed' })).status, 200);
  assert.equal((await call('POST', `/admin/reports/${dispute.id}/resolve`, admin, { status: 'resolved', resolution: 'again' })).status, 409);

  const convs = (await call('GET', '/conversations', neha)).body;
  const c = convs.find((x) => x.other_name === 'Rupam Das');
  assert.ok(c.unread >= 1);
  const msg = await call('POST', `/conversations/${c.id}/messages`, neha, { body: 'Great, 11 works.' });
  assert.equal(msg.status, 201);
  assert.equal((await call('POST', `/conversations/${c.id}/messages`, neha, { body: '   ' })).status, 400);
  const asRupam = (await call('GET', `/conversations/${c.id}`, rupam)).body;
  assert.ok(asRupam.messages.filter((m) => m.sender_id === asRupam.other.id).every((m) => m.read_at));
  const own = (await call('GET', `/conversations/${c.id}`, neha)).body.messages.find((m) => m.id === msg.body.id);
  assert.ok(own.read_at, 'sender sees read receipt after recipient opens the chat');
});
