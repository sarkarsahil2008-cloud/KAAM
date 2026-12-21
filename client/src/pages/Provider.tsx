import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, assetUrl, DAYS, fmtDate, inr, priceLabel, todayStr, upload, ymd, fmtDateTime } from '../api';
import { AREAS, useAuth, useLoc, useToast } from '../ctx';
import { Avatar, Badge, Btn, Empty, ErrorState, Field, Icon, ImagePicker, ListSkel, PageHead, Prompt, Seg, Sheet, Skel, Stars, Switch, useAction, useAsync, Verified } from '../ui';
import { BookingRow } from './Booking';

// ---------- profile form (onboarding + edit) ----------
function ProfileForm({ initial, create }: { initial?: any; create?: boolean }) {
  const { refresh, setMode } = useAuth(); const { loc } = useLoc(); const nav = useNavigate(); const { run, busy } = useAction();
  const cats = useAsync(() => api('/categories'));
  const [catSearch, setCatSearch] = useState('');
  const [f, setF] = useState(() => initial ? { ...initial, skills: initial.skills.join(', '), categories: initial.categories.map((c: any) => c.id), area: AREAS.findIndex((a) => initial.city.startsWith(a.label)) } : { headline: '', bio: '', skills: '', experience_years: 0, city: '', lat: loc.lat, lng: loc.lng, radius_km: 10, home_visit: true, remote: false, emergency: false, available_now: true, categories: [] as number[], area: Math.max(0, AREAS.findIndex((a) => a.label === loc.label)) });
  const [tried, setTried] = useState(false);
  const u = (k: string, v: unknown) => setF((x: any) => ({ ...x, [k]: v }));
  const errs = { headline: f.headline.trim().length < 3 ? 'Add a short headline, e.g. "Electrician · 9 yrs"' : '', categories: f.categories.length ? '' : 'Pick at least one category', mode: f.home_visit || f.remote ? '' : 'Choose home visits, remote, or both' };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setTried(true); if (Object.values(errs).some(Boolean)) return;
    const a = AREAS[f.area >= 0 ? f.area : 0], keep = initial && f.area < 0;
    const body = { headline: f.headline.trim(), bio: f.bio.trim(), skills: f.skills.split(',').map((s: string) => s.trim()).filter(Boolean), experience_years: +f.experience_years || 0, city: keep ? f.city : a.label, lat: keep ? f.lat : a.lat, lng: keep ? f.lng : a.lng, radius_km: +f.radius_km || 10, home_visit: f.home_visit, remote: f.remote, emergency: f.emergency, available_now: f.available_now, categories: f.categories };
    const r = await run('save', () => api('/provider/profile', { method: create ? 'POST' : 'PUT', body }), create ? 'You are now a provider!' : 'Profile saved');
    if (r) { await refresh(); if (create) { setMode('provider'); nav('/provider/listings/new'); } }
  };
  return (
    <form className="stack-l" onSubmit={submit} noValidate>
      <Field label="Headline" error={tried ? errs.headline : undefined}><input className="input" value={f.headline} onChange={(e) => u('headline', e.target.value)} maxLength={80} placeholder="e.g. Licensed electrician · 9 yrs" /></Field>
      <Field label="About you"><textarea className="input" value={f.bio} onChange={(e) => u('bio', e.target.value)} maxLength={1000} placeholder="What you do, what makes you reliable, tools you bring…" /></Field>
      <div className="grid c2"><Field label="Skills" hint="Comma separated"><input className="input" value={f.skills} onChange={(e) => u('skills', e.target.value)} placeholder="Wiring, MCB repair" /></Field>
        <Field label="Years of experience"><input className="input" type="number" min="0" max="60" inputMode="numeric" value={f.experience_years} onChange={(e) => u('experience_years', e.target.value)} /></Field></div>
      <section className="stack-s"><div className="row between"><h2>What services do you offer?</h2><span className="tiny muted">{f.categories.length}/8</span></div>
        <input className="input" value={catSearch} onChange={(e) => setCatSearch(e.target.value)} placeholder="Search any skill or service" aria-label="Search service categories" />
        <div className="row wrap">{cats.data?.filter((c: any) => c.name.toLowerCase().includes(catSearch.trim().toLowerCase())).map((c: any) => {
          const selected = f.categories.includes(c.id);
          return <button type="button" key={c.id} className={'chip' + (selected ? ' on' : '')} disabled={!selected && f.categories.length >= 8} onClick={() => u('categories', selected ? f.categories.filter((x: number) => x !== c.id) : [...f.categories, c.id])}>{c.icon} {c.name}</button>;
        })}</div>
        <p className="tiny muted">Pick up to 8. You can list different services and set a separate price for each one.</p>
        {tried && errs.categories && <div className="err small" style={{ color: 'var(--bad)' }} role="alert">{errs.categories}</div>}</section>
      <section className="stack-s"><h2>Where you work</h2>
        <div className="grid c2"><Field label="Your area" hint="Customers see only an approximate point."><select className="input" value={f.area} onChange={(e) => u('area', +e.target.value)}>{f.area < 0 && <option value={-1}>{f.city}</option>}{AREAS.map((a, i) => <option key={a.label} value={i}>{a.label}</option>)}</select></Field>
          <Field label={`Travel radius: ${f.radius_km} km`}><input type="range" min="1" max="50" value={f.radius_km} onChange={(e) => u('radius_km', +e.target.value)} style={{ width: '100%', accentColor: 'var(--accent)' }} /></Field></div>
        {([['home_visit', 'I visit customers at home'], ['remote', 'I offer remote services'], ['emergency', 'I take emergency calls']] as const).map(([k, l]) => <div key={k} className="row between"><span>{l}</span><Switch checked={f[k]} onChange={(v) => u(k, v)} label={l} /></div>)}
        {tried && errs.mode && <div className="err small" style={{ color: 'var(--bad)' }} role="alert">{errs.mode}</div>}</section>
      <Btn className="block" loading={busy === 'save'}>{create ? 'Create provider profile' : 'Save profile'}</Btn>
    </form>
  );
}

export function ProviderOnboard() {
  const { user } = useAuth();
  if (user?.is_provider) return <div className="page"><Empty icon="✅" title="You're already a provider" action={<Link to="/provider" className="btn">Open dashboard</Link>} /></div>;
  return <div className="page"><PageHead title="Become a provider" back /><p className="muted" style={{ marginBottom: 20 }}>Same account, no new login. You set your own prices and hours, and keep control of every booking.</p><ProfileForm create /></div>;
}

// ---------- dashboard ----------
export function ProviderDashboard() {
  const { data: d, loading, error, retry, reload } = useAsync(() => api('/provider/dashboard'));
  const bk = useAsync(() => api('/bookings?role=provider'));
  const prof = useAsync(() => api('/provider/profile'));
  const { run } = useAction(); const { setMode } = useAuth(); const nav = useNavigate();
  const [tab, setTab] = useState<'requests' | 'active' | 'done'>('requests'), [confirmPause, setConfirmPause] = useState(false);
  if (loading) return <div className="page stack"><Skel h={90} /><Skel h={160} /></div>;
  if (error || !d) return <div className="page"><ErrorState error={error || ''} retry={retry} /></div>;
  const groups = { requests: ['pending', 'accepted', 'quotation_sent'], active: ['confirmed', 'en_route', 'in_progress', 'disputed'], done: ['completed', 'cancelled'] };
  const list = (bk.data || []).filter((b: any) => groups[tab].includes(b.status));
  const toggle = async (v: boolean) => { await run('n', () => api('/provider/available-now', { body: { value: v } }), v ? 'You are visible as available' : 'You are hidden from "Available now"'); prof.reload(); };
  const resumeProviding = async () => { const r = await run('resume', () => api('/provider/pause', { body: { paused: false } }), 'Your provider profile and listings are visible again'); if (r) prof.reload(); };
  return (
    <main className="page wide stack-l provider-workspace">
      <header className="provider-heading"><div><p className="eyebrow">Provider workspace</p><h1>Dashboard</h1></div>
        {prof.data?.paused ? <button className="btn secondary sm" onClick={resumeProviding}>Resume providing</button> :
          <div className="row"><label className="row small availability-toggle"><span>Available now</span><Switch checked={!!prof.data?.available_now} onChange={toggle} label="Available now" /></label>
            <button className="btn secondary sm" onClick={() => setConfirmPause(true)}>Pause providing</button></div>}</header>
      {prof.data?.paused && <div className="banner warn"><b>Providing is paused.</b> Your profile and listings are hidden from customers; existing bookings and history are kept.</div>}
      {d.verification !== 'verified' && <div className="banner warn"><div><b>{d.verification === 'pending' ? 'Verification under review' : 'Get verified'}</b><div>Verified providers get a badge and more bookings. <Link to="/provider/profile" className="link">{d.verification === 'pending' ? 'View status' : 'Upload your ID'}</Link></div></div></div>}
      <div className="provider-stats">
        {[[d.pending, 'New requests'], [d.active, 'Active jobs'], [inr(d.month_net), 'Earned this month'], [d.rating.avg ? `${d.rating.avg} ★` : '—', `${d.rating.count} reviews`]].map(([v, l]) => <div key={l as string} className="provider-metric"><b>{v}</b><span>{l}</span></div>)}</div>
      <div className="provider-earnings-link"><Link to="/provider/earnings">View earnings and payouts <Icon n="next" /></Link></div>
      {d.today.length > 0 && <section className="stack-s"><h2>Today</h2><div className="list">{d.today.map((b: any) => <BookingRow key={b.id} b={b} who="customer" />)}</div></section>}
      <section className="stack-s"><div className="tabs" role="tablist">{([['requests', `Requests${d.pending + d.awaiting_customer ? ` (${d.pending + d.awaiting_customer})` : ''}`], ['active', 'Active'], ['done', 'History']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} role="tab" onClick={() => setTab(k)}>{l}</button>)}</div>
        {bk.loading ? <ListSkel n={3} /> : !list.length ? <Empty icon="📥" title={tab === 'requests' ? 'No new requests' : 'Nothing here'} text={tab === 'requests' ? 'Keep your listings active and your availability on to get bookings.' : undefined} action={tab === 'requests' ? <Link to="/provider/listings" className="btn secondary">Manage listings</Link> : undefined} /> : <div className="list">{list.map((b: any) => <BookingRow key={b.id} b={b} who="customer" />)}</div>}</section>
      {confirmPause && <Prompt title="Pause providing?" cta="Pause and go to customer" danger onClose={() => setConfirmPause(false)} onSubmit={async () => {
        const r = await run('pause', () => api('/provider/pause', { body: { paused: true } }), 'Your provider profile is paused');
        if (r) { setConfirmPause(false); setMode('customer'); nav('/home'); }
      }}><p>Your profile and listings will be hidden from customers, so they cannot start new bookings. Existing bookings and your provider history will be kept. You can resume providing from this dashboard.</p></Prompt>}
    </main>
  );
}

// ---------- listings ----------
export function ProviderListings() {
  const { data, loading, error, retry, reload } = useAsync(() => api('/listings/mine')); const { run } = useAction(); const [del, setDel] = useState<any>(null);
  return (
    <div className="page"><PageHead title="My listings" action={<Link to="/provider/listings/new" className="btn sm"><Icon n="plus" /> New</Link>} />
      {loading ? <ListSkel n={3} /> : error ? <ErrorState error={error} retry={retry} /> : !data.length ? <Empty icon="🛠️" title="Create your first listing" text="Tell customers what you do and set your own price." action={<Link to="/provider/listings/new" className="btn">New listing</Link>} /> : (
        <div className="stack-s">{data.map((l: any) => (
          <div key={l.id} className="surface pad stack-s" style={{ opacity: l.status === 'paused' ? .7 : 1 }}>
            <div className="row top"><div className="grow"><div className="bold">{l.icon} {l.title}</div><div className="small muted">{l.category} · {l.bookings} booking{l.bookings === 1 ? '' : 's'}</div></div><div className="price">{priceLabel(l)}</div></div>
            <div className="row between"><label className="row small"><Switch checked={l.status === 'active'} label={`${l.title} active`} onChange={(v) => run('s' + l.id, () => api(`/listings/${l.id}/status`, { method: 'PATCH', body: { status: v ? 'active' : 'paused' } }), v ? 'Listing is live' : 'Listing paused').then(reload)} />{l.status === 'active' ? 'Active' : 'Paused'}</label>
              <div className="row"><Link to={`/service/${l.id}`} className="btn ghost sm">Preview</Link><Link to={`/provider/listings/${l.id}/edit`} className="btn secondary sm"><Icon n="edit" /> Edit</Link><button className="icon-btn" aria-label={`Delete ${l.title}`} onClick={() => setDel(l)}><Icon n="trash" /></button></div></div>
          </div>))}</div>)}
      {del && <Sheet title="Delete listing?" onClose={() => setDel(null)}><div className="stack"><p>“{del.title}” will be removed. Existing bookings are not affected.</p>
        <div className="row"><button className="btn secondary grow" onClick={() => setDel(null)}>Keep</button><button className="btn danger grow" onClick={() => run('del', () => api(`/listings/${del.id}`, { method: 'DELETE' }), 'Listing deleted').then(() => { setDel(null); reload(); })}>Delete</button></div></div></Sheet>}
    </div>
  );
}

export function ListingForm() {
  const { id } = useParams(); const nav = useNavigate(); const { run, busy } = useAction();
  const cats = useAsync(() => api('/categories')); const ex = useAsync(() => (id ? api(`/listings/${id}`) : Promise.resolve(null)), [id]);
  const [f, setF] = useState<any>({ title: '', category_id: 0, description: '', pricing_model: 'fixed', price: '', duration_min: '', location_type: 'home_visit', requirements: '', emergency: false, photos: [] as string[] }), [tried, setTried] = useState(false);
  useEffect(() => { if (ex.data) setF({ ...ex.data, price: ex.data.price ?? '', duration_min: ex.data.duration_min ?? '' }); }, [ex.data]);
  const u = (k: string, v: unknown) => setF((x: any) => ({ ...x, [k]: v }));
  if (id && ex.loading) return <div className="page"><Skel h={300} /></div>;
  const errs = { title: f.title.trim().length < 3 ? 'Give your service a clear title' : '', category_id: f.category_id ? '' : 'Choose a category', description: f.description.trim().length < 10 ? 'Describe what you offer (min 10 characters)' : '', price: f.pricing_model !== 'quote' && !(+f.price > 0) ? 'Set your price. You decide it.' : '' };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setTried(true); if (Object.values(errs).some(Boolean)) return;
    const body = { title: f.title.trim(), category_id: +f.category_id, description: f.description.trim(), pricing_model: f.pricing_model, price: f.pricing_model === 'quote' ? null : Math.round(+f.price), duration_min: f.duration_min ? Math.round(+f.duration_min) : null, location_type: f.location_type, requirements: f.requirements, emergency: f.emergency, photos: f.photos };
    const r = await run('save', () => api(id ? `/listings/${id}` : '/listings', { method: id ? 'PUT' : 'POST', body }), id ? 'Listing updated' : 'Listing published');
    if (r) nav('/provider/listings');
  };
  return (
    <div className="page"><PageHead title={id ? 'Edit listing' : 'New listing'} back="/provider/listings" />
      <form className="stack-l" onSubmit={submit} noValidate>
        <Field label="Service title" error={tried ? errs.title : undefined}><input className="input" value={f.title} onChange={(e) => u('title', e.target.value)} maxLength={100} placeholder="e.g. Washing machine repair" /></Field>
        <Field label="Category" error={tried ? errs.category_id : undefined}><select className="input" value={f.category_id} onChange={(e) => u('category_id', +e.target.value)}><option value={0}>Select…</option>{cats.data?.map((c: any) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select></Field>
        <Field label="Description" error={tried ? errs.description : undefined}><textarea className="input" value={f.description} onChange={(e) => u('description', e.target.value)} maxLength={2000} placeholder="What's included, what's not, how you work" /></Field>
        <section className="stack-s"><h2>Pricing</h2><Seg value={f.pricing_model} onChange={(v) => u('pricing_model', v)} options={[['fixed', 'Fixed price'], ['hourly', 'Hourly'], ['quote', 'Quotation']]} />
          {f.pricing_model !== 'quote' ? <Field label={f.pricing_model === 'hourly' ? 'Rate per hour (₹)' : 'Price (₹)'} error={tried ? errs.price : undefined} hint="Your price, your call. KAAM never sets a rate."><input className="input" type="number" min="1" inputMode="numeric" value={f.price} onChange={(e) => u('price', e.target.value)} /></Field>
            : <p className="small muted">Customers describe the job and you send a custom quotation for each request.</p>}
          <Field label="Estimated duration (minutes)"><input className="input" type="number" min="15" inputMode="numeric" value={f.duration_min} onChange={(e) => u('duration_min', e.target.value)} placeholder="Optional, e.g. 60" /></Field></section>
        <Field label="Where"><Seg value={f.location_type} onChange={(v) => u('location_type', v)} options={[['home_visit', 'Home visit'], ['remote', 'Remote'], ['both', 'Both']]} /></Field>
        <Field label="What the customer should provide (optional)"><input className="input" value={f.requirements} onChange={(e) => u('requirements', e.target.value)} maxLength={500} placeholder="e.g. Fabric, photos of the problem" /></Field>
        <div className="row between"><div><div className="bold">Emergency service</div><div className="small muted">Customers can request immediate help</div></div><Switch checked={f.emergency} onChange={(v) => u('emergency', v)} label="Emergency" /></div>
        <div className="stack-s"><span className="small bold">Photos</span><ImagePicker value={f.photos} onChange={(v) => u('photos', v)} max={6} /></div>
        <Btn className="block" loading={busy === 'save'}>{id ? 'Save changes' : 'Publish listing'}</Btn>
      </form>
    </div>
  );
}

// ---------- availability calendar ----------
export function ProviderCalendar() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7)); const [sel, setSel] = useState(todayStr());
  const cal = useAsync(() => api(`/provider/calendar?month=${month}`), [month]); const prof = useAsync(() => api('/provider/profile')); const { run } = useAction();
  const [y, m] = month.split('-').map(Number), first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
  const byDay = (cal.data?.bookings || []).reduce((a: any, b: any) => { (a[b.scheduled_at.slice(0, 10)] ||= []).push(b); return a; }, {});
  const off = new Map<string, any>((cal.data?.time_off || []).map((o: any) => [o.date, o]));
  const shift = (n: number) => { const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); };
  const dayB = byDay[sel] || [], offDay = off.get(sel);
  const toggleOff = () => run('off', () => offDay ? api(`/provider/time-off/${offDay.id}`, { method: 'DELETE' }) : api('/provider/time-off', { body: { date: sel } }), offDay ? 'Day reopened' : 'Marked as day off').then(() => { cal.reload(); prof.reload(); });
  return (
    <div className="page wide stack-l"><h1>Availability calendar</h1>
      <div className="split" style={{ display: 'grid', gap: 24, gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
        <section className="stack-s">
          <div className="row between"><button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><Icon n="back" /></button><h2>{first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h2><button className="icon-btn" style={{ transform: 'scaleX(-1)' }} onClick={() => shift(1)} aria-label="Next month"><Icon n="back" /></button></div>
          <div className="cal">{DAYS.map((d) => <div key={d} className="dow">{d}</div>)}{Array.from({ length: first.getDay() }, (_, i) => <div key={'b' + i} className="day blank" />)}
            {Array.from({ length: days }, (_, i) => { const s = `${month}-${String(i + 1).padStart(2, '0')}`, wd = new Date(y, m - 1, i + 1).getDay(), closed = !prof.data?.hours.some((h: any) => h.weekday === wd);
              return <button key={s} className={'day' + (s === sel ? ' sel' : '') + (off.has(s) || closed ? ' off' : '') + (s === todayStr() ? ' today' : '')} onClick={() => setSel(s)} aria-label={s}>{i + 1}{byDay[s] && <i />}</button>; })}</div>
          <p className="tiny muted">Dots are bookings. Struck-through days are days off or outside your working days.</p>
        </section>
        <section className="stack-s"><div className="row between"><h2>{fmtDate(sel)}</h2><button className={'btn sm ' + (offDay ? 'secondary' : 'danger')} onClick={toggleOff}>{offDay ? 'Reopen this day' : 'Mark day off'}</button></div>
          {cal.loading ? <Skel h={80} /> : !dayB.length ? <p className="muted small">No bookings this day.</p> : <div className="list">{dayB.map((b: any) => <BookingRow key={b.id} b={b} who="customer" />)}</div>}</section>
      </div>
      {prof.data && <HoursEditor hours={prof.data.hours} onSaved={prof.reload} />}
    </div>
  );
}
function HoursEditor({ hours, onSaved }: { hours: any[]; onSaved: () => void }) {
  const init = () => Object.fromEntries(DAYS.map((_, i) => { const h = hours.find((x) => x.weekday === i); return [i, { on: !!h, s: h?.start_time || '09:00', e: h?.end_time || '18:00' }]; }));
  const [w, setW] = useState<Record<number, { on: boolean; s: string; e: string }>>(init); const { run, busy } = useAction();
  useEffect(() => setW(init()), [hours]); // eslint-disable-line
  const bad = Object.values(w).some((d) => d.on && d.s >= d.e);
  return (
    <section className="stack-s"><h2>Weekly working hours</h2>
      <div className="list">{DAYS.map((d, i) => <div key={d} className="item static"><Switch checked={w[i].on} onChange={(v) => setW({ ...w, [i]: { ...w[i], on: v } })} label={`Work on ${d}`} /><span className="bold" style={{ width: 40 }}>{d}</span>
        {w[i].on ? <div className="row grow"><input className="input" type="time" value={w[i].s} onChange={(e) => setW({ ...w, [i]: { ...w[i], s: e.target.value } })} aria-label={`${d} start`} style={{ minWidth: 0 }} /><span>–</span><input className="input" type="time" value={w[i].e} onChange={(e) => setW({ ...w, [i]: { ...w[i], e: e.target.value } })} aria-label={`${d} end`} style={{ minWidth: 0 }} /></div> : <span className="muted small">Off</span>}</div>)}</div>
      {bad && <div className="err small" style={{ color: 'var(--bad)' }} role="alert">End time must be after start time.</div>}
      <Btn loading={busy === 'h'} disabled={bad} onClick={() => run('h', () => api('/provider/hours', { method: 'PUT', body: DAYS.flatMap((_, i) => (w[i].on ? [{ weekday: i, start_time: w[i].s, end_time: w[i].e }] : [])) }), 'Working hours saved').then(onSaved)}>Save hours</Btn></section>
  );
}

// ---------- earnings ----------
export function ProviderEarnings() {
  const { user } = useAuth();
  const { data: e, loading, error, retry } = useAsync(() => api('/provider/earnings')); const tx = useAsync(() => api('/transactions'));
  if (loading) return <div className="page"><Skel h={200} /></div>; if (error || !e) return <div className="page"><ErrorState error={error || ''} retry={retry} /></div>;
  const max = Math.max(1, ...e.monthly.map((m: any) => m.net));
  return (
    <div className="page wide stack-l"><h1>Earnings</h1>
      <div className="grid c4">{[[inr(e.this_month.net), 'This month (net)'], [inr(e.settled.net), 'Total received (net)'], [inr(e.settled.commission), `Platform fees (${e.commission_rate}%)`], [inr(e.pending_cash.gross), 'Cash to confirm']].map(([v, l]) => <div key={l} className="surface stat"><b>{v}</b><span>{l}</span></div>)}</div>
      <div className="banner">KAAM keeps {e.commission_rate}% of each completed job. You see the exact deduction on every payment below.</div>
      {e.monthly.length > 0 && <section className="surface pad stack-s"><h2>Last months</h2><div className="bars">{e.monthly.map((m: any) => <div key={m.month} style={{ height: `${(m.net / max) * 100}%` }} title={`${m.month}: ${inr(m.net)}`} />)}</div><div className="bars-l">{e.monthly.map((m: any) => <span key={m.month}>{m.month.slice(5)}</span>)}</div></section>}
      {e.awaiting_payment.length > 0 && <section className="stack-s"><h2>Completed, awaiting payment</h2><div className="list">{e.awaiting_payment.map((a: any) => <Link key={a.id} to={`/bookings/${a.id}`} className="item"><span className="grow">{a.title}</span><b>{inr(a.agreed_amount)}</b></Link>)}</div></section>}
      <section className="stack-s"><h2>Transactions</h2>{tx.loading ? <ListSkel n={3} /> : !tx.data?.filter((t: any) => t.payee_id === user!.id).length ? <Empty icon="🧾" title="No payments yet" text="Completed jobs will appear here." /> : (
        <div className="table-wrap"><table><thead><tr><th>Job</th><th>Method</th><th>Amount</th><th>Fee</th><th>You get</th><th>Status</th></tr></thead><tbody>
          {tx.data.filter((t: any) => t.payee_id === user!.id).map((t: any) => <tr key={t.id}><td><Link to={`/bookings/${t.booking_id}`} className="link">{t.listing_title}</Link><div className="tiny muted">{t.customer_name}</div></td><td>{t.method.toUpperCase()}{t.is_test ? <Badge cls="warn"> test</Badge> : null}</td><td>{inr(t.amount)}</td><td>−{inr(t.commission_amount)}</td><td className="bold">{inr(t.provider_amount)}</td><td><Badge cls={t.status === 'paid' ? 'ok' : t.status === 'refunded' ? 'bad' : 'warn'}>{t.status.replace('_', ' ')}</Badge></td></tr>)}</tbody></table></div>)}</section>
    </div>
  );
}

// ---------- reviews ----------
export function ProviderReviews() {
  const { data, loading, error, retry, reload } = useAsync(() => api('/provider/reviews')); const [reply, setReply] = useState<any>(null); const { run } = useAction();
  if (loading) return <div className="page"><Skel h={200} /></div>; if (error || !data) return <div className="page"><ErrorState error={error || ''} retry={retry} /></div>;
  const total = data.summary.count || 1;
  return (
    <div className="page stack-l"><PageHead title="Reviews" back="/provider/profile" />
      {!data.items.length ? <Empty icon="⭐" title="No reviews yet" text="Customers can review you after a completed job." /> : <>
        <div className="surface pad row" style={{ gap: 24 }}><div style={{ textAlign: 'center' }}><div style={{ fontSize: 40, fontWeight: 700 }}>{data.summary.avg}</div><Stars rating={data.summary.avg} /><div className="tiny muted">{data.summary.count} reviews</div></div>
          <div className="grow stack-s">{[5, 4, 3, 2, 1].map((n) => { const c = data.distribution.find((d: any) => d.rating === n)?.n || 0; return <div key={n} className="row small"><span style={{ width: 14 }}>{n}</span><div className="hbar grow"><i style={{ width: `${(c / total) * 100}%` }} /></div><span className="muted" style={{ width: 20 }}>{c}</span></div>; })}</div></div>
        <div className="list">{data.items.map((r: any) => <div key={r.id} className="item static" style={{ display: 'block' }}><div className="row between"><span className="bold">{r.customer}</span><Stars rating={r.rating} /></div><div className="tiny muted">{r.listing}</div>{r.comment && <p style={{ marginTop: 6 }}>{r.comment}</p>}
          {r.reply ? <p className="small muted" style={{ marginTop: 8, paddingLeft: 12, borderLeft: '2px solid var(--line)' }}><b>Your reply:</b> {r.reply}</p> : <button className="link small" style={{ marginTop: 8 }} onClick={() => setReply(r)}>Reply</button>}</div>)}</div></>}
      {reply && <Prompt title={`Reply to ${reply.customer}`} label="Your reply" placeholder="Thank them or address their concern" cta="Post reply" onClose={() => setReply(null)} onSubmit={async (v) => { const r = await run('r', () => api(`/reviews/${reply.id}/reply`, { body: { reply: v } }), 'Reply posted'); if (r) { setReply(null); reload(); } }} />}
    </div>
  );
}

// ---------- provider profile management ----------
export function ProviderProfileEdit() {
  const { user } = useAuth(); const { data: p, loading, error, retry, reload } = useAsync(() => api('/provider/profile')); const { run } = useAction(); const [tab, setTab] = useState('profile'); const toast = useToast();
  if (loading) return <div className="page"><Skel h={300} /></div>; if (error || !p) return <div className="page"><ErrorState error={error || ''} retry={retry} /></div>;
  const verifyLabel = { unverified: ['Not verified', ''], pending: ['Under review', 'warn'], verified: ['Verified', 'ok'], rejected: ['Not approved, resubmit', 'bad'] }[p.verification as string] as [string, string];
  return (
    <div className="page stack-l">
      <div className="row"><Avatar name={user!.name} src={user!.avatar} size="lg" /><div className="grow stack-s"><h1>{user!.name}</h1><div className="row wrap"><Badge cls={verifyLabel[1]}>{verifyLabel[0]}</Badge><Link to="/provider/reviews" className="link small">Reviews</Link><Link to={`/p/${user!.id}`} className="link small">View public profile</Link></div></div></div>
      <div className="tabs">{[['profile', 'Profile'], ['portfolio', 'Portfolio'], ['verify', 'Verification']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'profile' && <ProfileForm key={p.headline + p.city} initial={p} />}
      {tab === 'portfolio' && <section className="stack"><p className="muted small">Show your best work. Up to 12 photos.</p>
        <div className="photos" style={{ flexWrap: 'wrap' }}>{p.portfolio.map((x: any) => <div key={x.id} style={{ position: 'relative' }}><img src={assetUrl(x.url)} alt={x.caption || ''} /><button className="icon-btn" style={{ position: 'absolute', top: 4, right: 4, background: 'var(--surface)' }} aria-label="Remove photo" onClick={() => run('d', () => api(`/provider/portfolio/${x.id}`, { method: 'DELETE' })).then(reload)}><Icon n="trash" /></button></div>)}</div>
        <ImagePicker value={[]} max={Math.max(0, 12 - p.portfolio.length)} label="Add photos" onChange={async (urls) => { for (const url of urls) await api('/provider/portfolio', { body: { url } }); toast('Portfolio updated'); reload(); }} /></section>}
      {tab === 'verify' && <section className="stack">
        <div className="banner">Upload a clear photo of a government ID (Aadhaar, PAN, driving licence or voter ID). Our team reviews it, and it is never shown to customers.</div>
        {p.verification === 'verified' ? <div className="banner ok">You're verified ✓</div> : p.verification === 'pending' ? <div className="banner warn">Your document is under review. We'll notify you.</div> : <VerifyUpload onDone={reload} rejected={p.verification === 'rejected'} />}</section>}
    </div>
  );
}
function VerifyUpload({ onDone, rejected }: { onDone: () => void; rejected: boolean }) {
  const [doc, setDoc] = useState<string[]>([]); const { run, busy } = useAction();
  return <div className="stack">{rejected && <div className="banner bad">Your last document wasn't approved. Please upload a clearer one.</div>}<ImagePicker value={doc} onChange={(v) => setDoc(v.slice(-1))} max={1} label="Upload ID" privateDocument />
    <Btn disabled={!doc.length} loading={busy === 'v'} onClick={() => run('v', () => api('/provider/verification', { body: { doc_url: doc[0] } }), 'Submitted for review').then(onDone)}>Submit for verification</Btn></div>;
}
export { upload, fmtDateTime, ymd, Verified };
