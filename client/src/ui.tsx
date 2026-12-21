import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, STATUS, upload, assetUrl } from './api';
import { useToast } from './ctx';

// ---------- icons (stroke, 24px) ----------
const P: Record<string, string> = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3', list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  chat: 'M21 12a8 8 0 01-11.5 7.2L3 21l1.8-6.5A8 8 0 1121 12z', user: 'M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z', bell: 'M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0',
  heart: 'M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 000-7.8z', pin: 'M12 22s8-6.5 8-12a8 8 0 10-16 0c0 5.5 8 12 8 12zM12 13a3 3 0 100-6 3 3 0 000 6z',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z', check: 'M20 6L9 17l-5-5', x: 'M18 6L6 18M6 6l12 12', plus: 'M12 5v14M5 12h14', back: 'M15 18l-6-6 6-6',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z', img: 'M21 15l-5-5L5 21M3 3h18v18H3zM8.5 10a1.5 1.5 0 100-3 1.5 1.5 0 000 3z', cal: 'M3 4h18v18H3zM16 2v4M8 2v4M3 10h18', rupee: 'M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 000-10',
  briefcase: 'M3 7h18v13H3zM8 7V4h8v3', grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z', shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', moon: 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z',
  sun: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4', help: 'M12 22a10 10 0 100-20 10 10 0 000 20zM9.1 9a3 3 0 015.8 1c0 2-3 3-3 3M12 17h.01',
  next: 'M5 12h14M13 6l6 6-6 6',
  filter: 'M22 3H2l8 9.5V19l4 2v-8.5z', edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z', trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6', logout: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
  nav: 'M3 11l19-9-9 19-2-8z', phone: 'M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.7 2z',
};
export const Icon = ({ n, fill }: { n: string; fill?: boolean }) => (
  <svg viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
);

// ---------- atoms ----------
export const Avatar = ({ name, src, size = '' }: { name: string; src?: string | null; size?: '' | 'lg' | 'sm' }) =>
  src ? <img className={`avatar ${size}`} src={assetUrl(src)} alt="" loading="lazy" decoding="async" /> : <span className={`avatar ${size}`} aria-hidden="true">{name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>;
export const Stars = ({ rating, count }: { rating: number | null; count?: number }) =>
  rating == null ? <span className="badge">New</span> : <span className="stars"><Icon n="star" fill />{rating.toFixed(1)}{count != null && <span className="muted" style={{ fontWeight: 400 }}>({count})</span>}</span>;
export const Badge = ({ children, cls = '' }: { children: ReactNode; cls?: string }) => <span className={'badge ' + cls}>{children}</span>;
export const StatusBadge = ({ status, label }: { status: string; label?: string }) => <Badge cls={STATUS[status]?.cls}>{label || STATUS[status]?.label || status}</Badge>;
export const Verified = ({ v }: { v: string }) => v === 'verified' ? <Badge cls="ok"><Icon n="check" /> Verified</Badge> : null;

export const Spinner = () => <span className="spin" role="status" aria-label="Loading" />;
export function Btn({ loading, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return <button {...p} className={'btn ' + (p.className || '')} disabled={p.disabled || loading}>{loading && <Spinner />}{children}</button>;
}
export const Switch = ({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) => (
  <label className="switch"><input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} /><i /></label>
);
export const Seg = <T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) => (
  <div className="seg" role="tablist">{options.map(([v, l]) => <button key={v} type="button" className={v === value ? 'on' : ''} onClick={() => onChange(v)} role="tab" aria-selected={v === value}>{l}</button>)}</div>
);
export const Field = ({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) => (
  <label className="field"><span>{label}</span>{children}{error ? <div className="err" role="alert">{error}</div> : hint && <div className="hint">{hint}</div>}</label>
);

export const Empty = ({ icon = '🔍', title, text, action }: { icon?: string; title: string; text?: string; action?: ReactNode }) => (
  <div className="empty"><div className="big">{icon}</div><b>{title}</b>{text && <p>{text}</p>}{action && <div style={{ marginTop: 16 }}>{action}</div>}</div>
);
export const ErrorState = ({ error, retry }: { error: string; retry?: () => void }) => (
  <Empty icon="⚠️" title="Couldn't load this" text={error} action={retry && <button className="btn secondary" onClick={retry}>Try again</button>} />
);
export const Skel = ({ h = 16, w = '100%', r }: { h?: number; w?: number | string; r?: number }) => <div className="skeleton" style={{ height: h, width: w, borderRadius: r }} />;
export const ListSkel = ({ n = 4 }: { n?: number }) => <div className="stack-s">{Array.from({ length: n }, (_, i) => <div key={i} className="surface pad row"><Skel h={44} w={44} r={22} /><div className="grow stack-s"><Skel w="60%" /><Skel w="35%" h={12} /></div></div>)}</div>;

// ---------- data hook ----------
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [state, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const fnRef = useRef(fn); fnRef.current = fn;
  const load = useCallback((quiet = false) => {
    if (!quiet) set((s) => ({ ...s, loading: true, error: undefined }));
    return fnRef.current().then((data) => set({ data, loading: false }), (e) => set((s) => ({ ...s, loading: false, error: e instanceof ApiError ? e.message : 'Something went wrong' })));
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, deps);
  useEffect(() => {
    const refresh = (event: Event) => {
      const { tasks } = (event as CustomEvent<{ tasks: Promise<unknown>[] }>).detail;
      tasks.push(load(true));
    };
    window.addEventListener('kaam:refresh', refresh);
    return () => window.removeEventListener('kaam:refresh', refresh);
  }, [load]);
  return { ...state, reload: () => load(true), retry: () => load(false), setData: (data: T) => set({ data, loading: false }) };
}

// Run a mutation with toast feedback
export function useAction() {
  const toast = useToast(); const [busy, setBusy] = useState<string | null>(null);
  const run = async <T,>(key: string, fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
    setBusy(key);
    try { const r = await fn(); if (ok) toast(ok); return r; }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Something went wrong', true); }
    finally { setBusy(null); }
  };
  return { run, busy };
}

// ---------- sheet ----------
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k); document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between" style={{ marginBottom: 14 }}><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon n="x" /></button></div>
        {children}
      </div>
    </div>
  );
}

// Confirmation / reason prompt
export function Prompt({ title, label, placeholder, cta, danger, required = true, onSubmit, onClose, children }: {
  title: string; label?: string; placeholder?: string; cta: string; danger?: boolean; required?: boolean; onSubmit: (v: string) => Promise<unknown> | void; onClose: () => void; children?: ReactNode;
}) {
  const [v, setV] = useState(''), [busy, setBusy] = useState(false);
  return (
    <Sheet title={title} onClose={onClose}>
      <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await onSubmit(v); } finally { setBusy(false); } }}>
        {children}
        {label && <Field label={label}><textarea className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} required={required} autoFocus /></Field>}
        <div className="row"><button type="button" className="btn secondary grow" onClick={onClose}>Back</button><Btn className={'grow ' + (danger ? 'danger' : '')} loading={busy}>{cta}</Btn></div>
      </form>
    </Sheet>
  );
}

// ---------- image picker ----------
export function ImagePicker({ value, onChange, max = 5, label = 'Add photo', privateUpload = false, privateDocument = false }: { value: string[]; onChange: (v: string[]) => void; max?: number; label?: string; privateUpload?: boolean; privateDocument?: boolean }) {
  const toast = useToast(); const [busy, setBusy] = useState(false); const [previews, setPreviews] = useState<Record<string, string>>({}); const ref = useRef<HTMLInputElement>(null);
  const pick = async (files: FileList | null) => {
    if (!files?.length) return; setBusy(true);
    try {
      const uploaded: { url: string; previewUrl?: string }[] = [];
      for (const f of Array.from(files).slice(0, max - value.length)) uploaded.push(await upload(f, { privateAsset: privateUpload || privateDocument, verificationDocument: privateDocument }));
      setPreviews((current) => ({ ...current, ...Object.fromEntries(uploaded.flatMap((asset) => asset.previewUrl ? [[asset.url, asset.previewUrl]] : [])) }));
      onChange([...value, ...uploaded.map((asset) => asset.url)]);
    }
    catch (e) { toast(e instanceof Error ? e.message : 'Upload failed', true); } finally { setBusy(false); if (ref.current) ref.current.value = ''; }
  };
  return (
    <div className="thumbs">
      {value.map((u) => <div key={u} style={{ position: 'relative' }}><img className="thumb" src={previews[u] || assetUrl(u)} alt="" /><button type="button" aria-label="Remove photo" onClick={() => onChange(value.filter((x) => x !== u))} className="icon-btn" style={{ position: 'absolute', top: -10, right: -10, width: 26, height: 26, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 13 }}><Icon n="x" /></button></div>)}
      {value.length < max && <button type="button" className="btn secondary sm" style={{ height: 64 }} onClick={() => ref.current?.click()} disabled={busy}>{busy ? <Spinner /> : <><Icon n="img" /> {label}</>}</button>}
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onChange={(e) => pick(e.target.files)} />
    </div>
  );
}

// ---------- back header ----------
export const PageHead = ({ title, back, action }: { title: string; back?: string | boolean; action?: ReactNode }) => (
  <div className="row" style={{ marginBottom: 16 }}>
    {back && <Link to={typeof back === 'string' ? back : '#'} onClick={(e) => { if (back === true) { e.preventDefault(); history.back(); } }} className="icon-btn" aria-label="Back" style={{ marginLeft: -8 }}><Icon n="back" /></Link>}
    <h1 className="grow">{title}</h1>{action}
  </div>
);

export { api };
