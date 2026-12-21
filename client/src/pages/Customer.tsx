import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, assetUrl, DAYS, fmtDate, inr, priceLabel, qs } from '../api';
import { useAuth, useLoc, useToast } from '../ctx';
import { Avatar, Badge, Btn, Empty, ErrorState, Field, Icon, ListSkel, PageHead, Prompt, Seg, Sheet, Skel, Stars, Verified, useAction, useAsync } from '../ui';

const MapView = lazy(() => import('../MapView').then((m) => ({ default: m.MapView })));
const MapLoader = ({ tall = false }: { tall?: boolean }) => <div className={'map skeleton' + (tall ? ' tall' : '')} role="status" aria-label="Loading map" />;

// ---------- shared pieces ----------
export const ProviderCard = ({ p }: { p: any }) => (
  <Link to={`/p/${p.id}`} className="surface pcard stack-s">
    <div className="row"><Avatar name={p.name} src={p.avatar} /><div className="grow"><div className="bold" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div><Stars rating={p.rating} count={p.review_count} /></div></div>
    <div className="small muted" style={{ minHeight: 40 }}>{p.headline}</div>
    <div className="row between small"><span>{p.min_price ? <>From <b>{inr(p.min_price)}</b></> : <span className="muted">Quote</span>}</span>
      <span className="muted">{p.distance_km != null ? `${p.distance_km} km` : p.city}</span></div>
    <div className="row wrap" style={{ gap: 6 }}><Verified v={p.verification} />{p.is_open_now && <Badge cls="ok">Available now</Badge>}</div>
  </Link>
);

const Rail = ({ title, items, to }: { title: string; items?: any[]; to?: string }) => !items?.length ? null : (
  <section><div className="section-head"><h2>{title}</h2>{to && <Link to={to}>See all</Link>}</div><div className="hscroll">{items.map((p) => <ProviderCard key={p.id} p={p} />)}</div></section>
);

const SearchBox = ({ initial = '', onSubmit, autoFocus }: { initial?: string; onSubmit: (q: string) => void; autoFocus?: boolean }) => {
  const [q, setQ] = useState(initial); useEffect(() => setQ(initial), [initial]);
  return (
    <form className="search" role="search" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(q.trim()); }}>
      <Icon n="search" /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="What service do you need?" aria-label="Search services" autoFocus={autoFocus} enterKeyHint="search" />
    </form>
  );
};

function useRequireLogin() {
  const { user } = useAuth(); const nav = useNavigate();
  return (go: () => void) => (user ? go() : nav('/login', { state: { from: location.pathname + location.search } }));
}

// ---------- home ----------
export function Home() {
  const { loc } = useLoc(); const nav = useNavigate(); const { user, setMode } = useAuth();
  const { data, loading, error, retry } = useAsync(() => api('/home' + qs({ lat: loc.lat, lng: loc.lng })), [loc.lat, loc.lng, user?.id]);
  const preferred = ['Electrician', 'Plumber', 'House Cleaning', 'AC Repair', 'Mechanic', 'Beauty & Salon', 'Tutors', 'Home Appliance Repair']
    .map((name) => data?.categories?.find((c: any) => c.name === name)).filter(Boolean);
  const categoryTiles = [...preferred, ...(data?.categories || []).filter((c: any) => !preferred.some((p: any) => p.id === c.id))].slice(0, 8);
  return (
    <main className="page wide home-page stack-l">
      <header className="home-header">
        <div className="home-heading">
          <p className="eyebrow">Services near {loc.label}</p>
          <h1>{user ? `What needs doing, ${user.name.split(' ')[0]}?` : 'What do you need help with?'}</h1>
          <p className="muted">Find a service, compare providers and book when it suits you.</p>
        </div>
        <div className="home-search stack-s">
          <SearchBox onSubmit={(q) => nav('/search' + qs({ q }))} />
          <div className="row wrap home-suggestions"><span className="tiny muted">Try a search</span>{['AC repair', 'Deep cleaning', 'Math tutor'].map((s) => <button key={s} className="chip" onClick={() => nav('/search' + qs({ q: s }))}>{s}</button>)}</div>
          <Link to="/demo" className="home-demo-link">Try demo services and the full flow <Icon n="next" /></Link>
        </div>
      </header>
      <div className="home-layout">
        <div className="home-main stack-l">
          {loading ? <div className="stack"><Skel h={90} /><Skel h={150} /><Skel h={150} /></div> : error ? <ErrorState error={error} retry={retry} /> : data && <>
            <section><div className="section-head"><div><h2>Browse services</h2><p className="small muted">Everyday help and specialist work</p></div><Link to="/categories">All {data.categories.length} services</Link></div>
              <div className="cat-grid">{categoryTiles.map((c: any) => <Link key={c.id} to={'/search' + qs({ category: c.slug })} className="cat"><b>{c.icon}</b><span>{c.name}</span></Link>)}</div></section>
            <Rail title="Available now" items={data.available_now} to="/search?availableNow=1" />
            <Rail title="Nearby providers" items={data.nearby} to="/search?sort=distance" />
            <Rail title="Top rated" items={data.top_rated} to="/search?sort=rating" />
            <Rail title="Recommended for you" items={data.recommended} />
            <Rail title="Recently viewed" items={data.recently_viewed} />
            {!data.nearby.length && <div className="home-empty"><div><h2>No providers near {loc.label} yet</h2><p className="small muted">Try another location or browse all service categories.</p></div><Link to="/categories" className="btn secondary sm">Browse services <Icon n="next" /></Link></div>}
          </>}
        </div>
        <aside className="home-aside stack">
          {user?.is_provider && <section className="seller-panel">
            <p className="eyebrow">Your provider workspace</p>
            <h2>Manage your work</h2>
            <p>Check new requests, keep listings current and update your availability.</p>
            <Link to="/provider" onClick={() => setMode('provider')} className="btn">Open dashboard <Icon n="next" /></Link>
          </section>}
          <section className="home-guide">
            <h2>How booking works</h2>
            <ol><li><b>Compare</b><span>Check services, prices and provider details.</span></li>
              <li><b>Agree</b><span>Ask questions or confirm a quotation before booking.</span></li>
              <li><b>Pay after</b><span>Payment is due after the work is complete.</span></li></ol>
          </section>
        </aside>
      </div>
    </main>
  );
}

// ---------- categories ----------
export function CategoriesPage() {
  const { data, loading, error, retry } = useAsync(() => api('/categories'));
  const [query, setQuery] = useState('');
  const visible = (data || []).filter((c: any) => `${c.name} ${c.slug}`.toLowerCase().includes(query.trim().toLowerCase()));
  const groups = [
    ['Home & property', /electric|plumb|carpent|paint|clean|repair|handyman|lock|security|solar|construct|pest|garden|water|mover|pack|interior|architect|agricultur|farm/],
    ['Personal care & wellness', /beauty|salon|makeup|mehndi|fitness|train|yoga|nutrition|physio|nurs|elder|wellness|massage/],
    ['Events, food & creative', /wedding|event|cook|kitchen|cater|dj|photo|video|tailor|music|dance/],
    ['Learning & coaching', /tutor|teach|education|coach|language|career/],
    ['Technology & digital', /web|app|digital|graphic|computer|laptop|software|tech|market|social|writ|edit|translat|virtual/],
    ['Transport & vehicles', /mechanic|driver|delivery|transport|vehicle|car |bike|auto|travel|tour|guide/],
    ['Family & pets', /child|baby|pet|dog|caregiver|babysit/],
    ['Business & professional', /legal|lawyer|bookkeep|tax|business|account|finance|consult/],
  ] as const;
  return (
    <div className="page wide"><PageHead title="All categories" back />
      <div className="stack">
        <p className="muted">Explore independent professionals and local businesses across India. Don't see your exact need? Search by the job you have in mind.</p>
        <div className="search"><Icon n="search" /><input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search services, e.g. wedding makeup" aria-label="Search categories" /></div>
        {loading ? <ListSkel /> : error ? <ErrorState error={error} retry={retry} /> : visible.length ? groups.map(([title, pattern]) => {
          const matches = visible.filter((c: any) => pattern.test(c.name.toLowerCase()));
          return matches.length ? <section key={title}><div className="section-head"><h2>{title}</h2><span className="small muted">{matches.length}</span></div><div className="list category-list">{matches.map((c: any) => (
            <Link key={c.id} to={'/search' + qs({ category: c.slug })} className="item"><span className="category-icon">{c.icon}</span><span className="grow bold">{c.name}</span><span className="muted small">{c.listing_count} services</span><Icon n="next" /></Link>))}
          </div></section> : null;
        }) : <Empty icon="🔎" title="No services found" text="Try a broader search to explore more of the marketplace." />}
      </div>
    </div>
  );
}

// ---------- search ----------
const FILTER_KEYS = ['maxDistance', 'minPrice', 'maxPrice', 'minRating', 'minExperience', 'verified', 'availableNow', 'emergency', 'pricing', 'mode', 'date'];
export function SearchPage() {
  const [sp, setSp] = useSearchParams(); const { loc } = useLoc(); const nav = useNavigate();
  const [filters, setFilters] = useState(false), [view, setView] = useState<'list' | 'map'>('list'), [cmp, setCmp] = useState<any[]>([]), [showCmp, setShowCmp] = useState(false);
  const params = Object.fromEntries(sp); const q = params.q || '';
  const { data: cats } = useAsync(() => api('/categories'));
  const { data, loading, error, retry } = useAsync(() => api('/search' + qs({ ...params, lat: loc.lat, lng: loc.lng })), [sp.toString(), loc.lat, loc.lng]);
  const set = (patch: Record<string, string | undefined>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }); };
  const active = FILTER_KEYS.filter((k) => params[k]).length;
  const catName = cats?.find((c: any) => c.slug === params.category);
  const toggleCmp = (r: any) => setCmp((c) => (c.some((x) => x.listing.id === r.listing.id) ? c.filter((x) => x.listing.id !== r.listing.id) : c.length < 3 ? [...c, r] : c));
  const pins = useMemo(() => (data?.results || []).map((r: any) => ({ id: r.listing.id, lat: r.provider.map.lat, lng: r.provider.map.lng, label: `${r.provider.name} · ${priceLabel(r.listing)}`, emoji: r.listing.category.icon, href: `/service/${r.listing.id}` })), [data]);

  return (
    <main className="page wide search-page stack">
      <div className="search-page-head"><p className="eyebrow">Explore the marketplace</p><h1>Find a service</h1><p className="small muted">Search by the job you need done, then compare local professionals.</p></div>
      <SearchBox initial={q} onSubmit={(v) => set({ q: v || undefined })} />
      <div className="row search-controls">
        <select className="input category-select" value={params.category || ''} onChange={(e) => set({ category: e.target.value || undefined })} aria-label="Filter by service category">
          <option value="">All services</option>{cats?.map((c: any) => <option key={c.id} value={c.slug}>{c.icon} {c.name}</option>)}
        </select>
        <button className="btn secondary sm" onClick={() => setFilters(true)}><Icon n="filter" /> Filters{active ? ` (${active})` : ''}</button>
        <select className="input" style={{ width: 'auto', minHeight: 34, height: 34, padding: '0 10px', fontSize: 13 }} value={params.sort || 'relevance'} onChange={(e) => set({ sort: e.target.value })} aria-label="Sort by">
          <option value="relevance">Best match</option><option value="distance">Nearest</option><option value="rating">Top rated</option><option value="price_low">Price: low to high</option><option value="price_high">Price: high to low</option>
        </select>
        <div style={{ width: 130 }}><Seg value={view} onChange={setView} options={[['list', 'List'], ['map', 'Map']]} /></div>
      </div>
      {(q || catName) && <p className="small muted">{loading ? 'Searching…' : `${data?.total ?? 0} result${data?.total === 1 ? '' : 's'}`}{q && <> for “{q}”</>}{catName && <> in {catName.name}</>}</p>}
      {loading ? <ListSkel /> : error ? <ErrorState error={error} retry={retry} /> : !data.results.length ? (
        <Empty icon="🧐" title="No matching providers" text="Try fewer filters, a broader search, or a different area." action={<button className="btn secondary" onClick={() => nav('/search')}>Clear search</button>} />
      ) : view === 'map' ? (
        <Suspense fallback={<MapLoader tall />}><MapView tall center={[loc.lat, loc.lng]} me={[loc.lat, loc.lng]} pins={pins} onPin={(p) => p.href && nav(p.href)} /></Suspense>
      ) : (
        <div className="stack-s">{data.results.map((r: any) => (
          <div key={r.listing.id} className="surface res">
            <Link to={`/service/${r.listing.id}`} className="row top grow" style={{ minWidth: 0 }}>
              <Avatar name={r.provider.name} src={r.provider.avatar} />
              <div className="grow stack-s" style={{ minWidth: 0 }}>
                <div className="row between top"><div className="bold">{r.listing.title}</div><div className="price" style={{ whiteSpace: 'nowrap' }}>{priceLabel(r.listing)}</div></div>
                <div className="small muted">{r.provider.name} · {r.listing.category.icon} {r.listing.category.name}</div>
                <div className="row wrap small" style={{ gap: 8 }}><Stars rating={r.provider.rating} count={r.provider.review_count} />
                  {r.provider.distance_km != null && <span className="muted">{r.provider.distance_km} km</span>}<span className="muted">{r.provider.experience_years} yrs</span>
                  <Verified v={r.provider.verification} />{r.provider.is_open_now && <Badge cls="ok">Available now</Badge>}{r.listing.emergency && <Badge cls="bad">Emergency</Badge>}{r.listing.location_type !== 'home_visit' && <Badge cls="info">Remote</Badge>}</div>
              </div>
            </Link>
            <label className="row small" style={{ alignSelf: 'flex-start', cursor: 'pointer' }}><input type="checkbox" checked={cmp.some((x) => x.listing.id === r.listing.id)} onChange={() => toggleCmp(r)} aria-label={`Compare ${r.provider.name}`} />Compare</label>
          </div>))}
        </div>)}
      {cmp.length > 0 && <div style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(var(--nav-h) + 8px)', zIndex: 30, display: 'flex', justifyContent: 'center' }}>
        <button className="btn" style={{ boxShadow: 'var(--shadow)' }} onClick={() => setShowCmp(true)} disabled={cmp.length < 2}>{cmp.length < 2 ? 'Pick one more to compare' : `Compare ${cmp.length} providers`}</button></div>}
      {showCmp && <CompareSheet items={cmp} onClose={() => setShowCmp(false)} />}
      {filters && <FilterSheet params={params} onApply={(p) => { const n = new URLSearchParams(sp); FILTER_KEYS.forEach((k) => n.delete(k)); Object.entries(p).forEach(([k, v]) => v && n.set(k, v)); setSp(n, { replace: true }); setFilters(false); }} onClose={() => setFilters(false)} />}
    </main>
  );
}

function CompareSheet({ items, onClose }: { items: any[]; onClose: () => void }) {
  const rows: [string, (r: any) => any][] = [['Price', (r) => priceLabel(r.listing)], ['Rating', (r) => (r.provider.rating ? `${r.provider.rating} (${r.provider.review_count})` : 'New')], ['Distance', (r) => (r.provider.distance_km != null ? r.provider.distance_km + ' km' : '—')],
    ['Experience', (r) => r.provider.experience_years + ' yrs'], ['Jobs done', (r) => r.provider.jobs], ['Verified', (r) => (r.provider.verification === 'verified' ? 'Yes' : 'No')], ['Available now', (r) => (r.provider.is_open_now ? 'Yes' : 'No')], ['Emergency', (r) => (r.listing.emergency ? 'Yes' : 'No')]];
  return (
    <Sheet title="Compare providers" onClose={onClose}>
      <div className="table-wrap"><table><thead><tr><th />{items.map((r) => <th key={r.listing.id}>{r.provider.name}</th>)}</tr></thead>
        <tbody>{rows.map(([l, f]) => <tr key={l}><td className="muted">{l}</td>{items.map((r) => <td key={r.listing.id} className="bold">{f(r)}</td>)}</tr>)}
          <tr><td /> {items.map((r) => <td key={r.listing.id}><Link to={`/service/${r.listing.id}`} className="btn sm">View</Link></td>)}</tr></tbody></table></div>
    </Sheet>
  );
}

function FilterSheet({ params, onApply, onClose }: { params: Record<string, string>; onApply: (p: Record<string, string | undefined>) => void; onClose: () => void }) {
  const [f, setF] = useState<Record<string, string | undefined>>(Object.fromEntries(FILTER_KEYS.map((k) => [k, params[k]])));
  const u = (k: string, v: string | undefined) => setF((x) => ({ ...x, [k]: v })); const tog = (k: string) => u(k, f[k] ? undefined : '1');
  const Chips = ({ k, opts }: { k: string; opts: [string, string][] }) => <div className="row wrap">{opts.map(([v, l]) => <button type="button" key={v} className={'chip' + (f[k] === v ? ' on' : '')} onClick={() => u(k, f[k] === v ? undefined : v)}>{l}</button>)}</div>;
  return (
    <Sheet title="Filters" onClose={onClose}>
      <div className="stack">
        <Field label="Distance"><Chips k="maxDistance" opts={[['3', '3 km'], ['5', '5 km'], ['10', '10 km'], ['20', '20 km']]} /></Field>
        <div className="grid c2"><Field label="Min price (₹)"><input className="input" type="number" min="0" inputMode="numeric" value={f.minPrice || ''} onChange={(e) => u('minPrice', e.target.value || undefined)} /></Field>
          <Field label="Max price (₹)"><input className="input" type="number" min="0" inputMode="numeric" value={f.maxPrice || ''} onChange={(e) => u('maxPrice', e.target.value || undefined)} /></Field></div>
        <Field label="Rating"><Chips k="minRating" opts={[['3', '3★ +'], ['4', '4★ +'], ['4.5', '4.5★ +']]} /></Field>
        <Field label="Experience"><Chips k="minExperience" opts={[['2', '2+ yrs'], ['5', '5+ yrs'], ['10', '10+ yrs']]} /></Field>
        <Field label="Service type"><Chips k="pricing" opts={[['fixed', 'Fixed price'], ['hourly', 'Hourly'], ['quote', 'Quotation']]} /></Field>
        <Field label="Where"><Chips k="mode" opts={[['home', 'Home visit'], ['remote', 'Remote']]} /></Field>
        <Field label="Available on"><input className="input" type="date" min={new Date().toISOString().slice(0, 10)} value={f.date || ''} onChange={(e) => u('date', e.target.value || undefined)} /></Field>
        <div className="stack-s">
          {([['verified', 'Verified providers only'], ['availableNow', 'Available now'], ['emergency', 'Emergency service']] as const).map(([k, l]) => (
            <div key={k} className="row between"><span>{l}</span><label className="switch"><input type="checkbox" role="switch" checked={!!f[k]} onChange={() => tog(k)} aria-label={l} /><i /></label></div>))}
        </div>
        <div className="row"><button className="btn secondary grow" onClick={() => onApply({})}>Clear all</button><button className="btn grow" onClick={() => onApply(f)}>Apply</button></div>
      </div>
    </Sheet>
  );
}

// ---------- provider profile ----------
export function ProviderProfile() {
  const { id } = useParams(); const { loc } = useLoc(); const { user } = useAuth(); const nav = useNavigate(); const toast = useToast(); const needLogin = useRequireLogin();
  const { data: p, loading, error, retry, reload } = useAsync(() => api(`/providers/${id}` + qs({ lat: loc.lat, lng: loc.lng })), [id, user?.id]);
  const { run, busy } = useAction(); const [report, setReport] = useState(false);
  if (loading) return <div className="page stack"><Skel h={90} /><Skel h={200} /></div>;
  if (error || !p) return <div className="page"><ErrorState error={error || 'Not found'} retry={retry} /></div>;
  const mine = user?.id === p.id;
  const message = () => needLogin(async () => { const c = await run('msg', () => api('/conversations', { body: { provider_id: p.id } })); if (c) nav(`/chat/${c.id}`); });
  const save = () => needLogin(async () => { await run('fav', () => api(`/favorites/${p.id}`, { method: 'POST' })); reload(); });
  return (
    <div className="page split">
      <div className="stack-l">
        <PageHead title="" back />
        <div className="row top" style={{ marginTop: -48 }}>
          <Avatar name={p.name} src={p.avatar} size="lg" />
          <div className="grow stack-s" style={{ paddingTop: 36 }}>
            <h1>{p.name}</h1><div className="muted">{p.headline}</div>
            <div className="row wrap" style={{ gap: 8 }}><Stars rating={p.rating} count={p.review_count} /><Verified v={p.verification} />{p.is_open_now ? <Badge cls="ok">Available now</Badge> : <Badge>Currently unavailable</Badge>}</div>
          </div>
        </div>
        <div className="grid c3 surface"><div className="stat"><b>{p.jobs}</b><span>Jobs done</span></div><div className="stat"><b>{p.experience_years}y</b><span>Experience</span></div><div className="stat"><b>{p.distance_km != null ? p.distance_km + ' km' : '—'}</b><span>Away</span></div></div>
        {!mine && <div className="row"><button className="btn secondary grow" onClick={message} disabled={busy === 'msg'}><Icon n="chat" /> Message</button>
          <button className="btn secondary" onClick={save} aria-pressed={p.is_favorite} aria-label={p.is_favorite ? 'Remove from saved' : 'Save provider'} style={p.is_favorite ? { color: 'var(--accent)' } : {}}><Icon n="heart" fill={p.is_favorite} /></button>
          <button className="btn secondary" onClick={() => needLogin(() => setReport(true))} aria-label="Report"><Icon n="shield" /></button></div>}
        {p.bio && <section className="stack-s"><h2>About</h2><p>{p.bio}</p>{p.skills.length > 0 && <div className="row wrap">{p.skills.map((s: string) => <span key={s} className="chip" style={{ cursor: 'default' }}>{s}</span>)}</div>}</section>}
        <section className="stack-s" id="services"><h2>Services & pricing</h2>
          {p.listings.length ? <div className="list">{p.listings.map((l: any) => (
            <div key={l.id} className="item static" style={{ alignItems: 'flex-start' }}>
              <Link to={`/service/${l.id}`} className="grow stack-s"><div className="bold">{l.title}</div><div className="small muted">{l.description.slice(0, 110)}{l.description.length > 110 ? '…' : ''}</div>
                <div className="row wrap" style={{ gap: 6 }}>{l.duration_min && <Badge>~{l.duration_min >= 60 ? Math.round(l.duration_min / 6) / 10 + ' hr' : l.duration_min + ' min'}</Badge>}{l.emergency ? <Badge cls="bad">Emergency</Badge> : null}{l.location_type !== 'home_visit' && <Badge cls="info">Remote</Badge>}</div></Link>
              <div className="stack-s" style={{ textAlign: 'right' }}><div className="price">{priceLabel(l)}</div>{!mine && <button className="btn sm" onClick={() => needLogin(() => nav(`/book/${l.id}`))}>Book</button>}</div>
            </div>))}</div> : <p className="muted">No active services right now.</p>}</section>
        {p.portfolio.length > 0 && <section className="stack-s"><h2>Portfolio</h2><div className="photos">{p.portfolio.map((x: any) => <img key={x.id} src={assetUrl(x.url)} alt={x.caption || 'Portfolio'} loading="lazy" />)}</div></section>}
        <section className="stack-s"><h2>Reviews</h2>
          {p.reviews.length ? <div className="list">{p.reviews.map((r: any) => (
            <div key={r.id} className="item static" style={{ display: 'block' }}><div className="row between"><span className="bold">{r.customer}</span><Stars rating={r.rating} /></div>
              {r.comment && <p style={{ marginTop: 6 }}>{r.comment}</p>}{r.reply && <p className="small muted" style={{ marginTop: 8, paddingLeft: 12, borderLeft: '2px solid var(--line)' }}><b>Reply:</b> {r.reply}</p>}</div>))}</div>
            : <p className="muted">No reviews yet. Reviews come only from customers who completed a booking.</p>}</section>
      </div>
      <aside className="stack">
        <section className="stack-s"><h2>Service area</h2>
          <Suspense fallback={<MapLoader />}><MapView center={[p.map.lat, p.map.lng]} pins={[{ id: p.id, lat: p.map.lat, lng: p.map.lng, label: p.city }]} radiusKm={p.radius_km} /></Suspense>
          <p className="small muted">{p.city} · serves within {p.radius_km} km. The exact address is never shown.</p>
          <div className="row wrap">{p.home_visit ? <Badge>Home visits</Badge> : null}{p.remote ? <Badge cls="info">Remote</Badge> : null}{p.emergency ? <Badge cls="bad">Emergency</Badge> : null}</div></section>
        <section className="stack-s"><h2>Working hours</h2><dl className="kv">{p.hours.map((h: any) => <><dt key={'a' + h.weekday}>{DAYS[h.weekday]}</dt><dd key={'b' + h.weekday}>{h.start_time} – {h.end_time}</dd></>)}</dl></section>
      </aside>
      {report && <Prompt title={`Report ${p.name}`} label="What happened?" placeholder="Describe the problem (min 10 characters)" cta="Send report" danger onClose={() => setReport(false)}
        onSubmit={async (v) => { const r = await run('rep', () => api('/reports', { body: { target_type: 'user', target_id: p.id, reason: v } }), 'Report sent. Our team will review it.'); if (r) setReport(false); }} />}
    </div>
  );
}

// ---------- service details ----------
export function ServiceDetails() {
  const { id } = useParams(); const { loc } = useLoc(); const { user } = useAuth(); const nav = useNavigate(); const needLogin = useRequireLogin(); const { run } = useAction();
  const { data: l, loading, error, retry } = useAsync(() => api(`/listings/${id}` + qs({ lat: loc.lat, lng: loc.lng })), [id]);
  const [report, setReport] = useState(false);
  if (loading) return <div className="page stack"><Skel h={160} /><Skel h={100} /></div>;
  if (error || !l) return <div className="page"><ErrorState error={error || 'Not found'} retry={retry} /></div>;
  const mine = user?.id === l.provider_id, p = l.provider;
  const message = () => needLogin(async () => { const c = await run('m', () => api('/conversations', { body: { provider_id: p.id } })); if (c) nav(`/chat/${c.id}`); });
  return (
    <div className="page split">
      <div className="stack-l">
        <PageHead title="Service details" back />
        {l.photos.length > 0 && <div className="photos">{l.photos.map((u: string) => <img key={u} src={assetUrl(u)} alt="" />)}</div>}
        <div className="stack-s"><Badge cls="accent">{l.icon} {l.category}</Badge><h1>{l.title}</h1>
          <div className="row wrap" style={{ gap: 8 }}>{l.emergency ? <Badge cls="bad">Emergency available</Badge> : null}<Badge>{l.location_type === 'home_visit' ? 'Home visit' : l.location_type === 'remote' ? 'Remote' : 'Home visit or remote'}</Badge>{l.duration_min && <Badge>~{l.duration_min >= 60 ? l.duration_min / 60 + ' hr' : l.duration_min + ' min'}</Badge>}</div></div>
        <section className="stack-s"><h2>About this service</h2><p style={{ whiteSpace: 'pre-wrap' }}>{l.description}</p></section>
        {l.requirements && <section className="stack-s"><h2>What you need to provide</h2><p>{l.requirements}</p></section>}
        <section className="stack-s"><h2>Provider</h2>
          <Link to={`/p/${p.id}`} className="surface pad row"><Avatar name={p.name} src={p.avatar} /><div className="grow"><div className="bold">{p.name}</div><div className="small muted">{p.headline}</div><Stars rating={p.rating} count={p.review_count} /></div><Icon n="back" /></Link></section>
        <button className="link small" onClick={() => needLogin(() => setReport(true))}>Report this listing</button>
      </div>
      <aside className="surface pad stack sticky-side">
        <div><div className="small muted">{l.pricing_model === 'quote' ? 'Price' : l.pricing_model === 'hourly' ? 'Hourly rate' : 'Fixed price'}</div><div style={{ fontSize: 26, fontWeight: 700 }}>{l.pricing_model === 'quote' ? 'Custom quote' : priceLabel(l)}</div>
          {l.pricing_model === 'quote' && <p className="small muted">Describe the job and the provider sends a quotation. You only pay what you agree.</p>}</div>
        {mine ? <Link to={`/provider/listings/${l.id}/edit`} className="btn secondary block">Edit your listing</Link> : <>
          <button className="btn block" onClick={() => needLogin(() => nav(`/book/${l.id}`))}>{l.pricing_model === 'quote' ? 'Request a quotation' : 'Book now'}</button>
          <button className="btn secondary block" onClick={message}><Icon n="chat" /> Message first</button></>}
        <p className="tiny muted">Pay after the job is done. Cancel free before the provider is on the way.</p>
      </aside>
      {report && <Prompt title="Report listing" label="What's wrong with it?" placeholder="Describe the problem (min 10 characters)" cta="Send report" danger onClose={() => setReport(false)}
        onSubmit={async (v) => { const r = await run('r', () => api('/reports', { body: { target_type: 'listing', target_id: l.id, reason: v } }), 'Thanks, we will review this listing.'); if (r) setReport(false); }} />}
    </div>
  );
}

// ---------- saved ----------
export function SavedPage() {
  const { data, loading, error, retry } = useAsync(async () => {
    const ids: number[] = await api('/favorites'); const { lat, lng } = JSON.parse(localStorage.getItem('kaam.loc') || '{}');
    return Promise.all(ids.map((i) => api(`/providers/${i}` + qs({ lat, lng }))));
  });
  return (
    <div className="page"><PageHead title="Saved providers" back="/settings" />
      {loading ? <ListSkel n={3} /> : error ? <ErrorState error={error} retry={retry} /> : !data?.length ? <Empty icon="💛" title="Nothing saved yet" text="Tap the heart on a provider's profile to keep them here." action={<Link className="btn" to="/home">Explore providers</Link>} /> : (
        <div className="list">{data.map((p: any) => <Link key={p.id} to={`/p/${p.id}`} className="item"><Avatar name={p.name} src={p.avatar} /><div className="grow"><div className="bold">{p.name}</div><div className="small muted">{p.headline}</div></div><Stars rating={p.rating} /></Link>)}</div>)}
    </div>
  );
}
