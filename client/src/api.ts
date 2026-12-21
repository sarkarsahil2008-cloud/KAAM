const TOKEN = 'kaam.token';
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const responseCache = new Map<string, { data: unknown; expiresAt: number }>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const volatilePath = /^\/(auth|me|notifications|conversations|bookings|transactions|admin|provider\/(dashboard|calendar|earnings))(?=\/|$)/;
let cacheGeneration = 0;

export const clearApiCache = () => {
  cacheGeneration++;
  responseCache.clear();
  inFlightRequests.clear();
};

export const apiUrl = (path: string) => `${API_BASE_URL}/api${path}`;
export const assetUrl = (path?: string | null) => {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  return API_BASE_URL ? `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}` : path;
};
export const getToken = () => localStorage.getItem(TOKEN);
export const setToken = (t: string | null) => {
  if (getToken() !== t) clearApiCache();
  if (t) localStorage.setItem(TOKEN, t);
  else localStorage.removeItem(TOKEN);
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken();
  const method = (opts.method || (opts.body !== undefined ? 'POST' : 'GET')).toUpperCase();
  const endpoint = path.split('?')[0];
  const cacheable = method === 'GET' && !volatilePath.test(endpoint);
  const cacheKey = `${token || 'anonymous'}:${path}`;

  if (method !== 'GET') clearApiCache();
  if (cacheable) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.data as T;
    if (cached) responseCache.delete(cacheKey);
    const pending = inFlightRequests.get(cacheKey);
    if (pending) return pending as Promise<T>;
  }

  const generation = cacheGeneration;
  const request = (async () => {
    let res: Response;
    try {
      res = await fetch(apiUrl(path), {
        method,
        headers: { ...(opts.body !== undefined && { 'Content-Type': 'application/json' }), ...(token && { Authorization: 'Bearer ' + token }) },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
    } catch {
      throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      if (res.status === 401 && token) window.dispatchEvent(new Event('kaam:logout'));
      throw new ApiError(res.status, data?.error || 'Something went wrong');
    }
    if (method !== 'GET') clearApiCache();
    return data as T;
  })();

  if (!cacheable) return request;
  inFlightRequests.set(cacheKey, request);
  try {
    const data = await request;
    if (generation === cacheGeneration) {
      const ttl = endpoint === '/categories' ? 300_000 : 8_000;
      responseCache.set(cacheKey, { data, expiresAt: Date.now() + ttl });
      if (responseCache.size > 80) responseCache.delete(responseCache.keys().next().value!);
    }
    return data;
  } finally {
    if (inFlightRequests.get(cacheKey) === request) inFlightRequests.delete(cacheKey);
  }
}

export async function upload(file: File, options: { privateAsset?: boolean; verificationDocument?: boolean } = {}): Promise<{ url: string; previewUrl?: string }> {
  const fd = new FormData(); fd.append('file', file);
  if (options.privateAsset) fd.append('visibility', 'private');
  if (options.verificationDocument) fd.append('purpose', 'verification');
  const res = await fetch(apiUrl('/upload'), { method: 'POST', headers: { Authorization: 'Bearer ' + getToken() }, body: fd });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error || 'Upload failed');
  return data;
}

export const qs = (o: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, v === true ? '1' : String(v));
  const s = p.toString(); return s ? '?' + s : '';
};

// ---- formatting ----
export const inr = (n: number | null | undefined) => (n == null ? '—' : '₹' + Math.round(n).toLocaleString('en-IN'));
export const priceLabel = (l: { pricing_model: string; price: number | null }) =>
  l.pricing_model === 'quote' ? 'Quote on request' : l.pricing_model === 'hourly' ? `${inr(l.price)}/hr` : inr(l.price);
const d = (s: string) => new Date(s.includes('T') || s.includes(' ') ? s.replace(' ', 'T') : s + 'T00:00');
export const fmtDate = (s: string) => d(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtTime = (s: string) => d(s).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
export const fmtDateTime = (s: string) => `${fmtDate(s)}, ${fmtTime(s)}`;
export const ago = (s: string) => {
  const t = new Date(s.replace(' ', 'T') + (s.includes('T') ? '' : 'Z')).getTime(), m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return `${m}m ago`; if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};
export const todayStr = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };
export const ymd = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'warn' }, accepted: { label: 'Accepted', cls: 'info' }, quotation_sent: { label: 'Quotation sent', cls: 'info' },
  confirmed: { label: 'Confirmed', cls: 'accent' }, en_route: { label: 'Provider en route', cls: 'accent' }, in_progress: { label: 'In progress', cls: 'accent' },
  completed: { label: 'Completed', cls: 'ok' }, cancelled: { label: 'Cancelled', cls: '' }, disputed: { label: 'Disputed', cls: 'bad' },
};
