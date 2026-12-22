import { useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import { normalizePhone } from '../../server/phone.ts';
import { KULHADS_FOR_REWARD } from '../../server/pricing.ts';
import { BackIcon, ChevronIcon, GiftIcon, UserIcon } from '../icons.tsx';
import { Link, navigate } from '../nav.tsx';
import { load, loadSession, save, saveSession } from '../storage.ts';
import { MONTHS, type Me, type Status } from './cart.ts';
import { isLive } from './flow.ts';

const STATUS_TEXT: Record<string, string> = {
  new: 'Received',
  preparing: 'Preparing',
  ready: 'Coming to your table',
  completed: 'Served',
  cancelled: 'Cancelled',
};

function Kulhad({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 40 44" aria-hidden="true">
      {filled && (
        <path d="M15 4c-1.5 2 1.5 3.5 0 5.5M20 2.5c-1.5 2 1.5 3.5 0 5.5M25 4c-1.5 2 1.5 3.5 0 5.5" className="steam" />
      )}
      <path d="M8 16h24l-2.8 20.5a3.5 3.5 0 0 1-3.5 3H14.3a3.5 3.5 0 0 1-3.5-3z" className="body" />
      <rect x="6" y="12.5" width="28" height="5" rx="2.5" className="rim" />
    </svg>
  );
}

/** "Add my free chai": open the cart with the reward added (the checkout picks this up). */
export function claimReward() {
  save('claimReward', true);
  navigate('/cart');
}

/** Words under the kulhads: the closer to the reward, the louder. */
function toGoText(toGo: number) {
  if (toGo === 1) return 'One more order = FREE Large Chai';
  if (toGo === 2) return 'Just 2 more to your FREE Large Chai';
  return `${toGo} more kulhads, then a FREE Large Chai`;
}

/**
 * Kulhad Club, the one memorable thing on the customer side: 7 kulhads fill up, then the card turns
 * into a gold "FREE Large Chai" ticket. `landed` = a kulhad was just added while the customer watched.
 */
export function KulhadCard({ stamps, chai, landed = false }: { stamps: number; chai?: Status['rewardChai']; landed?: boolean }) {
  if (stamps >= KULHADS_FOR_REWARD) return <RewardTicket chai={chai} landed={landed} extra={stamps - KULHADS_FOR_REWARD} />;
  const toGo = KULHADS_FOR_REWARD - stamps;
  return (
    <section className={landed ? 'kulhad-card landed' : 'kulhad-card'} aria-label={`Kulhad Club: ${stamps} of ${KULHADS_FOR_REWARD} kulhads`}>
      <header>
        <h2>Kulhad Club</h2>
        <span className="num kc-count">
          {stamps}/{KULHADS_FOR_REWARD}
        </span>
      </header>
      <ol className="kulhads">
        {Array.from({ length: KULHADS_FOR_REWARD }, (_, i) => (
          <li
            key={i}
            className={i < stamps ? (landed && i === stamps - 1 ? 'filled new' : 'filled') : i === stamps && toGo === 1 ? 'next' : ''}
          >
            <Kulhad filled={i < stamps} />
          </li>
        ))}
        <li className="gift">
          <GiftIcon size={26} />
          <span>FREE</span>
        </li>
      </ol>
      <p className={toGo <= 2 ? 'kc-note close' : 'kc-note'}>
        {toGoText(toGo)}
        {chai?.price && toGo > 2 && <span className="kc-worth"> (worth ₹{chai.price})</span>}
      </p>
      <p className="kc-sub">1 kulhad for each served order of ₹49 or more, one a day.</p>
    </section>
  );
}

/** The reward: a gold ticket. When it has just unlocked, it pops in once with a shine. */
function RewardTicket({ chai, landed, extra }: { chai?: Status['rewardChai']; landed: boolean; extra: number }) {
  return (
    <section className={landed ? 'reward-ticket landed' : 'reward-ticket'} aria-label="Kulhad Club reward">
      <GiftIcon size={30} />
      <p className="rt-title">{landed ? 'Card complete! Your reward is ready' : 'Your Kulhad Club reward is ready'}</p>
      <p className="rt-free num">FREE</p>
      <p className="rt-what">1 Large {chai?.name ?? 'Chai'}</p>
      {chai?.price && (
        <p className="rt-price">
          <s>₹{chai.price}</s> ₹0
        </p>
      )}
      <button className="rt-claim" onClick={claimReward}>
        Add my free chai
      </button>
      <p className="rt-sub">
        Add it to any order, or order it on its own.
        {extra > 0 && ` ${extra} kulhad${extra > 1 ? 's' : ''} already on your next card.`}
      </p>
    </section>
  );
}

/** "When's your birthday?" Day + month only, never the year. */
export function BirthdayAsk({ onDone, canSkip = true }: { onDone: () => void; canSkip?: boolean }) {
  const [error, setError] = useState('');
  const send = (body: object) => api('/me/birthday', body).then(onDone, (e) => setError(e.message));
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    send({ day: Number(f.get('day')), month: Number(f.get('month')) });
  }
  return (
    <form className="block birthday-ask" onSubmit={save}>
      <p>
        <b>When's your birthday?</b> A gift that week.
      </p>
      <div className="birthday-fields">
        <label className="field">
          Day
          <select name="day" required defaultValue="">
            <option value="" disabled>
              Day
            </option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Month
          <select name="month" required defaultValue="">
            <option value="" disabled>
              Month
            </option>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="birthday-actions">
        <button className="primary">Save</button>
        {canSkip && (
          <button type="button" onClick={() => send({ skip: true })}>
            Skip
          </button>
        )}
      </div>
    </form>
  );
}

const formatPhone = (p: string) => `${p.slice(0, 5)} ${p.slice(5)}`;

/** First letter of the customer's name, for the round profile button (like Google's account circle). */
export const initialOf = (name = '') => (Array.from(name.trim())[0] ?? '').toUpperCase();

/** "My account": name and phone on top (phone typed once, remembered here), the Kulhad Club card, then past orders. */
export function MePage({ me, status }: { me?: Me; status?: Status }) {
  const [saved, setSaved] = useState(() => load('customer', { name: '', phone: '' }));
  const [editing, setEditing] = useState(() => !normalizePhone(saved.phone));
  const [typed, setTyped] = useState(saved.phone ?? '');
  const savedPhone = normalizePhone(saved.phone);
  const name = saved.name || me?.name || ''; // as typed in their last order
  // Arriving from the "+1 Kulhad earned!" popup: the new kulhad stamps in (once).
  const [landed] = useState(() => {
    const v = load('showLanded', false);
    save('showLanded', false);
    return v;
  });

  function savePhone(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!normalizePhone(typed)) return;
    const next = { ...saved, phone: typed.trim() };
    save('customer', next); // the checkout fills it in from here too, also when it was half filled in before
    saveSession('draft', { ...loadSession('draft', {}), phone: next.phone });
    setSaved(next);
    setEditing(false);
  }

  // Kulhads belong to the number this phone ordered with (privacy: typing a number never unlocks its card).
  const otherNumber = !!me?.phoneLast4 && !!savedPhone && !savedPhone.endsWith(me.phoneLast4);

  return (
    <main className="page me">
      <header className="page-head">
        <Link to="/menu" back className="icon-button" aria-label="Back to the menu">
          <BackIcon />
        </Link>
        <h1>My account</h1>
      </header>

      {editing ? (
        <form className="block" onSubmit={savePhone}>
          <label className="field">
            Your mobile number
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="10-digit mobile number"
            />
          </label>
          <p className="muted">Your Kulhad Club card and orders are kept with this number on this phone.</p>
          <button className="primary" disabled={!normalizePhone(typed)}>
            Continue
          </button>
        </form>
      ) : (
        <div className="profile">
          <span className="profile-avatar" aria-hidden="true">
            {initialOf(name) || <UserIcon />}
          </span>
          <p>
            <b>{name || 'Your account'}</b>
            {savedPhone && formatPhone(savedPhone)}
          </p>
          <button className="text-button" onClick={() => setEditing(true)}>
            Change
          </button>
        </div>
      )}

      {!editing && me && !me.known && (
        <div className="block">
          <p>
            No orders from this phone yet. Collect {KULHADS_FOR_REWARD} kulhads (one per order of ₹49 or more) and get a FREE
            Large Chai. Your card shows here after your first order.
          </p>
          <Link to="/menu" className="button primary">
            See the menu
          </Link>
        </div>
      )}
      {!editing && otherNumber && (
        <p className="hint">
          This phone ordered with the number ending in <b>{me!.phoneLast4}</b>, so its Kulhad Club card is shown below. To build a card
          for {savedPhone && formatPhone(savedPhone)}, order once with it from this phone.
        </p>
      )}
      {!editing && me?.known && !me.verified && (
        <p className="hint">
          Your Kulhad Club card starts when your first order is served: 1 kulhad per order of ₹49 or more,{' '}
          {KULHADS_FOR_REWARD} kulhads = FREE Large Chai.
        </p>
      )}
      {!editing && me?.verified && (
        <KulhadCard stamps={me.stamps ?? 0} chai={status?.rewardChai} landed={landed} />
      )}

      {!editing && me && me.orders.length > 0 && (
        <section className="block past-orders">
          <h2>Past orders</h2>
          <ul>
            {me.orders.map((o) => (
              <li key={o.id}>
                <Link to={`/order/${o.id}`}>
                  <span className="num">#{o.token}</span>
                  <span className="row-text">
                    <span className="item-name">
                      {new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}
                      {o.table && `, Table ${o.table}`}
                    </span>
                    <span className={isLive(o.status) ? 'live' : 'muted'}>{STATUS_TEXT[o.status] ?? o.status}</span>
                  </span>
                  <span className="price">₹{o.total}</span>
                  <ChevronIcon />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
