import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ago, api, priceLabel, qs } from '../api';
import { useAuth, useTheme, useToast } from '../ctx';
import { Avatar, Badge, Btn, Empty, ErrorState, Field, Icon, ImagePicker, ListSkel, PageHead, Prompt, Seg, Sheet, useAction, useAsync } from '../ui';

export function NotificationsPage() {
  const { data, loading, error, retry, reload } = useAsync(() => api('/notifications')); const { refreshCounts } = useAuth(); const nav = useNavigate();
  const markAll = async () => { await api('/notifications/read', { method: 'POST', body: {} }); reload(); refreshCounts(); };
  return (
    <div className="page"><PageHead title="Notifications" back action={data?.unread ? <button className="btn ghost sm" onClick={markAll}>Mark all read</button> : undefined} />
      {loading ? <ListSkel /> : error ? <ErrorState error={error} retry={retry} /> : <div className="stack">
        {data.announcements.slice(0, 2).map((a: any) => <div key={a.id} className="banner"><div><b>📣 {a.title}</b><div>{a.body}</div></div></div>)}
        {!data.items.length ? <Empty icon="🔔" title="You're all caught up" text="Booking updates and messages will show up here." /> :
          <div className="list">{data.items.map((n: any) => (
            <button key={n.id} className="item" onClick={async () => { if (!n.read) { await api('/notifications/read', { method: 'POST', body: {} }); refreshCounts(); } if (n.link) nav(n.link); else reload(); }} style={{ opacity: n.read ? .65 : 1 }}>
              {!n.read && <span style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--accent)', flex: 'none' }} aria-label="Unread" />}
              <div className="grow"><div className="bold">{n.title}</div><div className="small muted">{n.body}</div></div><span className="tiny muted">{ago(n.created_at)}</span></button>))}</div>}
      </div>}
    </div>
  );
}

export function SettingsPage() {
  const { user, logout, refresh, setMode } = useAuth(); const { theme, setTheme } = useTheme(); const toast = useToast(); const nav = useNavigate(); const { run, busy } = useAction();
  const addrs = useAsync(() => api('/addresses'));
  const [edit, setEdit] = useState(false), [pw, setPw] = useState(false);
  if (!user) return null;
  return (
    <div className="page stack-l">
      <div className="row"><Avatar name={user.name} src={user.avatar} size="lg" /><div className="grow"><h1>{user.name}</h1><div className="muted small">{user.email}{user.phone ? ` · ${user.phone}` : ''}</div></div><button className="btn secondary sm" onClick={() => setEdit(true)}><Icon n="edit" /> Edit</button></div>
      <section className="stack-s"><h2>Dashboard</h2><div className="list">
        <Link to="/bookings" className="item"><Icon n="list" /><span className="grow">My bookings</span><Icon n="back" /></Link>
        <Link to="/saved" className="item"><Icon n="heart" /><span className="grow">Saved providers</span><Icon n="back" /></Link>
        {user.is_provider ? <Link to="/provider" onClick={() => setMode('provider')} className="item"><Icon n="briefcase" /><span className="grow">Provider dashboard</span><Icon n="back" /></Link>
          : <Link to="/provider/onboard" className="item"><Icon n="briefcase" /><span className="grow">Become a provider<div className="small muted">Earn by offering your skills</div></span><Icon n="back" /></Link>}
        {user.role === 'admin' && <Link to="/admin" className="item"><Icon n="shield" /><span className="grow">Admin dashboard</span><Icon n="back" /></Link>}
      </div></section>
      <section className="stack-s"><h2>Saved addresses</h2>
        {addrs.loading ? <ListSkel n={1} /> : !addrs.data?.length ? <p className="small muted">No addresses yet. You can add one while booking.</p> :
          <div className="list">{addrs.data.map((a: any) => <div key={a.id} className="item static"><Icon n="pin" /><div className="grow"><div className="bold">{a.label} {a.is_default ? <Badge>Default</Badge> : null}</div><div className="small muted">{a.line}, {a.city}</div></div>
            <button className="icon-btn" aria-label={`Delete ${a.label}`} onClick={() => run('d' + a.id, () => api(`/addresses/${a.id}`, { method: 'DELETE' }), 'Address removed').then(() => addrs.reload())}><Icon n="trash" /></button></div>)}</div>}</section>
      <section className="stack-s"><h2>Appearance</h2><Seg value={theme} onChange={setTheme} options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} /></section>
      <section className="stack-s"><h2>Support</h2><div className="list"><Link to="/help" className="item"><Icon n="help" /><span className="grow">Help & support</span><Icon n="back" /></Link>
        <button className="item" onClick={() => setPw(true)}><Icon n="shield" /><span className="grow">Change password</span><Icon n="back" /></button></div></section>
      <button className="btn danger block" onClick={() => { logout(); nav('/login'); }}><Icon n="logout" /> Log out</button>
      {edit && <EditProfile onClose={() => setEdit(false)} onSaved={async () => { await refresh(); setEdit(false); toast('Profile updated'); }} />}
      {pw && <PasswordSheet onClose={() => setPw(false)} />}
    </div>
  );
}
function EditProfile({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth(); const { run, busy } = useAction();
  const [f, setF] = useState({ name: user!.name, phone: user!.phone || '' }), [av, setAv] = useState<string[]>(user!.avatar ? [user!.avatar] : []);
  return (
    <Sheet title="Edit profile" onClose={onClose}>
      <form className="stack" onSubmit={async (e) => { e.preventDefault(); const r = await run('s', () => api('/me', { method: 'PATCH', body: { name: f.name, ...(f.phone && { phone: f.phone }), avatar: av[0] ?? null } })); if (r) onSaved(); }}>
        <div className="stack-s"><span className="small bold">Profile photo</span><ImagePicker value={av} onChange={(v) => setAv(v.slice(-1))} max={1} label="Upload" /></div>
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></Field>
        <Field label="Phone"><input className="input" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Btn className="block" loading={busy === 's'}>Save changes</Btn>
      </form>
    </Sheet>
  );
}
function PasswordSheet({ onClose }: { onClose: () => void }) {
  const { run, busy } = useAction(); const [f, setF] = useState({ current: '', next: '' });
  return (
    <Sheet title="Change password" onClose={onClose}>
      <form className="stack" onSubmit={async (e) => { e.preventDefault(); const r = await run('p', () => api('/me/password', { body: f }), 'Password changed'); if (r) onClose(); }}>
        <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} required /></Field>
        <Field label="New password" hint="At least 8 characters"><input className="input" type="password" autoComplete="new-password" minLength={8} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} required /></Field>
        <Btn className="block" loading={busy === 'p'}>Update password</Btn>
      </form>
    </Sheet>
  );
}

const FAQ: [string, string][] = [
  ['How do I book a service?', 'Search for what you need, open a provider, pick a service and a time slot, and send the request. You are not charged until the job is done.'],
  ['How does pricing work?', 'Providers set their own prices: fixed, hourly, or a custom quotation. You can negotiate in chat or with a counter-offer before confirming.'],
  ['When do I pay?', 'After you confirm the job is complete. You can pay by UPI, card, net banking, or cash. Online payments are in test mode for now, so no real money moves.'],
  ['Can I cancel a booking?', 'Yes, until the provider is on the way. After that, use "Raise a dispute" if something is wrong.'],
  ['Is my address private?', 'Providers only see your area until you confirm a booking. Providers\' exact addresses are never shown to customers.'],
  ['How do I become a provider?', 'Open Account → Become a provider. Your same account works as customer and provider, and you can switch from the top bar.'],
  ['What does the Verified badge mean?', 'Our team checked the provider\'s ID document. It\'s one signal, so also read reviews from completed jobs.'],
];
export function HelpPage() {
  const { user } = useAuth(); const { run } = useAction(); const [open, setOpen] = useState<number | null>(0), [contact, setContact] = useState(false);
  const mine = useAsync(() => (user ? api('/reports/mine') : Promise.resolve([])), [user?.id]);
  return (
    <div className="page stack-l"><PageHead title="Help & support" back />
      <section className="list">{FAQ.map(([q, a], i) => (
        <div key={q}><button className="item" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}><span className="grow bold">{q}</span><span className="muted">{open === i ? '−' : '+'}</span></button>
          {open === i && <p className="small" style={{ padding: '0 16px 16px' }}>{a}</p>}</div>))}</section>
      <section className="surface pad stack-s"><h2>Still need help?</h2><p className="small muted">Tell us what's going on and our team will look into it.</p>
        {user ? <button className="btn" onClick={() => setContact(true)}>Contact support</button> : <Link to="/login" className="btn">Log in to contact support</Link>}</section>
      {!!mine.data?.length && <section className="stack-s"><h2>Your reports</h2><div className="list">{mine.data.map((r: any) => (
        <div key={r.id} className="item static" style={{ display: 'block' }}><div className="row between"><span className="bold" style={{ textTransform: 'capitalize' }}>{r.kind} · {r.target_type} #{r.target_id}</span><Badge cls={r.status === 'open' ? 'warn' : 'ok'}>{r.status}</Badge></div>
          <p className="small muted">{r.reason}</p>{r.resolution && <p className="small">Resolution: {r.resolution}</p>}</div>))}</div></section>}
      {contact && <Prompt title="Contact support" label="How can we help?" placeholder="Min 10 characters" cta="Send" onClose={() => setContact(false)}
        onSubmit={async (v) => { const r = await run('s', () => api('/support', { body: { message: v } }), 'Sent. We will get back to you.'); if (r) { setContact(false); mine.reload(); } }} />}
    </div>
  );
}

const DEMO_SERVICES = [
  { query: 'water purifier filter replacement', title: 'RO purifier installation & filter replacement' },
  { query: 'router setup troubleshooting', title: 'Wi-Fi router setup & troubleshooting' },
  { query: 'online spoken English practice', title: 'Online spoken English practice session' },
];

export function DemoGuide() {
  const { user, setMode } = useAuth();
  const { data, loading, error, retry } = useAsync(() => Promise.all(DEMO_SERVICES.map(async ({ query, title }) => {
    const results = await api(`/search${qs({ q: query, limit: 10 })}`);
    return results.results.find((item: any) => item.listing.title === title) ?? null;
  })), []);
  const services = (data || []).filter(Boolean);
  const providerPath = user?.is_provider ? '/provider/listings/new' : '/provider/onboard';

  return (
    <main className="page wide stack-l">
      <PageHead title="Try the KAAM demo" back="/home" />
      <p className="muted">Explore sample listings from the development data, then follow the real booking and provider workflows.</p>

      <section className="stack-s">
        <div><h2>Sample services</h2><p className="small muted">These listings are labeled as demo data. Open one to see its real service details.</p></div>
        {loading ? <ListSkel n={3} /> : error ? <ErrorState error={error} retry={retry} /> : services.length ? (
          <div className="demo-services">{services.map((item: any) => (
            <Link key={item.listing.id} to={`/service/${item.listing.id}`} className="surface pad demo-service">
              <div className="row between"><Badge cls="info">Demo listing</Badge><span className="price">{priceLabel(item.listing)}</span></div>
              <div><h3>{item.listing.title}</h3><p className="small muted">{item.provider.name} · {item.provider.city}</p></div>
              <span className="small bold">View service <Icon n="next" /></span>
            </Link>))}</div>
        ) : <Empty icon="🧪" title="Demo services aren't loaded" text="This server doesn't have development sample data yet. You can still browse any live services." action={<Link to="/search" className="btn secondary">Browse services</Link>} />}
      </section>

      <div className="demo-flows">
        <section className="surface pad stack-s">
          <p className="eyebrow">Customer flow</p><h2>Book and complete a service</h2>
          <ol className="demo-steps">
            <li><b>Choose a service</b><span>Review the provider, what's included, price and availability.</span></li>
            <li><b>Send a request</b><span>Sign in, describe the work, add an address for home visits, and pick a time.</span></li>
            <li><b>Agree in the booking</b><span>Message the provider there. They can accept a fixed price or send a quote; confirm when you're ready.</span></li>
            <li><b>Finish and pay</b><span>The provider updates the job status. Confirm completion, then pay by cash or sandbox checkout and leave a review.</span></li>
          </ol>
          <Link to={user ? '/search' : '/register'} className="btn secondary">{user ? 'Browse services' : 'Create a customer account'}</Link>
        </section>

        <section className="surface pad stack-s">
          <p className="eyebrow">Provider flow</p><h2>Offer work on KAAM</h2>
          <ol className="demo-steps">
            <li><b>Create your provider profile</b><span>Use your customer account, choose your service areas and skills.</span></li>
            <li><b>Publish a listing</b><span>Write a clear description, choose fixed, hourly or quotation pricing, and set availability.</span></li>
            <li><b>Manage requests</b><span>Review booking details, message the customer, then accept or send a quotation.</span></li>
            <li><b>Complete the job</b><span>Update travel and work status. The customer confirms completion before payment is recorded.</span></li>
          </ol>
          <Link to={providerPath} onClick={() => user?.is_provider && setMode('provider')} className="btn">{
            user?.is_provider ? 'Create a service listing' : 'Create a provider profile'
          }</Link>
        </section>
      </div>

      <p className="banner warn">For a full two-sided demo, use separate customer and provider accounts; self-booking is blocked. Online payments are sandbox-only and do not move real money.</p>
    </main>
  );
}
