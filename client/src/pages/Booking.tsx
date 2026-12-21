import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, assetUrl, DAYS, fmtDate, fmtDateTime, inr, priceLabel, STATUS, todayStr, ymd } from '../api';
import { AREAS, useAuth, useEvent, useLoc } from '../ctx';
import { Avatar, Badge, Btn, Empty, ErrorState, Field, ImagePicker, Icon, ListSkel, PageHead, Prompt, Sheet, Skel, StatusBadge, useAction, useAsync } from '../ui';

// ---------- create booking ----------
function AddressSheet({ onDone, onClose }: { onDone: (id: number) => void; onClose: () => void }) {
  const { loc } = useLoc(); const { run, busy } = useAction();
  const [f, setF] = useState({ label: 'Home', line: '', area: 0 });
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); const a = AREAS[f.area];
    const list = await run('addr', () => api('/addresses', { body: { label: f.label, line: f.line, city: a.label, lat: a.lat, lng: a.lng, is_default: false } }));
    if (list) onDone(list[list.length - 1].id);
  };
  return (
    <Sheet title="Add address" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Field label="Label"><input className="input" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} required maxLength={30} /></Field>
        <Field label="Address"><textarea className="input" value={f.line} onChange={(e) => setF({ ...f, line: e.target.value })} required minLength={3} placeholder="House / flat no, street, landmark" /></Field>
        <Field label="Area" hint="Used to match you with providers who serve your area."><select className="input" value={f.area} onChange={(e) => setF({ ...f, area: +e.target.value })}>{AREAS.map((a, i) => <option key={a.label} value={i}>{a.label}</option>)}</select></Field>
        <Btn className="block" loading={busy === 'addr'}>Save address</Btn>
        <p className="tiny muted">Current area: {loc.label}. Your exact address is shared with the provider only after you confirm a booking.</p>
      </form>
    </Sheet>
  );
}

export function BookingCreate() {
  const { listingId } = useParams(); const nav = useNavigate(); const { run, busy } = useAction();
  const { data: l, loading, error, retry } = useAsync(() => api(`/listings/${listingId}`), [listingId]);
  const addrs = useAsync(() => api('/addresses'));
  const [desc, setDesc] = useState(''), [photos, setPhotos] = useState<string[]>([]), [date, setDate] = useState(todayStr()), [time, setTime] = useState(''), [addr, setAddr] = useState<number | undefined>(), [emergency, setEmergency] = useState(false), [addAddr, setAddAddr] = useState(false), [tried, setTried] = useState(false);
  const slots = useAsync(() => (l ? api(`/providers/${l.provider_id}/availability?date=${date}`) : Promise.resolve(null)), [l?.provider_id, date]);
  useEffect(() => { setTime(''); }, [date]);
  useEffect(() => { if (addr === undefined && addrs.data?.length) setAddr(addrs.data.find((a: any) => a.is_default)?.id ?? addrs.data[0].id); }, [addrs.data, addr]);
  if (loading) return <div className="page stack"><Skel h={80} /><Skel h={200} /></div>;
  if (error || !l) return <div className="page"><ErrorState error={error || 'Not found'} retry={retry} /></div>;
  const needsAddr = l.location_type !== 'remote', canEmergency = l.emergency || l.provider.emergency;
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
  const errs = { desc: desc.trim().length < 10 ? 'Describe the problem in a few words (min 10 characters)' : '', time: !emergency && !time ? 'Pick a time slot' : '', addr: needsAddr && !addr ? 'Choose a service address' : '' };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setTried(true); if (Object.values(errs).some(Boolean)) return;
    const when = emergency ? `${todayStr()}T${new Date().toTimeString().slice(0, 5)}` : `${date}T${time}`;
    const b = await run('book', () => api('/bookings', { body: { listing_id: l.id, address_id: needsAddr ? addr : undefined, description: desc.trim(), photos, scheduled_at: when, is_emergency: emergency } }), 'Request sent to the provider');
    if (b) nav(`/bookings/${b.id}`, { replace: true });
  };
  return (
    <div className="page"><PageHead title={l.pricing_model === 'quote' ? 'Request a quotation' : 'Book service'} back />
      <form className="stack-l" onSubmit={submit} noValidate>
        <div className="surface pad row"><Avatar name={l.provider.name} src={l.provider.avatar} /><div className="grow"><div className="bold">{l.title}</div><div className="small muted">{l.provider.name}</div></div><div className="price">{priceLabel(l)}</div></div>
        <Field label="Describe the problem" error={tried ? errs.desc : undefined}><textarea className="input" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What needs to be done? Mention brand, size, symptoms…" maxLength={1500} aria-invalid={tried && !!errs.desc} /></Field>
        <div className="stack-s"><span className="small bold">Photos of the problem (optional)</span><ImagePicker value={photos} onChange={setPhotos} max={5} privateUpload /></div>
        {canEmergency && <div className="surface pad row between"><div><div className="bold">🚨 Emergency, come as soon as possible</div><div className="small muted">Skips slot selection. Provider may charge extra and will confirm.</div></div>
          <label className="switch"><input type="checkbox" role="switch" checked={emergency} onChange={(e) => setEmergency(e.target.checked)} aria-label="Emergency" /><i /></label></div>}
        {!emergency && <section className="stack-s"><h2>Date & time</h2>
          <div className="hscroll">{days.map((d) => { const s = ymd(d); return <button type="button" key={s} className={'chip' + (s === date ? ' on' : '')} style={{ flexDirection: 'column', height: 56, borderRadius: 12, minWidth: 56, gap: 0 }} onClick={() => setDate(s)}><span className="tiny">{DAYS[d.getDay()]}</span><b>{d.getDate()}</b></button>; })}</div>
          {slots.loading ? <Skel h={80} /> : !slots.data?.slots.length ? <p className="muted small">The provider isn't working on this day. Try another date.</p> :
            <div className="slots">{slots.data.slots.map((s: any) => <button type="button" key={s.time} className={'slot' + (s.time === time ? ' on' : '')} disabled={!s.free} onClick={() => setTime(s.time)}>{s.time}</button>)}</div>}
          {tried && errs.time && <div className="err small" style={{ color: 'var(--bad)' }} role="alert">{errs.time}</div>}</section>}
        {needsAddr && <section className="stack-s"><div className="row between"><h2>Service address</h2><button type="button" className="link small" onClick={() => setAddAddr(true)}>+ Add new</button></div>
          {addrs.loading ? <Skel h={60} /> : !addrs.data?.length ? <Empty icon="🏠" title="No saved address" text="Add where the provider should come." action={<button type="button" className="btn" onClick={() => setAddAddr(true)}>Add address</button>} /> :
            <div className="list">{addrs.data.map((a: any) => <label key={a.id} className="item"><input type="radio" name="addr" checked={addr === a.id} onChange={() => setAddr(a.id)} /><div className="grow"><div className="bold">{a.label}</div><div className="small muted">{a.line}, {a.city}</div></div></label>)}</div>}
          {tried && errs.addr && <div className="err small" style={{ color: 'var(--bad)' }} role="alert">{errs.addr}</div>}
          <p className="tiny muted">The provider only sees your area until you confirm the booking.</p></section>}
        <div className="banner">💬 {l.pricing_model === 'quote' ? 'The provider will send a quotation. You decide whether to accept.' : 'You will not be charged now. Pay after the job is done.'}</div>
        <Btn className="block" loading={busy === 'book'}>{l.pricing_model === 'quote' ? 'Send request' : 'Send booking request'}</Btn>
      </form>
      {addAddr && <AddressSheet onClose={() => setAddAddr(false)} onDone={(id) => { setAddAddr(false); addrs.reload(); setAddr(id); }} />}
    </div>
  );
}

// ---------- customer bookings ----------
export function BookingsPage() {
  const { data, loading, error, retry, reload } = useAsync(() => api('/bookings?role=customer'));
  useEvent('notification', () => reload());
  const [tab, setTab] = useState<'active' | 'done' | 'closed'>('active');
  const groups = { active: ['pending', 'accepted', 'quotation_sent', 'confirmed', 'en_route', 'in_progress', 'disputed'], done: ['completed'], closed: ['cancelled'] };
  const list = (data || []).filter((b: any) => groups[tab].includes(b.status)).sort((a: any, b: any) => (tab === 'active' ? a.scheduled_at.localeCompare(b.scheduled_at) : b.scheduled_at.localeCompare(a.scheduled_at)));
  const needsAction = (data || []).filter((b: any) => ['accepted', 'quotation_sent'].includes(b.status) || (b.status === 'in_progress' && b.provider_done) || (b.status === 'completed' && !b.payment_status)).length;
  return (
    <div className="page"><PageHead title="My bookings" />
      {needsAction > 0 && <div className="banner warn" style={{ marginBottom: 16 }}>⚡ {needsAction} booking{needsAction > 1 ? 's need' : ' needs'} your attention</div>}
      <div className="tabs" role="tablist" style={{ marginBottom: 16 }}>{([['active', 'Active'], ['done', 'Completed'], ['closed', 'Cancelled']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} role="tab" onClick={() => setTab(k)}>{l}</button>)}</div>
      {loading ? <ListSkel /> : error ? <ErrorState error={error} retry={retry} /> : !list.length ? (
        <Empty icon="📋" title={tab === 'active' ? 'No active bookings' : 'Nothing here yet'} text="Find a professional and book in under a minute." action={<Link to="/home" className="btn">Find a service</Link>} />
      ) : <div className="list">{list.map((b: any) => <BookingRow key={b.id} b={b} who="provider" />)}</div>}
    </div>
  );
}
export const BookingRow = ({ b, who }: { b: any; who: 'provider' | 'customer' }) => {
  const name = who === 'provider' ? b.provider_name : b.customer_name, awaiting = b.status === 'in_progress' && b.provider_done;
  return (
    <Link to={`/bookings/${b.id}`} className="item"><Avatar name={name} src={who === 'provider' ? b.provider_avatar : b.customer_avatar} />
      <div className="grow stack-s" style={{ minWidth: 0 }}><div className="bold">{b.listing_title}</div><div className="small muted">{name} · {fmtDateTime(b.scheduled_at)}</div></div>
      <div className="stack-s" style={{ textAlign: 'right' }}><StatusBadge status={b.status} label={awaiting ? 'Confirm completion' : undefined} />{(b.agreed_amount || b.quote_amount) && <div className="small bold">{inr(b.agreed_amount ?? b.quote_amount)}</div>}</div></Link>
  );
};

// ---------- booking detail / tracking ----------
const FLOW = [['pending', 'Requested'], ['accepted', 'Accepted'], ['confirmed', 'Confirmed'], ['en_route', 'On the way'], ['in_progress', 'Working'], ['completed', 'Done']];
const rank = (s: string) => ({ pending: 0, accepted: 1, quotation_sent: 1, confirmed: 2, en_route: 3, in_progress: 4, completed: 5 } as Record<string, number>)[s] ?? 0;

function PaySheet({ b, onClose, onDone }: { b: any; onClose: () => void; onDone: () => void }) {
  const [m, setM] = useState('upi'); const { run, busy } = useAction();
  const opts: [string, string, string][] = [['upi', 'UPI', 'GPay, PhonePe, Paytm'], ['card', 'Card', 'Credit or debit card'], ['netbanking', 'Net banking', 'All major banks'], ['cash', 'Cash', 'Pay the provider directly']];
  return (
    <Sheet title={`Pay ${inr(b.agreed_amount)}`} onClose={onClose}>
      <div className="stack">
        <div className="list">{opts.map(([k, l, d]) => <label key={k} className="item"><input type="radio" name="m" checked={m === k} onChange={() => setM(k)} /><div className="grow"><div className="bold">{l}</div><div className="small muted">{d}</div></div></label>)}</div>
        {m !== 'cash' ? <div className="banner warn">🧪 Test mode: this records a sandbox payment. <b>No real money moves.</b> Live gateway is not connected yet.</div> : <div className="banner">Hand the cash to the provider, then they confirm they received it.</div>}
        <Btn className="block" loading={busy === 'pay'} onClick={async () => { const r = await run('pay', () => api(`/bookings/${b.id}/pay`, { body: { method: m } }), m === 'cash' ? 'Cash payment noted' : 'Sandbox payment recorded'); if (r) onDone(); }}>{m === 'cash' ? 'Pay by cash' : `Pay ${inr(b.agreed_amount)} (test)`}</Btn>
      </div>
    </Sheet>
  );
}

export function BookingDetail() {
  const { id } = useParams(); const { user } = useAuth(); const nav = useNavigate();
  const { data: b, loading, error, retry, reload } = useAsync(() => api(`/bookings/${id}`), [id]);
  useEvent('notification', () => reload());
  const { run, busy } = useAction();
  const [sheet, setSheet] = useState<string | null>(null), [rating, setRating] = useState(0), [comment, setComment] = useState('');
  if (loading) return <div className="page stack"><Skel h={90} /><Skel h={160} /></div>;
  if (error || !b) return <div className="page"><ErrorState error={error || 'Not found'} retry={retry} /></div>;
  const isProv = user?.id === b.provider_id, isCust = user?.id === b.customer_id, other = isProv ? b.customer_name : b.provider_name;
  const act = (a: string, body?: object, ok?: string) => run(a, () => api(`/bookings/${b.id}/${a}`, { body: body ?? {} }), ok).then((r) => { if (r) { setSheet(null); reload(); } return r; });
  const t = b.transaction, s = b.status, canPay = isCust && s === 'completed' && (!t || ['refunded', 'failed'].includes(t.status)) && !(t && t.status !== 'refunded' && t.status !== 'failed');
  const amount = b.agreed_amount ?? b.quote_amount;
  return (
    <div className="page stack-l">
      <PageHead title={`Booking #${b.id}`} back={isProv ? '/provider' : '/bookings'} action={<StatusBadge status={s} label={s === 'in_progress' && b.provider_done ? 'Awaiting confirmation' : undefined} />} />
      {s !== 'cancelled' && s !== 'disputed' && <div className="steps" aria-label="Progress">{FLOW.map(([k, l], i) => <div key={k} className={'step ' + (rank(s) > i || s === 'completed' ? 'done' : rank(s) === i ? 'now' : '')}><i>{rank(s) > i || s === 'completed' ? '✓' : ''}</i>{l}</div>)}</div>}
      {s === 'cancelled' && <div className="banner">Cancelled{b.cancel_reason ? `: ${b.cancel_reason}` : ''}</div>}
      {s === 'disputed' && <div className="banner bad">A dispute is open. Our team will review it and update both of you.</div>}
      {/* next step for this user */}
      {isCust && ['accepted', 'quotation_sent'].includes(s) && <div className="surface pad stack"><div className="row between"><div><div className="bold">{s === 'accepted' ? 'Provider accepted' : 'Quotation received'}</div><div className="small muted">{b.quote_note}</div></div><div className="price" style={{ fontSize: 22 }}>{inr(b.quote_amount)}</div></div>
        <div className="row"><button className="btn secondary grow" onClick={() => setSheet('counter')}>Negotiate</button><Btn className="grow" loading={busy === 'confirm'} onClick={() => act('confirm', undefined, 'Booking confirmed')}>Confirm {inr(b.quote_amount)}</Btn></div></div>}
      {isCust && s === 'in_progress' && b.provider_done && <div className="surface pad stack"><div className="bold">Provider says the job is done</div><p className="small muted">Check the work. Confirming completes the booking and opens payment.</p>
        <div className="row"><button className="btn secondary grow" onClick={() => setSheet('dispute')}>Something's wrong</button><Btn className="grow" loading={busy === 'approve'} onClick={() => act('approve', undefined, 'Marked as completed')}>Confirm completion</Btn></div></div>}
      {canPay && <div className="surface pad stack"><div className="bold">Payment due: {inr(b.agreed_amount)}</div><Btn className="block" onClick={() => setSheet('pay')}>Pay now</Btn></div>}
      {isProv && s === 'pending' && <div className="surface pad stack"><div className="bold">New request</div>
        <div className="row wrap">{b.pricing_model !== 'quote' && <Btn className="grow" loading={busy === 'accept'} onClick={() => act('accept', undefined, `Accepted at ${priceLabel({ pricing_model: 'fixed', price: b.listing_price })}`)}>Accept {b.pricing_model === 'hourly' ? 'at hourly rate' : `at ${inr(b.listing_price)}`}</Btn>}
          <button className={'btn grow ' + (b.pricing_model === 'quote' ? '' : 'secondary')} onClick={() => setSheet('quote')}>Send quotation</button><button className="btn danger grow" onClick={() => setSheet('reject')}>Decline</button></div></div>}
      {isProv && ['accepted', 'quotation_sent'].includes(s) && <div className="banner">Waiting for the customer to confirm {inr(b.quote_amount)}. <button className="link" onClick={() => setSheet('quote')}>Revise quotation</button></div>}
      {isProv && ['confirmed', 'en_route'].includes(s) && <div className="surface pad stack"><div className="row wrap">
        {s === 'confirmed' && <Btn className="secondary grow" loading={busy === 'en_route'} onClick={() => act('en_route', undefined, 'Customer notified')}>I'm on my way</Btn>}
        <Btn className="grow" loading={busy === 'start'} onClick={() => act('start', undefined, 'Job started')}>Start job</Btn></div></div>}
      {isProv && s === 'in_progress' && (b.provider_done ? <div className="banner">Waiting for the customer to confirm completion.</div> : <Btn className="block" loading={busy === 'complete'} onClick={() => act('complete', undefined, 'Customer asked to confirm')}>Mark job as done</Btn>)}
      {isProv && t?.status === 'pending_cash' && <div className="surface pad stack"><div className="bold">Customer chose cash: {inr(t.amount)}</div><Btn className="block" loading={busy === 'cash'} onClick={() => run('cash', () => api(`/bookings/${b.id}/cash-received`, { body: {} }), 'Cash payment settled').then(reload)}>I received the cash</Btn></div>}
      {isCust && s === 'completed' && t && !b.review && (t.status === 'paid' || t.status === 'pending_cash') && (
        <form className="surface pad stack" onSubmit={(e) => { e.preventDefault(); if (rating) run('rev', () => api(`/bookings/${b.id}/review`, { body: { rating, comment } }), 'Thanks for your review!').then(reload); }}>
          <div className="bold">How was {b.provider_name}?</div><div className="rate-input" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} className={n <= rating ? 'on' : ''} onClick={() => setRating(n)} role="radio" aria-checked={n === rating} aria-label={`${n} star${n > 1 ? 's' : ''}`}><Icon n="star" fill /></button>)}</div>
          <textarea className="input" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Share details of your experience (optional)" maxLength={1000} /><Btn className="block" loading={busy === 'rev'} disabled={!rating}>Submit review</Btn></form>)}
      {b.review && <section className="surface pad stack-s"><div className="small muted">Review</div><div className="stars">{'★'.repeat(b.review.rating)}{'☆'.repeat(5 - b.review.rating)}</div>{b.review.comment && <p>{b.review.comment}</p>}{b.review.reply && <p className="small muted">Reply: {b.review.reply}</p>}</section>}

      <section className="surface pad stack">
        <div className="row"><Avatar name={other} src={isProv ? b.customer_avatar : b.provider_avatar} /><div className="grow"><div className="bold">{other}</div><div className="small muted">{b.category_icon} {b.listing_title}</div></div></div>
        <div className="booking-contact-actions">
          {b.conversation_id && <Link to={`/chat/${b.conversation_id}?booking_id=${b.id}`} className="btn" aria-label="Message about this booking"><Icon n="chat" /> Chat</Link>}
          {b.contact_phone && <a href={`tel:${b.contact_phone}`} className="btn secondary"><Icon n="phone" /> Call</a>}
        </div>
        <div className="divider" />
        <dl className="kv"><dt>When</dt><dd>{fmtDateTime(b.scheduled_at)}{b.is_emergency ? ' · Emergency' : ''}</dd>
          {b.address && <><dt>Where</dt><dd>{b.address.line}{b.address.line.includes('shared') ? '' : ', '}{!b.address.line.includes('shared') && b.address.city}</dd></>}
          <dt>Price</dt><dd className="bold">{amount ? inr(amount) : b.pricing_model === 'quote' ? 'Awaiting quotation' : priceLabel({ pricing_model: b.pricing_model, price: b.listing_price })}</dd>
          {t && <><dt>Payment</dt><dd>{t.status === 'paid' ? 'Paid' : t.status === 'pending_cash' ? 'Cash pending' : t.status} · {t.method.toUpperCase()}{t.is_test ? ' (test)' : ''}</dd></>}</dl>
        {isProv && t && <dl className="kv"><dt>Platform fee ({t.commission_rate}%)</dt><dd>−{inr(t.commission_amount)}</dd><dt>You earn</dt><dd className="bold">{inr(t.provider_amount)}</dd></dl>}
        {isProv && !t && amount && <p className="tiny muted">Platform fee {b.commission_rate}% applies when payment is recorded.</p>}
        {b.description && <><div className="divider" /><div><div className="small muted">Problem described</div><p style={{ whiteSpace: 'pre-wrap' }}>{b.description}</p></div></>}
        {b.photos.length > 0 && <div className="thumbs">{b.photos.map((u: string) => <a key={u} href={assetUrl(u)} target="_blank" rel="noreferrer"><img className="thumb" src={assetUrl(u)} alt="Attached" /></a>)}</div>}
      </section>
      <section className="stack-s"><h2>Activity</h2><ul className="timeline">{b.events.map((e: any, i: number) => <li key={i}><b>{STATUS[e.status]?.label ?? e.status}</b>{e.note ? ` · ${e.note}` : ''}<div className="tiny muted">{e.actor ? e.actor + ' · ' : ''}{fmtDateTime(e.created_at.replace(' ', 'T'))}</div></li>)}</ul></section>
      <div className="row wrap">
        {isCust && ['pending', 'accepted', 'quotation_sent', 'confirmed'].includes(s) && <button className="btn danger" onClick={() => setSheet('cancel')}>Cancel booking</button>}
        {isProv && ['accepted', 'quotation_sent', 'confirmed'].includes(s) && <button className="btn danger" onClick={() => setSheet('pcancel')}>Cancel booking</button>}
        {isCust && ['confirmed', 'en_route', 'in_progress', 'completed'].includes(s) && <button className="btn secondary" onClick={() => setSheet('dispute')}>Raise a dispute</button>}
        {isCust && <button className="btn secondary" onClick={() => setSheet('complaint')}>Complain</button>}
      </div>

      {sheet === 'pay' && <PaySheet b={b} onClose={() => setSheet(null)} onDone={() => { setSheet(null); reload(); }} />}
      {sheet === 'cancel' && <Prompt title="Cancel this booking?" label="Reason (optional)" required={false} cta="Cancel booking" danger onClose={() => setSheet(null)} onSubmit={(v) => act('cancel', { reason: v || undefined }, 'Booking cancelled')} />}
      {sheet === 'pcancel' && <Prompt title="Cancel this booking?" label="Reason for the customer" cta="Cancel booking" danger onClose={() => setSheet(null)} onSubmit={(v) => act('provider_cancel', { reason: v }, 'Booking cancelled')} />}
      {sheet === 'reject' && <Prompt title="Decline request" label="Reason (optional)" required={false} cta="Decline" danger onClose={() => setSheet(null)} onSubmit={(v) => act('reject', { reason: v || undefined }, 'Request declined')} />}
      {sheet === 'dispute' && <Prompt title="Raise a dispute" label="What went wrong?" placeholder="Explain the issue (min 10 characters)" cta="Submit dispute" danger onClose={() => setSheet(null)} onSubmit={(v) => act('dispute', { reason: v }, 'Dispute raised')} />}
      {sheet === 'complaint' && <Prompt title="Make a complaint" label="Tell us what happened" placeholder="Min 10 characters" cta="Send complaint" onClose={() => setSheet(null)} onSubmit={async (v) => { const r = await run('c', () => api('/reports', { body: { target_type: 'booking', target_id: b.id, kind: 'complaint', reason: v } }), 'Complaint sent to support'); if (r) setSheet(null); }} />}
      {sheet === 'quote' && <AmountSheet title="Send quotation" cta="Send quotation" initial={b.quote_amount} noteInitial={b.quote_note} onClose={() => setSheet(null)} onSubmit={(amount, note) => act('quote', { amount, note: note || undefined }, 'Quotation sent')} />}
      {sheet === 'counter' && <AmountSheet title="Make a counter-offer" cta="Send offer" initial={b.quote_amount ? Math.round(b.quote_amount * 0.9) : undefined} onClose={() => setSheet(null)} onSubmit={(amount, note) => act('counter', { amount, note: note || undefined }, 'Counter-offer sent in chat')} />}
    </div>
  );
}

function AmountSheet({ title, cta, initial, noteInitial, onSubmit, onClose }: { title: string; cta: string; initial?: number; noteInitial?: string; onSubmit: (a: number, n: string) => Promise<unknown>; onClose: () => void }) {
  const [a, setA] = useState(initial ? String(initial) : ''), [n, setN] = useState(noteInitial || ''), [busy, setBusy] = useState(false);
  return (
    <Sheet title={title} onClose={onClose}>
      <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await onSubmit(Math.round(+a), n); } finally { setBusy(false); } }}>
        <Field label="Amount (₹)"><input className="input" type="number" min="1" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} required autoFocus /></Field>
        <Field label="Note (optional)"><textarea className="input" value={n} onChange={(e) => setN(e.target.value)} maxLength={500} placeholder="What's included?" /></Field>
        <div className="row"><button type="button" className="btn secondary grow" onClick={onClose}>Back</button><Btn className="grow" loading={busy} disabled={!+a}>{cta}</Btn></div>
      </form>
    </Sheet>
  );
}
