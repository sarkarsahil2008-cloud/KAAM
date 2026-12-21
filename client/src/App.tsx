import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { AREAS, useAuth, useLoc, useToast } from './ctx';
import { INDIA_STATES } from './india';
import { Avatar, Icon, Sheet, Spinner } from './ui';
import { clearApiCache } from './api';

const Splash = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Splash })));
const Onboarding = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Onboarding })));
const Login = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Register })));
const Home = lazy(() => import('./pages/Customer').then((m) => ({ default: m.Home })));
const CategoriesPage = lazy(() => import('./pages/Customer').then((m) => ({ default: m.CategoriesPage })));
const SearchPage = lazy(() => import('./pages/Customer').then((m) => ({ default: m.SearchPage })));
const ProviderProfile = lazy(() => import('./pages/Customer').then((m) => ({ default: m.ProviderProfile })));
const ServiceDetails = lazy(() => import('./pages/Customer').then((m) => ({ default: m.ServiceDetails })));
const SavedPage = lazy(() => import('./pages/Customer').then((m) => ({ default: m.SavedPage })));
const BookingCreate = lazy(() => import('./pages/Booking').then((m) => ({ default: m.BookingCreate })));
const BookingDetail = lazy(() => import('./pages/Booking').then((m) => ({ default: m.BookingDetail })));
const BookingsPage = lazy(() => import('./pages/Booking').then((m) => ({ default: m.BookingsPage })));
const ChatList = lazy(() => import('./pages/Chat').then((m) => ({ default: m.ChatList })));
const ChatThread = lazy(() => import('./pages/Chat').then((m) => ({ default: m.ChatThread })));
const DemoGuide = lazy(() => import('./pages/Misc').then((m) => ({ default: m.DemoGuide })));
const HelpPage = lazy(() => import('./pages/Misc').then((m) => ({ default: m.HelpPage })));
const NotificationsPage = lazy(() => import('./pages/Misc').then((m) => ({ default: m.NotificationsPage })));
const SettingsPage = lazy(() => import('./pages/Misc').then((m) => ({ default: m.SettingsPage })));
const ProviderOnboard = lazy(() => import('./pages/Provider').then((m) => ({ default: m.ProviderOnboard })));
const ProviderDashboard = lazy(() => import('./pages/Provider').then((m) => ({ default: m.ProviderDashboard })));
const ProviderListings = lazy(() => import('./pages/Provider').then((m) => ({ default: m.ProviderListings })));
const ListingForm = lazy(() => import('./pages/Provider').then((m) => ({ default: m.ListingForm })));
const ProviderCalendar = lazy(() => import('./pages/Provider').then((m) => ({ default: m.ProviderCalendar })));
const ProviderEarnings = lazy(() => import('./pages/Provider').then((m) => ({ default: m.ProviderEarnings })));
const ProviderReviews = lazy(() => import('./pages/Provider').then((m) => ({ default: m.ProviderReviews })));
const ProviderProfileEdit = lazy(() => import('./pages/Provider').then((m) => ({ default: m.ProviderProfileEdit })));
const AdminPage = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AdminPage })));

function PageLoader() {
  return (
    <div className="splash" role="status" aria-live="polite" aria-label="Loading KAAM">
      <div className="splash-content">
        <div className="splash-copy"><h1>KAAM</h1><p>Every skill. Every profession.</p></div>
        <div className="splash-progress" aria-hidden="true"><i /></div>
        <p className="splash-status">Getting things ready</p>
      </div>
    </div>
  );
}

const withLoader = (element: ReactNode) => <Suspense fallback={<PageLoader />}>{element}</Suspense>;

function LocationPicker({ onClose }: { onClose: () => void }) {
  const { loc, setLoc, detect, detecting } = useLoc();
  const [state, setState] = useState(loc.state || 'Assam');
  const [query, setQuery] = useState('');
  const places = AREAS.filter((a) => a.state === state && a.label.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Sheet title="Choose your location" onClose={onClose}>
      <div className="stack-s">
        <button className="btn secondary block" onClick={async () => { await detect(); onClose(); }} disabled={detecting}>{detecting ? <Spinner /> : <Icon n="nav" />} Use my current location</button>
        <div className="grid c2">
          <label className="field"><span>State or union territory</span><select className="input" value={state} onChange={(e) => { setState(e.target.value); setQuery(''); }}>
            {INDIA_STATES.map((name) => <option key={name}>{name}</option>)}
          </select></label>
          <label className="field"><span>Find a city</span><input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search cities" /></label>
        </div>
        <div className="list location-list">{places.map((a) => (
          <button key={a.label} className="item" onClick={() => { setLoc(a); onClose(); }}>
            <Icon n="pin" /><span className="grow">{a.label}</span>{loc.label === a.label && <Icon n="check" />}
          </button>))}</div>
        {!places.length && <p className="small muted">No matching cities in {state} yet. You can still use your current location.</p>}
        <p className="tiny muted">Choose from all 28 states and 8 union territories. Your exact location is only used to sort nearby providers; providers never see it.</p>
      </div>
    </Sheet>
  );
}

function PullToRefresh() {
  const [offset, setOffset] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);

  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    let distance = 0;
    const atTop = () => window.scrollY <= 0 && document.documentElement.scrollTop <= 0;
    const reset = () => {
      start = null;
      distance = 0;
      setOffset(0);
    };
    const onStart = (event: TouchEvent) => {
      const target = event.target;
      const ignored = target instanceof Element && target.closest('input, textarea, select, button, a, [contenteditable="true"], .sheet, .chat, .map, .hscroll');
      if (!atTop() || event.touches.length !== 1 || ignored || refreshingRef.current) {
        reset();
        return;
      }
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    };
    const onMove = (event: TouchEvent) => {
      if (!start || event.touches.length !== 1 || refreshingRef.current) return;
      const touch = event.touches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) > Math.abs(dy) * 1.2) {
        reset();
        return;
      }
      if (dy <= 0 || !atTop()) {
        reset();
        return;
      }
      distance = dy;
      setOffset(Math.min(92, dy * 0.75));
      if (dy > 4 && event.cancelable) event.preventDefault();
    };
    const onEnd = () => {
      const shouldRefresh = distance >= 96 && !refreshingRef.current;
      start = null;
      distance = 0;
      if (!shouldRefresh) {
        setOffset(0);
        return;
      }

      refreshingRef.current = true;
      setRefreshing(true);
      setOffset(72);
      clearApiCache();
      const tasks: Promise<unknown>[] = [];
      window.dispatchEvent(new CustomEvent('kaam:refresh', { detail: { tasks } }));
      if (!tasks.length) {
        window.location.reload();
        return;
      }
      void Promise.allSettled(tasks).finally(() => {
        refreshingRef.current = false;
        setRefreshing(false);
        setOffset(0);
      });
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', reset, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', reset);
    };
  }, []);

  return (
    <div
      className={'pull-refresh' + (offset > 0 || refreshing ? ' visible' : '')}
      style={{ transform: `translate(-50%, ${offset || refreshing ? Math.max(-48, offset - 46) : -56}px)` }}
      role="status"
      aria-label={refreshing ? 'Refreshing' : 'Pull to refresh'}
      aria-hidden={offset === 0 && !refreshing}
    >
      <span className="spin" />
    </div>
  );
}

function Shell() {
  const { user, mode, setMode, unread, unreadMsgs } = useAuth();
  const { loc } = useLoc();
  const [picker, setPicker] = useState(false);
  const path = useLocation().pathname;
  const navigate = useNavigate();
  const isProv = mode === 'provider' && !!user?.is_provider;
  const nav: [string, string, string, number?][] = isProv
    ? [['/provider', 'briefcase', 'Jobs'], ['/provider/listings', 'list', 'Listings'], ['/provider/calendar', 'cal', 'Calendar'], ['/provider/earnings', 'rupee', 'Earnings'], ['/chat', 'chat', 'Chat', unreadMsgs]]
    : [['/home', 'home', 'Home'], ['/search', 'search', 'Search'], ['/bookings', 'list', 'Bookings'], ['/chat', 'chat', 'Chat', unreadMsgs]];
  const mobileNav = isProv ? nav.filter(([to]) => to !== '/provider/earnings') : nav;
  const switchMode = (next: 'customer' | 'provider') => {
    if (next === mode) {
      if (next === 'customer' && path.startsWith('/provider')) navigate('/home');
      if (next === 'provider' && path === '/home') navigate('/provider');
      return;
    }
    setMode(next);
    navigate(next === 'provider' ? '/provider' : '/home');
  };
  const openSell = () => {
    if (user?.is_provider) setMode('provider');
    navigate(user?.is_provider ? '/provider/listings/new' : '/provider/onboard');
  };
  return (
    <>
      <PullToRefresh />
      <header className="topbar"><div className="topbar-in">
        <Link to={isProv ? '/provider' : '/home'} className="logo">KAAM</Link>
        {!isProv && <button className="chip" onClick={() => setPicker(true)} aria-label={`Location: ${loc.label}. Change`}><Icon n="pin" />{loc.label}</button>}
        <nav className="top-links" aria-label="Main">{nav.map(([to, , label, n]) => <NavLink key={to} to={to} end={to === '/provider' || to === '/home'}>{label}{!!n && <span className="dot" style={{ top: 0, left: 'auto', right: 0 }}>{n}</span>}</NavLink>)}
          {user?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}</nav>
        <span className="spacer" />
        {user?.is_provider ? (
          <div className="seg" style={{ width: 150 }}>
            <button className={!isProv ? 'on' : ''} onClick={() => switchMode('customer')}>Customer</button>
            <button className={isProv ? 'on' : ''} onClick={() => switchMode('provider')}>Provider</button>
          </div>) : <Link to="/provider/onboard" className="btn secondary sm hide-m">{user ? 'Start selling' : 'Sell on KAAM'}</Link>}
        {user ? <>
          <Link to="/notifications" className="icon-btn" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}><Icon n="bell" />{unread > 0 && <span className="dot" style={{ top: 2, left: 'auto', right: 0 }}>{unread > 9 ? '9+' : unread}</span>}</Link>
          <Link to="/settings" className="top-links top-account" style={{ padding: 0 }} aria-label="Account"><Avatar name={user.name} src={user.avatar} size="sm" /></Link>
        </> : <Link to="/login" state={{ from: path }} className="btn sm">Log in</Link>}
      </div></header>
      <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
      <nav className="bottom-nav" aria-label="Main">
        {mobileNav.slice(0, 2).map(([to, icon, label, n]) => <NavLink key={to} to={to} end={to === '/provider' || to === '/home'}><Icon n={icon} />{label}{!!n && <span className="dot">{n}</span>}</NavLink>)}
        <button className="bottom-action" onClick={openSell} aria-label={user?.is_provider ? 'Add a service listing' : 'Start selling services'}>
          <span className="bottom-action-plus"><Icon n="plus" /></span><span>{user?.is_provider ? 'Add' : 'Sell'}</span>
        </button>
        {mobileNav.slice(2).map(([to, icon, label, n]) => <NavLink key={to} to={to} end={to === '/provider' || to === '/home'}><Icon n={icon} />{label}{!!n && <span className="dot">{n}</span>}</NavLink>)}
      </nav>
      {picker && <LocationPicker onClose={() => setPicker(false)} />}
    </>
  );
}

export const Guard = ({ children, admin }: { children: ReactNode; admin?: boolean }) => {
  const { user, loading } = useAuth(); const loc = useLocation();
  if (loading) return <div className="empty"><Spinner /></div>;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname + loc.search }} replace />;
  if (admin && user.role !== 'admin') return <Navigate to="/home" replace />;
  return <>{children}</>;
};
const ProviderGuard = ({ children }: { children: ReactNode }) => {
  const { user, mode } = useAuth();
  return <Guard>{user?.is_provider && mode === 'provider' ? children : <Navigate to={user?.is_provider ? '/home' : '/provider/onboard'} replace />}</Guard>;
};

export default function App() {
  const { user } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const backTarget = useRef({ pathname: location.pathname, navigate });
  const exitPromptAt = useRef(0);
  backTarget.current = { pathname: location.pathname, navigate };

  useEffect(() => { exitPromptAt.current = 0; }, [location.key]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    let listener: PluginListenerHandle | undefined;
    void NativeApp.addListener('backButton', () => {
      const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
      const closeButton = dialogs[dialogs.length - 1]?.querySelector<HTMLButtonElement>('button[aria-label="Close"]');
      if (closeButton) {
        exitPromptAt.current = 0;
        closeButton.click();
        return;
      }

      const { pathname, navigate: go } = backTarget.current;
      const historyIndex = window.history.state?.idx;
      if (typeof historyIndex === 'number' && historyIndex > 0) {
        exitPromptAt.current = 0;
        go(-1);
      } else if (pathname !== '/home') {
        exitPromptAt.current = 0;
        go('/home', { replace: true });
      } else if (Date.now() - exitPromptAt.current < 2000) {
        exitPromptAt.current = 0;
        void NativeApp.exitApp();
      } else {
        exitPromptAt.current = Date.now();
        toast('Press back again to exit');
      }
    }).then((handle) => {
      if (!active) {
        void handle.remove();
        return;
      }
      listener = handle;
    });

    return () => {
      active = false;
      if (listener) void listener.remove();
    };
  }, [toast]);

  return (
    <Routes>
      <Route path="/" element={<Suspense fallback={<PageLoader />}><Splash /></Suspense>} />
      <Route path="/onboarding" element={withLoader(<Onboarding />)} />
      <Route path="/login" element={user ? <Navigate to={user.role === 'admin' ? '/admin' : '/home'} replace /> : withLoader(<Login />)} />
      <Route path="/register" element={user ? <Navigate to="/home" replace /> : withLoader(<Register />)} />
      <Route element={<Shell />}>
        <Route path="/home" element={<Home />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/p/:id" element={<ProviderProfile />} />
        <Route path="/service/:id" element={<ServiceDetails />} />
        <Route path="/demo" element={<DemoGuide />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/book/:listingId" element={<Guard><BookingCreate /></Guard>} />
        <Route path="/bookings" element={<Guard><BookingsPage /></Guard>} />
        <Route path="/bookings/:id" element={<Guard><BookingDetail /></Guard>} />
        <Route path="/chat" element={<Guard><ChatList /></Guard>} />
        <Route path="/chat/:id" element={<Guard><ChatThread /></Guard>} />
        <Route path="/notifications" element={<Guard><NotificationsPage /></Guard>} />
        <Route path="/saved" element={<Guard><SavedPage /></Guard>} />
        <Route path="/settings" element={<Guard><SettingsPage /></Guard>} />
        <Route path="/provider/onboard" element={<Guard><ProviderOnboard /></Guard>} />
        <Route path="/provider" element={<ProviderGuard><ProviderDashboard /></ProviderGuard>} />
        <Route path="/provider/listings" element={<ProviderGuard><ProviderListings /></ProviderGuard>} />
        <Route path="/provider/listings/new" element={<ProviderGuard><ListingForm /></ProviderGuard>} />
        <Route path="/provider/listings/:id/edit" element={<ProviderGuard><ListingForm /></ProviderGuard>} />
        <Route path="/provider/calendar" element={<ProviderGuard><ProviderCalendar /></ProviderGuard>} />
        <Route path="/provider/earnings" element={<ProviderGuard><ProviderEarnings /></ProviderGuard>} />
        <Route path="/provider/reviews" element={<ProviderGuard><ProviderReviews /></ProviderGuard>} />
        <Route path="/provider/profile" element={<ProviderGuard><ProviderProfileEdit /></ProviderGuard>} />
        <Route path="/admin" element={<Guard admin><AdminPage /></Guard>} />
      </Route>
      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  );
}
