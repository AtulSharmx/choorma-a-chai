import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../api.ts';
import { BellIcon, CheckIcon, ClockIcon, CloseIcon, CrossCircleIcon, FlameIcon, GiftIcon, KulhadIcon, PhoneIcon, ScooterIcon } from '../icons.tsx';
import { Link, navigate } from '../nav.tsx';
import { enablePush, pushKey, pushSupported, refreshPush } from '../push.ts';
import { playDing, soundUnlocked, unlockSound } from '../sound.ts';
import { save } from '../storage.ts';
import { KULHADS_FOR_REWARD } from '../../server/pricing.ts';
import { SIZE_NAMES, type Me, type OrderType, type Status } from './cart.ts';
import { isLive } from './flow.ts';
import { BirthdayAsk } from './Me.tsx';

type PublicOrder = {
  token: number;
  type: OrderType;
  status: string;
  name: string;
  note: string;
  deliveryFee: number;
  discount: number;
  discountKind: 'coupon' | 'birthday' | 'free_chai' | null;
  couponCode: string | null;
  paymentMethod: 'cash' | 'upi' | 'online' | null;
  stamped: number;
  yours: boolean; // placed from this phone
  total: number;
  createdAt: number;
  building: string | null;
  flat: string | null;
  landmark: string | null;
  lines: { name: string; size: 'S' | 'M' | 'L' | null; qty: number; unitPrice: number }[];
};


// Progress: status is always text + icon, never colour alone.
const STEPS: Record<OrderType, { status: string; label: string; icon: ReactNode }[]> = {
  pickup: [
    { status: 'new', label: 'Received', icon: <ClockIcon size={20} /> },
    { status: 'preparing', label: 'Preparing', icon: <FlameIcon size={20} /> },
    { status: 'ready', label: 'Ready', icon: <CheckIcon size={20} /> },
  ],
  delivery: [
    { status: 'new', label: 'Received', icon: <ClockIcon size={20} /> },
    { status: 'preparing', label: 'Preparing', icon: <FlameIcon size={20} /> },
    { status: 'out_for_delivery', label: 'On the way', icon: <ScooterIcon size={20} /> },
    { status: 'delivered', label: 'Delivered', icon: <CheckIcon size={20} /> },
  ],
};

const HEADLINE: Record<string, string> = {
  new: 'We have your order. The counter will start it shortly.',
  preparing: 'Your order is being prepared.',
  ready: 'Ready! Collect it at the counter.',
  out_for_delivery: 'On the way — keep your phone close.',
  completed: 'Collected. Enjoy!',
  delivered: 'Delivered. Enjoy!',
  cancelled: 'This order was cancelled.',
  not_found: "We couldn't deliver this order. Please call the cafe.",
};

// The in-page alarm: the moment the customer must act.
const ALARM: Record<OrderType, { status: string; title: string; hint: string }> = {
  pickup: { status: 'ready', title: 'Your order is ready!', hint: 'Collect it at the counter.' },
  delivery: { status: 'out_for_delivery', title: 'Your order is on the way!', hint: 'Keep your phone close.' },
};

type Props = { id: string; me?: Me; refreshMe: () => Promise<unknown> | void; status?: Status };

export function OrderPage({ id, me, refreshMe, status: shop }: Props) {
  const [order, setOrder] = useState<PublicOrder | null>();
  const [liveStatus, setLiveStatus] = useState<string>();
  const [alarm, setAlarm] = useState(false);
  const [earned, setEarned] = useState(false); // handed over while open: maybe a kulhad to celebrate
  const [soundReady, setSoundReady] = useState(soundUnlocked);
  const [cancelError, setCancelError] = useState('');

  useEffect(() => {
    let type: OrderType | undefined;
    let last: string | undefined;
    const fetchOrder = () =>
      api<PublicOrder>(`/orders/${id}`).then(
        (o) => {
          type = o.type;
          setOrder(o);
        },
        () => setOrder(null),
      );
    fetchOrder();
    const events = new EventSource(`/api/orders/${id}/events`); // reconnects by itself
    events.onmessage = (e) => {
      const status = JSON.parse(e.data).status;
      const changed = last && last !== status;
      // Ring only on the change while this page is open, not when opening an order that is already ready.
      if (type && status === ALARM[type].status && changed) {
        setAlarm(true);
        playDing(3).catch(() => {});
        navigator.vibrate?.([400, 200, 400, 200, 800]);
      }
      // Handed over: a kulhad may land now. Fetch the order and the card again, then show the popup.
      if (changed && (status === 'completed' || status === 'delivered'))
        Promise.all([fetchOrder(), refreshMe()]).then(() => setEarned(true));
      last = status;
      setLiveStatus(status);
    };
    return () => events.close();
  }, [id]);

  if (order === undefined) return null;
  if (order === null)
    return (
      <main className="page">
        <div className="card">
          <p>We couldn't find this order.</p>
          <Link to="/" className="button primary">
            See the menu
          </Link>
        </div>
      </main>
    );

  const status = liveStatus ?? order.status;
  const live = isLive(status);
  const isDelivery = order.type === 'delivery';
  const steps = STEPS[order.type];
  // Collected pickup orders: every step done.
  const stepIndex = status === 'completed' ? steps.length : steps.findIndex((s) => s.status === status);
  const failed = status === 'cancelled' || status === 'not_found';
  const paidOnline = order.paymentMethod === 'online';
  const tel = shop?.cafe.phone.replace(/[^+\d]/g, '');

  async function cancel() {
    if (!confirm('Cancel this order?')) return;
    try {
      await api(`/orders/${id}/cancel`, {});
    } catch (e) {
      setCancelError((e as Error).message);
    }
  }

  return (
    <main className="page order">
      <section className="token-block">
        <p className="token num">#{order.token}</p>
        <p className="token-hint">{isDelivery ? 'Your order number' : 'Show this number at the counter'}</p>
      </section>

      <p className={`headline status-${status}`} role="status">
        {failed ? <CrossCircleIcon size={24} /> : null}
        {HEADLINE[status] ?? ''}
      </p>

      {!failed && (
        <ol className="progress">
          {steps.map((s, i) => (
            <li key={s.status} className={i < stepIndex ? 'done' : i === stepIndex ? `now status-${s.status}` : 'later'}>
              <span className="progress-mark">{i < stepIndex ? <CheckIcon size={18} /> : s.icon}</span>
              <span className="progress-label">
                {s.label}
                {i === stepIndex && <span className="visually-hidden"> (now)</span>}
              </span>
            </li>
          ))}
        </ol>
      )}

      {order.yours && live && <NotifyButton delivery={isDelivery} />}
      {live && !soundReady && status !== ALARM[order.type].status && (
        <button
          className="outline-button"
          onClick={() => {
            unlockSound();
            setSoundReady(true);
          }}
        >
          Turn on the sound for the ready alert
        </button>
      )}

      {order.yours && me?.askBirthday && live && <BirthdayAsk onDone={refreshMe} />}

      <section className="card bill">
        <h2>{order.name}'s order</h2>
        {isDelivery && (
          <p className="muted">
            {order.building}, {order.flat}
            {order.landmark && `, ${order.landmark}`}
          </p>
        )}
        <ul>
          {order.lines.map((l, i) => (
            <li key={i}>
              <span>
                {l.name}
                {l.size && ` (${SIZE_NAMES[l.size]})`} × {l.qty}
              </span>
              <span className="num">{l.unitPrice ? `₹${l.unitPrice * l.qty}` : 'FREE'}</span>
            </li>
          ))}
          {order.discount > 0 && (
            <li>
              <span>{order.discountKind === 'coupon' ? `Coupon ${order.couponCode}` : 'Birthday offer'}</span>
              <span className="num">−₹{order.discount}</span>
            </li>
          )}
          {isDelivery && (
            <li>
              <span>Delivery</span>
              <span className="num">{order.deliveryFee ? `₹${order.deliveryFee}` : 'FREE'}</span>
            </li>
          )}
        </ul>
        {order.note && <p className="muted">Note: {order.note}</p>}
        <p className="bill-total">
          <span>
            {order.total === 0
              ? 'Nothing to pay (Kulhad Club)'
              : paidOnline || order.paymentMethod
                ? 'Paid'
                : failed
                  ? 'Total'
                  : status === 'completed'
                    ? 'Paid at counter'
                    : status === 'delivered'
                      ? 'Paid on delivery'
                      : isDelivery
                        ? 'Pay on delivery (cash or UPI)'
                        : 'Pay at counter (cash or UPI)'}
            {(paidOnline || order.paymentMethod) && (
              <span className="good">
                {' '}
                <CheckIcon size={18} /> {paidOnline ? 'online' : order.paymentMethod?.toUpperCase()}
              </span>
            )}
          </span>
          <span className="num">₹{order.total}</span>
        </p>
      </section>

      {isDelivery && status === 'new' && !paidOnline && (
        <button className="danger-button" onClick={cancel}>
          Cancel order
        </button>
      )}
      {cancelError && (
        <p className="error" role="alert">
          {cancelError}
        </p>
      )}

      <div className="order-actions">
        <Link to="/" className="button primary">
          Order something else
        </Link>
        {tel && (
          <a href={`tel:${tel}`} className="button">
            <PhoneIcon /> Call cafe
          </a>
        )}
      </div>

      {alarm && <Alarm token={order.token} {...ALARM[order.type]} onClose={() => setAlarm(false)} />}
      {earned && !alarm && order.yours && order.stamped > 0 && me?.verified && (
        <KulhadEarned stamps={me.stamps ?? 0} chai={shop?.rewardChai} onClose={() => setEarned(false)} />
      )}
    </main>
  );
}

/** One clear button: "Notify me when it's ready". Hidden where push can't work (e.g. iPhone outside the Home Screen). */
function NotifyButton({ delivery }: { delivery: boolean }) {
  const [state, setState] = useState<'hidden' | 'offer' | 'on' | 'blocked'>('hidden');
  useEffect(() => {
    (async () => {
      if (!pushSupported() || Notification.permission === 'denied' || !(await pushKey())) return;
      setState((await refreshPush()) ? 'on' : 'offer');
    })();
  }, []);
  if (state === 'hidden') return null;
  if (state === 'on')
    return (
      <p className="good center">
        <CheckIcon size={20} /> We'll send you a notification
      </p>
    );
  if (state === 'blocked') return <p className="muted center">Notifications are off in this browser — keep this page open instead.</p>;
  return (
    <button
      className="outline-button"
      onClick={() => {
        unlockSound();
        enablePush().then((ok) => setState(ok ? 'on' : 'blocked'), () => setState('blocked'));
      }}
    >
      <BellIcon /> {delivery ? "Notify me when it's on the way" : "Notify me when it's ready"}
    </button>
  );
}

/** "+1 Kulhad earned!" — a popup when this order's kulhad lands; it leads to the card in My account. */
function KulhadEarned({ stamps, chai, onClose }: { stamps: number; chai?: Status['rewardChai']; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  const done = stamps >= KULHADS_FOR_REWARD;
  const toGo = KULHADS_FOR_REWARD - stamps;
  return (
    <dialog ref={ref} className={done ? 'kulhad-pop done' : 'kulhad-pop'} aria-labelledby="kp-title" onClose={onClose}>
      <button className="icon-button kp-close" aria-label="Close" onClick={() => ref.current?.close()}>
        <CloseIcon />
      </button>
      <div className="kp-art">{done ? <GiftIcon size={46} /> : <KulhadIcon />}</div>
      <h2 id="kp-title">{done ? 'Your FREE Large Chai is ready!' : '+1 Kulhad earned!'}</h2>
      <p>
        {done
          ? `All ${KULHADS_FOR_REWARD} kulhads collected. 1 Large ${chai?.name ?? 'Chai'} is on us.`
          : `${stamps} of ${KULHADS_FOR_REWARD} collected. ${toGo === 1 ? 'One more order' : `${toGo} more`} and a Large Chai is FREE.`}
      </p>
      <ol className="kp-dots" aria-hidden="true">
        {Array.from({ length: KULHADS_FOR_REWARD }, (_, i) => (
          <li key={i} className={i < stamps ? (i === Math.min(stamps, KULHADS_FOR_REWARD) - 1 ? 'on new' : 'on') : ''} />
        ))}
      </ol>
      <button
        className="primary"
        onClick={() => {
          save('showLanded', true); // the card stamps the new kulhad in when it opens
          navigate('/me');
        }}
      >
        {done ? 'See my free chai' : 'See my card'}
      </button>
    </dialog>
  );
}

function Alarm({ token, title, hint, onClose }: { token: number; title: string; hint: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="ready-alarm" aria-labelledby="alarm-title" onClose={onClose}>
      <CheckIcon size={64} />
      <p className="alarm-token num">#{token}</p>
      <h2 id="alarm-title">{title}</h2>
      <p>{hint}</p>
      <button className="primary" autoFocus onClick={() => ref.current?.close()}>
        OK
      </button>
    </dialog>
  );
}
