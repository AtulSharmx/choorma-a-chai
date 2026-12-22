import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import { Loading, PageHead, useAsk, useToast } from './ui.tsx';

const MAX = 140;
const phones = (n: number) => `${n} ${n === 1 ? 'phone' : 'phones'}`;

/** Notifications (owner only): an offer / festival message to everyone who allowed notifications. */
export function Notifications() {
  const [info, setInfo] = useState<{ ready: boolean; reach: number }>();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { say, toast } = useToast();
  const { ask, dialog } = useAsk();
  const refresh = () =>
    api<{ ready: boolean; reach: number }>('/admin/notifications').then(
      (i) => {
        setError('');
        setInfo(i);
      },
      (e) => setError(e.message),
    );
  useEffect(() => {
    refresh();
  }, []);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!info) return;
    const yes = await ask({
      title: `Send this to ${phones(info.reach)}?`,
      text: `“${text.trim()}”`,
      action: 'Send notification',
    });
    if (!yes) return;
    setBusy(true);
    try {
      const r = await api<{ sent: number; tried: number }>('/admin/notifications/send', { message: text });
      const missed = r.tried - r.sent;
      if (r.sent === 0) say(`Not sent: none of the ${phones(r.tried)} could be reached. Your message is still here.`, true);
      else {
        say(`Sent to ${phones(r.sent)}.${missed ? ` ${missed} could not be reached.` : ''}`);
        setText('');
      }
      refresh();
    } catch (err) {
      say((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-page">
      <PageHead title="Notifications" />
      <div className="admin-body">
        {!info && <Loading error={error} retry={refresh} />}
        {info && !info.ready && (
          <p className="banner off">Push notifications are off on this server: the VAPID keys are missing.</p>
        )}
        {info && (
          <div className="notify">
            <form className="card" onSubmit={send}>
              <h2>Send an offer or festival message</h2>
              <p className="reach">
                <b className="num">{info.reach}</b>
                <span>
                  {info.reach === 1 ? 'phone' : 'phones'} will get it
                  <small className="muted">Customers who tapped “Notify me when it's ready” after an order.</small>
                </span>
              </p>
              <label className="field">
                Message
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={MAX}
                  rows={4}
                  required
                  placeholder="Happy Diwali! Kesar Chai L for ₹40 today only."
                  aria-describedby="letters-left"
                />
                <small id="letters-left" className="muted">
                  {MAX - text.length} letters left
                </small>
              </label>
              <div className="row-buttons">
                <button className="primary" disabled={busy || !info.ready || info.reach === 0 || !text.trim()}>
                  {busy ? 'Sending…' : 'Send notification'}
                </button>
                {info.ready && info.reach === 0 && <span className="muted">No one has allowed notifications yet.</span>}
              </div>
            </form>
            <aside className="phone-preview">
              <h2>On their phone</h2>
              <div className="notification-preview">
                <img src="/icon-192.png" alt="" width="36" height="36" />
                <div>
                  <b>Choorma à Chai</b>
                  <p className={text.trim() ? undefined : 'muted'}>{text.trim() || 'Your message shows here as you type.'}</p>
                </div>
              </div>
              <p className="muted">
                iPhones get these only if the customer added the site to their Home Screen. Order-ready and birthday notifications
                go out by themselves.
              </p>
            </aside>
          </div>
        )}
      </div>
      {toast}
      {dialog}
    </main>
  );
}
