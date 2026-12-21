import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { api, apiUrl, getToken, setToken } from './api';
import { AREAS } from './india';

// ---------- theme ----------
type Theme = 'light' | 'dark' | 'system';
const ThemeCtx = createContext<{ theme: Theme; setTheme: (t: Theme) => void }>({ theme: 'system', setTheme: () => {} });
export const useTheme = () => useContext(ThemeCtx);
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('kaam.theme') as Theme) || 'system');
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#000000' : '#f4f6fb');
      if (Capacitor.isNativePlatform()) {
        void StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch((error: unknown) => {
          console.error('Unable to update native status bar style', error);
        });
      }
    };
    apply(); localStorage.setItem('kaam.theme', theme);
    mq.addEventListener('change', apply); return () => mq.removeEventListener('change', apply);
  }, [theme]);
  return <ThemeCtx.Provider value={{ theme, setTheme }}>{children}</ThemeCtx.Provider>;
}

// ---------- toast ----------
const ToastCtx = createContext<(msg: string, err?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; err?: boolean }[]>([]);
  const push = useCallback((msg: string, err?: boolean) => {
    const id = Date.now() + Math.random(); setItems((x) => [...x, { id, msg, err }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 3800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">{items.map((i) => <div key={i.id} className={'toast' + (i.err ? ' err' : '')}>{i.msg}</div>)}</div>
    </ToastCtx.Provider>
  );
}

// ---------- auth + realtime ----------
export interface User { id: number; name: string; email: string; phone: string | null; role: 'user' | 'admin'; avatar: string | null; is_provider: number; status: string }
type Mode = 'customer' | 'provider';
interface AuthState {
  user: User | null; loading: boolean; mode: Mode; setMode: (m: Mode) => void; unread: number; unreadMsgs: number;
  login: (email: string, password: string) => Promise<void>; register: (b: Record<string, string>) => Promise<void>; logout: () => void; refresh: () => Promise<void>;
  refreshCounts: () => void;
}
const AuthCtx = createContext<AuthState>(null as unknown as AuthState);
export const useAuth = () => useContext(AuthCtx);

type Listener = (data: any) => void;
const listeners = new Map<string, Set<Listener>>();
export const useEvent = (type: string, cb: Listener) => {
  const ref = useRef(cb); ref.current = cb;
  useEffect(() => {
    const fn: Listener = (d) => ref.current(d);
    (listeners.get(type) || listeners.set(type, new Set()).get(type)!).add(fn);
    return () => { listeners.get(type)?.delete(fn); };
  }, [type]);
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!getToken());
  const [mode, setModeState] = useState<Mode>(() => (localStorage.getItem('kaam.mode') as Mode) || 'customer');
  const [unread, setUnread] = useState(0), [unreadMsgs, setUnreadMsgs] = useState(0);
  const toast = useToast();

  const setMode = (m: Mode) => { setModeState(m); localStorage.setItem('kaam.mode', m); };
  const refresh = useCallback(async () => { try { setUser(await api('/me')); } catch { setUser(null); setToken(null); } }, []);
  const refreshCounts = useCallback(() => {
    if (!getToken()) return;
    api('/notifications').then((n) => setUnread(n.unread)).catch(() => {});
    api('/conversations').then((c: any[]) => setUnreadMsgs(c.reduce((a, x) => a + x.unread, 0))).catch(() => {});
  }, []);

  useEffect(() => { if (getToken()) refresh().finally(() => setLoading(false)); }, [refresh]);
  useEffect(() => { const f = () => { setUser(null); setToken(null); }; window.addEventListener('kaam:logout', f); return () => window.removeEventListener('kaam:logout', f); }, []);
  useEffect(() => { if (user && !user.is_provider && mode === 'provider') setMode('customer'); }, [user, mode]);

  // Server-sent events: notifications, new messages, read receipts
  useEffect(() => {
    if (!user) { setUnread(0); setUnreadMsgs(0); return; }
    refreshCounts();
    const es = new EventSource(apiUrl('/stream?token=' + encodeURIComponent(getToken() || '')));
    for (const t of ['notification', 'message', 'read']) es.addEventListener(t, (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      listeners.get(t)?.forEach((f) => f(data));
      if (t === 'notification') toast(data.title);
      refreshCounts();
    });
    return () => es.close();
  }, [user?.id, refreshCounts, toast]);

  const start = async (path: string, body: object) => {
    const r = await api(path, { body }); setToken(r.token); setUser(r.user);
    if (r.user.role === 'admin') setMode('customer');
  };
  const value: AuthState = {
    user, loading, mode, setMode, unread, unreadMsgs, refresh, refreshCounts,
    login: (email, password) => start('/auth/login', { email, password }),
    register: (b) => start('/auth/register', b),
    logout: () => { setToken(null); setUser(null); setMode('customer'); },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

// ---------- location ----------
export interface Loc { lat: number; lng: number; label: string; state?: string }
export { AREAS };
const LocCtx = createContext<{ loc: Loc; setLoc: (l: Loc) => void; detect: () => Promise<void>; detecting: boolean }>(null as any);
export const useLoc = () => useContext(LocCtx);
export function LocationProvider({ children }: { children: ReactNode }) {
  const [loc, setLocState] = useState<Loc>(() => { try { return JSON.parse(localStorage.getItem('kaam.loc') || '') || AREAS[0]; } catch { return AREAS[0]; } });
  const [detecting, setDetecting] = useState(false);
  const toast = useToast();
  const setLoc = (l: Loc) => { setLocState(l); localStorage.setItem('kaam.loc', JSON.stringify(l)); };
  const detect = () => new Promise<void>((ok) => {
    if (!navigator.geolocation) { toast('Location is not supported on this device', true); return ok(); }
    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setLoc({ lat: p.coords.latitude, lng: p.coords.longitude, label: 'Current location' }); setDetecting(false); ok(); },
      () => { toast('Could not get your location. Pick an area instead.', true); setDetecting(false); ok(); },
      { timeout: 8000, maximumAge: 60000 },
    );
  });
  return <LocCtx.Provider value={{ loc, setLoc, detect, detecting }}>{children}</LocCtx.Provider>;
}
