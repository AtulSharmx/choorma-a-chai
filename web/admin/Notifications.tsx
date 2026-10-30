import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api.ts';

/** Notifications (owner only): an offer / festival message to everyone who allowed notifications. */
export function Notifications() {
  const [info, setInfo] = useState<{ ready: boolean; reach: number }>();
  const [text, setText] = useState('');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = () => api<{ ready: boolean; reach: number }>('/admin/notifications').then(setInfo, (e) => setError(e.message));
  useEffect(() => {
    refresh();
  }, []);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!info || !confirm(`Send this to ${info.reach} ${info.reach === 1 ? 'phone' : 'phones'}?`)) return;
    setBusy(true);
    setError('');
    setResult('');
    try {
      const r = await api<{ sent: number; tried: number }>('/admin/notifications/send', { message: text });
      setResult(
        `Sent to ${r.sent} ${r.sent === 1 ? 'phone' : 'phones'}.` +
          (r.tried > r.sent ? ` ${r.tried - r.sent} could not be reached (they turned notifications off).` : ''),
      );
      setText('');
      refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!info) return null;
  return (
    <main className="admin-page">
      <header className="topbar">
        <h1>Notifications</h1>
      </header>
      <div className="admin-body">
        {!info.ready && (
          <p className="banner off">Push notifications are off on this server: the VAPID keys are missing.</p>
        )}
        {(result || error) && (
          <p className={error ? 'banner off' : 'banner'} role="status">
            {error || result}
          </p>
        )}
        <form className="card" onSubmit={send}>
          <h2>Send an offer or festival message</h2>
          <p>
            Will reach <b className="num">{info.reach}</b> {info.reach === 1 ? 'phone' : 'phones'} — customers who tapped
            “Yes, notify me” after an order.
          </p>
          <label>
            Message ({140 - text.length} letters left)
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={140}
              rows={3}
              required
              placeholder="e.g. Happy Diwali! Kesar Chai L for ₹40 today only."
            />
          </label>
          {text.trim() && (
            <div className="notification-preview" aria-label="Preview">
              <img src="/icon-192.png" alt="" width="40" height="40" />
              <div>
                <b>Choorma à Chai</b>
                <p>{text}</p>
              </div>
            </div>
          )}
          <button className="primary narrow" disabled={busy || !info.ready || info.reach === 0 || !text.trim()}>
            {busy ? 'Sending…' : 'Send notification'}
          </button>
          <p className="muted">
            iPhones get these only if the customer added the site to their Home Screen. Order-ready and birthday
            notifications go out by themselves.
          </p>
        </form>
      </div>
    </main>
  );
}
