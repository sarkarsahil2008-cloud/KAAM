import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ago, api, assetUrl, fmtDateTime, inr, STATUS } from '../api';
import { Badge, Btn, Empty, ErrorState, Field, ListSkel, Prompt, Sheet, Skel, StatusBadge, Switch, useAction, useAsync } from '../ui';

const TABS = [['overview', 'Overview'], ['users', 'Users'], ['providers', 'Providers'], ['reports', 'Reports & disputes'], ['listings', 'Listings'], ['bookings', 'Bookings'], ['transactions', 'Transactions'], ['categories', 'Categories'], ['announcements', 'Announcements'], ['settings', 'Commission']] as const;
type Tab = (typeof TABS)[number][0];

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('overview'); const stats = useAsync(() => api('/admin/analytics'), [tab]);
  const badge: Partial<Record<Tab, number>> = { providers: stats.data?.pending_verifications, reports: stats.data?.open_reports };
  return (
    <main className="page wide admin-page"><h1>Admin</h1>
      <div className="admin"><nav className="side" aria-label="Admin sections">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{!!badge[k] && <span className="badge accent">{badge[k]}</span>}</button>)}</nav>
        <div className="stack" style={{ minWidth: 0 }}>
          {tab === 'overview' && <Overview s={stats} />}{tab === 'users' && <Users />}{tab === 'providers' && <Providers />}{tab === 'reports' && <Reports />}{tab === 'listings' && <Listings />}
          {tab === 'bookings' && <Bookings />}{tab === 'transactions' && <Transactions />}{tab === 'categories' && <Categories />}{tab === 'announcements' && <Announcements />}{tab === 'settings' && <Commission />}
        </div></div>
    </main>
  );
}

const Table = ({ head, children, empty }: { head: string[]; children: ReactNode[]; empty?: string }) => children.length ? <div className="table-wrap"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div> : <Empty icon="📭" title={empty || 'Nothing here'} />;
const Load = <T,>({ r, children }: { r: ReturnType<typeof useAsync<T>>; children: (d: T) => ReactNode }) => r.loading ? <ListSkel n={4} /> : r.error || !r.data ? <ErrorState error={r.error || ''} retry={r.retry} /> : <>{children(r.data)}</>;

function Overview({ s }: { s: ReturnType<typeof useAsync<any>> }) {
  const act = useAsync(() => api('/admin/activity'));
  return <Load r={s}>{(d) => <>
    <div className="grid c4">{[[d.users, 'Users'], [d.providers, 'Providers'], [d.listings, 'Active listings'], [d.bookings, 'Bookings'], [inr(d.gmv), 'Paid volume'], [inr(d.commission), `Commission (${d.commission_rate}%)`], [inr(d.refunds), 'Refunded'], [d.open_reports, 'Open reports']].map(([v, l]) => <div key={l as string} className="surface stat"><b>{v}</b><span>{l}</span></div>)}</div>
    <div className="grid c2" style={{ alignItems: 'start' }}>
      <section className="surface pad stack-s"><h2>Bookings, last 14 days</h2><Bars rows={d.bookings_daily} /></section>
      <section className="surface pad stack-s"><h2>New users, last 14 days</h2><Bars rows={d.signups} /></section>
      <section className="surface pad stack-s"><h2>Bookings by status</h2>{d.by_status.map((x: any) => <div key={x.status} className="row"><span style={{ width: 120 }} className="small">{STATUS[x.status]?.label}</span><div className="hbar grow"><i style={{ width: `${(x.n / d.bookings) * 100}%` }} /></div><b className="small">{x.n}</b></div>)}</section>
      <section className="surface pad stack-s"><h2>Top categories</h2>{d.by_category.map((x: any) => <div key={x.name} className="row between small"><span>{x.icon} {x.name}</span><b>{x.bookings}</b></div>)}</section></div>
    <section className="stack-s"><h2>Live activity</h2>{act.loading ? <Skel h={100} /> : <div className="list">{act.data?.map((a: any, i: number) => <Link key={i} to={`/bookings/${a.booking_id}`} className="item"><div className="grow small"><b>Booking #{a.booking_id}</b> · {STATUS[a.status]?.label ?? a.status}{a.note ? ` · ${a.note}` : ''}<div className="tiny muted">{a.actor}</div></div><span className="tiny muted">{ago(a.created_at)}</span></Link>)}</div>}</section></>}</Load>;
}
const Bars = ({ rows }: { rows: { day: string; n: number }[] }) => { const max = Math.max(1, ...rows.map((r) => r.n)); return rows.length ? <><div className="bars">{rows.map((r) => <div key={r.day} style={{ height: `${(r.n / max) * 100}%` }} title={`${r.day}: ${r.n}`} />)}</div><div className="bars-l">{rows.map((r) => <span key={r.day}>{r.day.slice(8)}</span>)}</div></> : <p className="muted small">No data yet.</p>; };

function Users() {
  const [q, setQ] = useState(''), [role, setRole] = useState(''); const r = useAsync(() => api(`/admin/users?q=${encodeURIComponent(q)}&role=${role}`), [q, role]); const { run } = useAction();
  return <><div className="row"><input className="input" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" /><select className="input" style={{ width: 150 }} value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role filter"><option value="">All</option><option value="customer">Customers</option><option value="provider">Providers</option><option value="admin">Admins</option></select></div>
    <Load r={r}>{(d) => <Table head={['User', 'Role', 'Bookings', 'Joined', 'Status', '']} empty="No users match">{d.map((u: any) => <tr key={u.id}><td><b>{u.name}</b><div className="tiny muted">{u.email}</div></td><td>{u.role === 'admin' ? <Badge cls="info">Admin</Badge> : u.is_provider ? <Badge cls="accent">Provider</Badge> : <Badge>Customer</Badge>}</td><td>{u.bookings_made} made · {u.bookings_received} received</td><td className="small muted">{u.created_at.slice(0, 10)}</td><td><Badge cls={u.status === 'active' ? 'ok' : 'bad'}>{u.status}</Badge></td>
      <td>{u.role !== 'admin' && <button className={'btn sm ' + (u.status === 'active' ? 'danger' : 'secondary')} onClick={() => run('u' + u.id, () => api(`/admin/users/${u.id}/status`, { body: { status: u.status === 'active' ? 'suspended' : 'active' } }), u.status === 'active' ? 'Account suspended' : 'Account reactivated').then(r.reload)}>{u.status === 'active' ? 'Suspend' : 'Reactivate'}</button>}</td></tr>)}</Table>}</Load></>;
}

function Providers() {
  const [v, setV] = useState(''); const r = useAsync(() => api('/admin/providers' + (v ? `?verification=${v}` : '')), [v]); const { run } = useAction(); const [rate, setRate] = useState<any>(null); const [doc, setDoc] = useState('');
  const verify = (id: number, decision: string) => run('v' + id, () => api(`/admin/providers/${id}/verify`, { body: { decision } }), decision === 'verified' ? 'Provider verified' : 'Verification rejected').then(r.reload);
  return <><div className="seg" style={{ maxWidth: 420 }}>{[['', 'All'], ['pending', 'Pending'], ['verified', 'Verified'], ['unverified', 'Unverified'], ['rejected', 'Rejected']].map(([k, l]) => <button key={k} className={v === k ? 'on' : ''} onClick={() => setV(k)}>{l}</button>)}</div>
    <Load r={r}>{(d) => <Table head={['Provider', 'Verification', 'Listings', 'Rating', 'Featured', 'Fee', '']} empty="No providers">{d.map((p: any) => <tr key={p.id}><td><b>{p.name}</b><div className="tiny muted">{p.headline}</div></td>
      <td><Badge cls={{ verified: 'ok', pending: 'warn', rejected: 'bad' }[p.verification as string] || ''}>{p.verification}</Badge>{p.has_verification_doc && <button className="link tiny" style={{ marginLeft: 8 }} onClick={async () => { const result = await run('doc' + p.id, () => api(`/admin/providers/${p.id}/verification-doc`)); if (result) setDoc(result.url); }}>View ID</button>}</td><td>{p.listings}</td><td>{p.rating ?? '—'}</td>
      <td><Switch checked={!!p.featured} label={`Feature ${p.name}`} onChange={(val) => run('f', () => api(`/admin/providers/${p.id}/featured`, { body: { value: val } })).then(r.reload)} /></td>
      <td><button className="link small" onClick={() => setRate(p)}>{p.commission_override ?? 'Default'}{p.commission_override != null ? '%' : ''}</button></td>
      <td><div className="row">{p.verification !== 'verified' && <Btn className="sm ok" onClick={() => verify(p.id, 'verified')}>Approve</Btn>}{p.verification !== 'rejected' && p.verification !== 'verified' && <Btn className="sm danger" onClick={() => verify(p.id, 'rejected')}>Reject</Btn>}{p.verification === 'verified' && <Btn className="sm secondary" onClick={() => verify(p.id, 'unverified')}>Revoke</Btn>}</div></td></tr>)}</Table>}</Load>
    {doc && <Sheet title="Verification document" onClose={() => setDoc('')}><img src={assetUrl(doc)} alt="ID document" style={{ borderRadius: 10, width: '100%' }} /></Sheet>}
    {rate && <RateSheet p={rate} onClose={() => setRate(null)} onSaved={() => { setRate(null); r.reload(); }} />}</>;
}
function RateSheet({ p, onClose, onSaved }: { p: any; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState(p.commission_override ?? ''); const { run, busy } = useAction();
  return <Sheet title={`Commission for ${p.name}`} onClose={onClose}><form className="stack" onSubmit={async (e) => { e.preventDefault(); const r = await run('r', () => api(`/admin/providers/${p.id}/commission`, { body: { rate: v === '' ? null : +v } }), 'Commission updated'); if (r) onSaved(); }}>
    <Field label="Override rate (%)" hint="Leave empty to use the platform default."><input className="input" type="number" min="0" max="50" step="0.5" value={v} onChange={(e) => setV(e.target.value)} /></Field><Btn className="block" loading={busy === 'r'}>Save</Btn></form></Sheet>;
}

function Reports() {
  const [st, setSt] = useState('open'); const r = useAsync(() => api('/admin/reports?status=' + st), [st]); const [sel, setSel] = useState<any>(null); const { run } = useAction();
  const [f, setF] = useState({ resolution: '', outcome: '', refund: false });
  const resolve = async (status: string) => { const x = await run('res', () => api(`/admin/reports/${sel.id}/resolve`, { body: { status, resolution: f.resolution, ...(f.outcome && { booking_outcome: f.outcome }), ...(f.refund && { refund: true }) } }), 'Report closed'); if (x) { setSel(null); r.reload(); } };
  return <><div className="seg" style={{ maxWidth: 320 }}>{[['open', 'Open'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed']].map(([k, l]) => <button key={k} className={st === k ? 'on' : ''} onClick={() => setSt(k)}>{l}</button>)}</div>
    <Load r={r}>{(d) => <Table head={['Type', 'About', 'Reported by', 'Reason', 'When', '']} empty="No reports here">{d.map((x: any) => <tr key={x.id}><td><Badge cls={x.kind === 'dispute' ? 'bad' : x.kind === 'complaint' ? 'warn' : ''}>{x.kind}</Badge></td><td>{x.target_type === 'booking' ? <Link className="link" to={`/bookings/${x.target_id}`}>{x.target_label}</Link> : x.target_label}<div className="tiny muted">{x.target_type}</div></td><td>{x.reporter}</td><td style={{ maxWidth: 320 }} className="small">{x.reason}{x.resolution && <div className="muted">→ {x.resolution}</div>}</td><td className="small muted">{ago(x.created_at)}</td><td>{x.status === 'open' && <button className="btn sm" onClick={() => { setF({ resolution: '', outcome: '', refund: false }); setSel(x); }}>Review</button>}</td></tr>)}</Table>}</Load>
    {sel && <Sheet title={`${sel.kind[0].toUpperCase() + sel.kind.slice(1)} #${sel.id}`} onClose={() => setSel(null)}><div className="stack"><p className="small">{sel.reason}</p>
      {sel.kind === 'dispute' && <><Field label="Booking outcome"><select className="input" value={f.outcome} onChange={(e) => setF({ ...f, outcome: e.target.value })}><option value="">Leave as is</option><option value="completed">Mark completed</option><option value="cancelled">Mark cancelled</option></select></Field>
        <div className="row between"><span>Refund customer (full payment)</span><Switch checked={f.refund} onChange={(v) => setF({ ...f, refund: v })} label="Refund" /></div></>}
      <Field label="Resolution note (sent to the people involved)"><textarea className="input" value={f.resolution} onChange={(e) => setF({ ...f, resolution: e.target.value })} /></Field>
      <div className="row"><Btn className="secondary grow" disabled={f.resolution.length < 3} onClick={() => resolve('dismissed')}>Dismiss</Btn><Btn className="grow" disabled={f.resolution.length < 3} onClick={() => resolve('resolved')}>Resolve</Btn></div></div></Sheet>}</>;
}

function Listings() {
  const [st, setSt] = useState(''); const r = useAsync(() => api('/admin/listings' + (st ? `?status=${st}` : '')), [st]); const { run } = useAction();
  const set = (id: number, status: string) => run('l' + id, () => api(`/admin/listings/${id}/status`, { body: { status } }), `Listing ${status}`).then(r.reload);
  return <><div className="seg" style={{ maxWidth: 360 }}>{[['', 'All'], ['active', 'Active'], ['paused', 'Paused'], ['removed', 'Removed']].map(([k, l]) => <button key={k} className={st === k ? 'on' : ''} onClick={() => setSt(k)}>{l}</button>)}</div>
    <Load r={r}>{(d) => <Table head={['Listing', 'Provider', 'Price', 'Reports', 'Status', '']}>{d.map((l: any) => <tr key={l.id}><td><Link to={`/service/${l.id}`} className="link">{l.title}</Link><div className="tiny muted">{l.category}</div></td><td>{l.provider}</td><td>{l.price ? inr(l.price) : 'Quote'}</td><td>{l.open_reports ? <Badge cls="bad">{l.open_reports}</Badge> : '—'}</td><td><Badge cls={l.status === 'active' ? 'ok' : l.status === 'removed' ? 'bad' : ''}>{l.status}</Badge></td>
      <td>{l.status === 'removed' ? <button className="btn sm secondary" onClick={() => set(l.id, 'active')}>Restore</button> : <button className="btn sm danger" onClick={() => set(l.id, 'removed')}>Remove</button>}</td></tr>)}</Table>}</Load></>;
}

function Bookings() {
  const [st, setSt] = useState(''); const r = useAsync(() => api('/admin/bookings' + (st ? `?status=${st}` : '')), [st]);
  return <><select className="input" style={{ maxWidth: 220 }} value={st} onChange={(e) => setSt(e.target.value)} aria-label="Status filter"><option value="">All statuses</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
    <Load r={r}>{(d) => <Table head={['#', 'Service', 'Customer', 'Provider', 'When', 'Amount', 'Status']}>{d.map((b: any) => <tr key={b.id}><td><Link to={`/bookings/${b.id}`} className="link">#{b.id}</Link></td><td>{b.title}</td><td>{b.customer}</td><td>{b.provider}</td><td className="small">{fmtDateTime(b.scheduled_at)}</td><td>{inr(b.agreed_amount ?? b.quote_amount)}</td><td><StatusBadge status={b.status} /></td></tr>)}</Table>}</Load></>;
}

function Transactions() {
  const r = useAsync(() => api('/admin/transactions')); const [t, setT] = useState<any>(null); const { run } = useAction();
  return <><Load r={r}>{(d) => <Table head={['#', 'Booking', 'Customer → Provider', 'Method', 'Amount', 'Fee', 'Status', '']} empty="No transactions yet">{d.map((x: any) => <tr key={x.id}><td>{x.id}</td><td><Link to={`/bookings/${x.booking}`} className="link">#{x.booking}</Link></td><td className="small">{x.customer} → {x.provider}</td><td>{x.method.toUpperCase()}{x.is_test ? <Badge cls="warn"> test</Badge> : null}</td><td>{inr(x.amount)}</td><td>{inr(x.commission_amount)} <span className="tiny muted">({x.commission_rate}%)</span></td><td><Badge cls={x.status === 'paid' ? 'ok' : x.status === 'refunded' ? 'bad' : 'warn'}>{x.status.replace('_', ' ')}</Badge></td><td>{x.status === 'paid' && <button className="btn sm secondary" onClick={() => setT(x)}>Refund</button>}</td></tr>)}</Table>}</Load>
    {t && <Prompt title={`Refund ${inr(t.amount)}`} label="Reason" cta="Record refund" danger onClose={() => setT(null)} onSubmit={async (v) => { const x = await run('rf', () => api(`/admin/transactions/${t.id}/refund`, { body: { reason: v } }), 'Refund recorded'); if (x) { setT(null); r.reload(); } }}><p className="small muted">{t.is_test ? 'Test transaction: this records the refund only.' : 'This records the refund. Return the money through your payment provider.'}</p></Prompt>}</>;
}

function Categories() {
  const r = useAsync(() => api('/admin/categories')); const [e, setE] = useState<any>(null); const { run, busy } = useAction();
  const save = async (ev: React.FormEvent) => { ev.preventDefault(); const body = { name: e.name, icon: e.icon, keywords: e.keywords || '', active: !!e.active }; const x = await run('c', () => api(e.id ? `/admin/categories/${e.id}` : '/admin/categories', { method: e.id ? 'PUT' : 'POST', body }), 'Category saved'); if (x) { setE(null); r.reload(); } };
  return <><div className="row between"><h2>Categories</h2><button className="btn sm" onClick={() => setE({ name: '', icon: '🛠️', keywords: '', active: true })}>+ New</button></div>
    <Load r={r}>{(d) => <Table head={['Category', 'Listings', 'Status', '']}>{d.map((c: any) => <tr key={c.id}><td>{c.icon} <b>{c.name}</b></td><td>{c.listings}</td><td><Badge cls={c.active ? 'ok' : ''}>{c.active ? 'Active' : 'Hidden'}</Badge></td><td><button className="btn sm secondary" onClick={() => setE({ ...c })}>Edit</button></td></tr>)}</Table>}</Load>
    {e && <Sheet title={e.id ? 'Edit category' : 'New category'} onClose={() => setE(null)}><form className="stack" onSubmit={save}><div className="grid" style={{ gridTemplateColumns: '80px 1fr' }}><Field label="Icon"><input className="input" value={e.icon} onChange={(x) => setE({ ...e, icon: x.target.value })} maxLength={8} required /></Field><Field label="Name"><input className="input" value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} required minLength={2} /></Field></div>
      <Field label="Search keywords" hint="Comma separated. Helps natural-language search find this category."><textarea className="input" value={e.keywords} onChange={(x) => setE({ ...e, keywords: x.target.value })} /></Field>
      <div className="row between"><span>Visible to customers</span><Switch checked={!!e.active} onChange={(v) => setE({ ...e, active: v })} label="Active" /></div><Btn className="block" loading={busy === 'c'}>Save</Btn></form></Sheet>}</>;
}

function Announcements() {
  const r = useAsync(() => api('/admin/announcements')); const [f, setF] = useState({ title: '', body: '', audience: 'all' }); const { run, busy } = useAction();
  return <><form className="surface pad stack" onSubmit={async (e) => { e.preventDefault(); const x = await run('a', () => api('/admin/announcements', { body: f }), 'Announcement sent'); if (x) { setF({ title: '', body: '', audience: 'all' }); r.reload(); } }}><h2>Send announcement</h2>
    <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} /></Field><Field label="Message"><textarea className="input" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} required minLength={3} /></Field>
    <Field label="Audience"><select className="input" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}><option value="all">Everyone</option><option value="customers">Customers</option><option value="providers">Providers</option></select></Field><Btn loading={busy === 'a'}>Send to {f.audience}</Btn></form>
    <Load r={r}>{(d) => <div className="list">{d.map((a: any) => <div key={a.id} className="item static" style={{ display: 'block' }}><div className="row between"><b>{a.title}</b><Badge>{a.audience}</Badge></div><p className="small muted">{a.body}</p><div className="tiny muted">{ago(a.created_at)}</div></div>)}</div>}</Load></>;
}

function Commission() {
  const r = useAsync(() => api('/admin/settings')); const [v, setV] = useState<string>(''); const { run, busy } = useAction();
  return <Load r={r}>{(d) => <form className="surface pad stack" style={{ maxWidth: 420 }} onSubmit={async (e) => { e.preventDefault(); await run('s', () => api('/admin/settings', { method: 'PUT', body: { commission_rate: +(v || d.commission_rate) } }), 'Commission updated'); r.reload(); }}>
    <h2>Platform commission</h2><p className="small muted">Percentage KAAM keeps from each paid job. Applies to new payments. Per-provider overrides are set under Providers.</p>
    <Field label="Commission (%)"><input className="input" type="number" min="0" max="50" step="0.5" value={v || d.commission_rate} onChange={(e) => setV(e.target.value)} /></Field><Btn loading={busy === 's'}>Save</Btn></form>}</Load>;
}
