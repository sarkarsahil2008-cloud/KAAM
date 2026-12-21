import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ago, api, assetUrl, fmtTime, inr, STATUS, upload } from '../api';
import { useAuth, useEvent, useToast } from '../ctx';
import { Avatar, Empty, ErrorState, Icon, ListSkel, Spinner, useAsync } from '../ui';

export function ChatList() {
  const { data, loading, error, retry, reload } = useAsync(() => api('/conversations'));
  const { refreshCounts } = useAuth();
  useEvent('message', () => { reload(); refreshCounts(); });
  return (
    <div className="page"><h1 style={{ marginBottom: 16 }}>Messages</h1>
      {loading ? <ListSkel /> : error ? <ErrorState error={error} retry={retry} /> : !data?.length ? (
        <Empty icon="💬" title="No conversations yet" text="Message a provider from their profile to ask questions or negotiate a price before booking." action={<Link to="/home" className="btn">Browse providers</Link>} />
      ) : <div className="list">{data.map((c: any) => (
        <Link key={c.id} to={`/chat/${c.id}`} className="item"><Avatar name={c.other_name} src={c.other_avatar} />
          <div className="grow" style={{ minWidth: 0 }}><div className="row between"><span className="bold">{c.other_name}</span><span className="tiny muted">{ago(c.last_at)}</span></div>
            <div className="small muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.last_body || (c.last_image ? '📷 Photo' : '')}</div></div>
          {c.unread > 0 && <span className="badge accent">{c.unread}</span>}</Link>))}</div>}
    </div>
  );
}

export function ChatThread() {
  const { id } = useParams(); const [searchParams] = useSearchParams(); const { user, refreshCounts } = useAuth(); const nav = useNavigate(); const toast = useToast();
  const requestedBookingId = Number(searchParams.get('booking_id'));
  const bookingId = Number.isSafeInteger(requestedBookingId) && requestedBookingId > 0 ? requestedBookingId : undefined;
  const bookingQuery = bookingId ? `?booking_id=${bookingId}` : '';
  const { data, loading, error, retry, reload, setData } = useAsync(() => api(`/conversations/${id}${bookingQuery}`), [id, bookingId]);
  const [text, setText] = useState(''), [sending, setSending] = useState(false), [uploading, setUploading] = useState(false);
  const end = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null);
  useEvent('message', (e) => {
    if (e.conversation_id !== +id!) return;
    reload(); // re-fetching also marks incoming messages read
  });
  useEvent('read', (e) => { if (e.conversation_id === +id!) reload(); });
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [data?.messages.length]);
  useEffect(() => { refreshCounts(); }, [data?.messages.length, refreshCounts]);

  const send = async (body: string, image_url?: string) => {
    setSending(true);
    try { const m = await api(`/conversations/${id}/messages`, { body: { body, image_url, ...(bookingId && { booking_id: bookingId }) } }); if (data) setData({ ...data, messages: [...data.messages, m] }); setText(''); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not send', true); } finally { setSending(false); }
  };
  const attach = async (f?: File) => {
    if (!f) return; setUploading(true);
    try { await send('', (await upload(f, { privateAsset: true })).url); } catch (e) { toast(e instanceof Error ? e.message : 'Upload failed', true); } finally { setUploading(false); if (file.current) file.current.value = ''; }
  };
  if (loading) return <div className="page"><ListSkel n={3} /></div>;
  if (error || !data) return <div className="page"><ErrorState error={error || 'Not found'} retry={retry} /></div>;
  const isProviderSide = data.provider_id === user?.id;
  const linkedBookingId = bookingId ?? data.booking?.id;
  const linkedBooking = data.booking;
  return (
    <main className="chat">
      <div className="row" style={{ padding: '10px 16px', borderBottom: '1px solid var(--line)' }}>
        <button className="icon-btn" onClick={() => nav('/chat')} aria-label="Back"><Icon n="back" /></button>
        <Link to={isProviderSide ? '#' : `/p/${data.other.id}`} className="row grow"><Avatar name={data.other.name} src={data.other.avatar} size="sm" /><span className="bold">{data.other.name}</span></Link>
        {linkedBookingId && <Link to={`/bookings/${linkedBookingId}`} className="badge accent" style={{ height: 28 }}>Booking #{linkedBookingId}{linkedBooking?.status ? ` · ${STATUS[linkedBooking.status]?.label || linkedBooking.status}` : ''}</Link>}
      </div>
      <div className="msgs" aria-live="polite">
        {!data.messages.length && <p className="muted small" style={{ textAlign: 'center', margin: 'auto' }}>Say hello 👋 Agree on details and price here.</p>}
        {data.messages.map((m: any) => {
          const me = m.sender_id === user?.id;
          return <div key={m.id} className={'bubble' + (m.kind === 'system' ? ' sys' : me ? ' me' : '')}>
            {m.image_url && <a href={assetUrl(m.image_url)} target="_blank" rel="noreferrer"><img src={assetUrl(m.image_url)} alt="Shared" /></a>}{m.body}
            {m.kind !== 'system' && <small>{fmtTime(m.created_at.replace(' ', 'T') + 'Z')}{me && <span aria-label={m.read_at ? 'Read' : 'Sent'}> {m.read_at ? '✓✓' : '✓'}</span>}</small>}</div>;
        })}<div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text.trim()); }}>
        <button type="button" className="icon-btn" onClick={() => file.current?.click()} aria-label="Attach image" disabled={uploading}>{uploading ? <Spinner /> : <Icon n="img" />}</button>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => attach(e.target.files?.[0])} />
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" aria-label="Message" maxLength={2000} />
        <button className="btn" style={{ width: 44, padding: 0, borderRadius: 22 }} disabled={!text.trim() || sending} aria-label="Send"><Icon n="send" /></button>
      </form>
    </main>
  );
}
export { inr };
