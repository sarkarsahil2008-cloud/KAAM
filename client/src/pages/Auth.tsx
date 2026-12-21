import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api';
import { useAuth } from '../ctx';
import { Btn, Field, Icon } from '../ui';

export function Splash() {
  const nav = useNavigate(); const { user, loading } = useAuth();
  const destination = user ? (user.role === 'admin' ? '/admin' : '/home') : localStorage.getItem('kaam.onboarded') ? '/home' : '/onboarding';
  useEffect(() => {
    if (loading) return;
    const t = setTimeout(() => nav(destination, { replace: true }), 1100);
    return () => clearTimeout(t);
  }, [loading, destination, nav]);
  return (
    <main className="splash">
      <div className="splash-content">
        <div className="splash-copy">
          <h1>KAAM</h1>
          <p>Every skill. Every profession.</p>
        </div>
        <div className="splash-progress" aria-hidden="true"><i /></div>
        <p className="splash-status" role="status">{loading ? 'Preparing your workspace' : 'Connecting you to local skills'}</p>
      </div>
    </main>
  );
}

const SLIDES = [
  ['search', 'Find the right person', 'Search for a service, compare provider details and find someone who works in your area.'],
  ['chat', 'Agree on the details', 'Ask questions, confirm the scope and review the price before a booking is confirmed.'],
  ['briefcase', 'Offer your own services', 'Create a provider profile from the account you already use to book. Set your services and availability.'],
];
export function Onboarding() {
  const [i, setI] = useState(0); const nav = useNavigate();
  const done = () => { localStorage.setItem('kaam.onboarded', '1'); nav('/home', { replace: true }); };
  const [icon, title, text] = SLIDES[i];
  return (
    <div className="onb">
      <div className="row between"><span className="logo">KAAM</span><button className="link" onClick={done}>Skip</button></div>
      <div className="art" aria-hidden="true"><div className="onb-mark"><Icon n={icon} /></div></div>
      <div className="stack-s" style={{ textAlign: 'center' }}><h1>{title}</h1><p className="muted">{text}</p></div>
      <div className="dots" aria-hidden="true">{SLIDES.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>
      <button className="btn block" onClick={() => (i < SLIDES.length - 1 ? setI(i + 1) : done())}>{i < SLIDES.length - 1 ? 'Next' : 'Get started'}</button>
    </div>
  );
}

const emailOk = (v: string) => /^\S+@\S+\.\S+$/.test(v);

export function Login() {
  const { login } = useAuth(); const nav = useNavigate(); const from = (useLocation().state as any)?.from || '/home';
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [touched, setTouched] = useState<Record<string, boolean>>({});
  const submit = async (e?: FormEvent, em = email, pw = password) => {
    e?.preventDefault(); setTouched({ email: true, password: true });
    if (!emailOk(em) || !pw) return;
    setBusy(true); setErr('');
    try { await login(em, pw); nav(from, { replace: true }); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not log in'); } finally { setBusy(false); }
  };
  return (
    <div className="auth stack-l">
      <div><Link to="/home" className="logo">KAAM</Link><h1 style={{ marginTop: 20 }}>Welcome back</h1><p className="muted">Log in to book services or manage your work.</p></div>
      <form className="stack" onSubmit={submit} noValidate>
        <Field label="Email" error={touched.email && !emailOk(email) ? 'Enter a valid email address' : undefined}>
          <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, email: true }))} aria-invalid={touched.email && !emailOk(email)} />
        </Field>
        <Field label="Password" error={touched.password && !password ? 'Enter your password' : undefined}>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, password: true }))} />
        </Field>
        {err && <div className="banner bad" role="alert">{err}</div>}
        <Btn className="block" loading={busy}>Log in</Btn>
      </form>
      <p className="small">New to KAAM? <Link to="/register" className="link">Create an account</Link></p>
    </div>
  );
}

export function Register() {
  const { register } = useAuth(); const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' }); const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [touched, setTouched] = useState<Record<string, boolean>>({});
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const errs: Record<string, string> = {
    name: f.name.trim().length < 2 ? 'Enter your full name' : '', email: emailOk(f.email) ? '' : 'Enter a valid email address',
    phone: f.phone && !/^[+\d][\d\s-]{7,14}$/.test(f.phone) ? 'Enter a valid phone number' : '', password: f.password.length < 8 ? 'Use at least 8 characters' : '',
  };
  const blur = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }));
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setTouched({ name: true, email: true, phone: true, password: true });
    if (Object.values(errs).some(Boolean)) return;
    setBusy(true); setErr('');
    try { await register({ name: f.name.trim(), email: f.email.trim(), password: f.password, ...(f.phone && { phone: f.phone }) }); nav('/home', { replace: true }); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not create account'); } finally { setBusy(false); }
  };
  const E = (k: string) => (touched[k] && errs[k]) || undefined;
  return (
    <div className="auth stack-l">
      <div><Link to="/home" className="logo">KAAM</Link><h1 style={{ marginTop: 20 }}>Create your account</h1><p className="muted">One account to book services and to offer your own.</p></div>
      <form className="stack" onSubmit={submit} noValidate>
        <Field label="Full name" error={E('name')}><input className="input" autoComplete="name" value={f.name} onChange={set('name')} onBlur={blur('name')} aria-invalid={!!E('name')} /></Field>
        <Field label="Email" error={E('email')}><input className="input" type="email" autoComplete="email" value={f.email} onChange={set('email')} onBlur={blur('email')} aria-invalid={!!E('email')} /></Field>
        <Field label="Phone (optional)" error={E('phone')}><input className="input" type="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} onBlur={blur('phone')} aria-invalid={!!E('phone')} /></Field>
        <Field label="Password" error={E('password')} hint="At least 8 characters"><input className="input" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} onBlur={blur('password')} aria-invalid={!!E('password')} /></Field>
        {err && <div className="banner bad" role="alert">{err}</div>}
        <Btn className="block" loading={busy}>Create account</Btn>
      </form>
      <p className="small">Already have an account? <Link to="/login" className="link">Log in</Link></p>
    </div>
  );
}
