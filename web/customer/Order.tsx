import { useEffect, useState, type ReactNode } from 'react';
import { api, watchOrder, type ApiError } from '../api.ts';
import {
  BellIcon,
  CheckIcon,
  CloseIcon,
  CrossCircleIcon,
  FlameIcon,
  GiftIcon,
  KulhadIcon,
  PhoneIcon,
  ReceiptIcon,
  Splash,
  TableIcon,
  VolumeIcon,
  WalletIcon,
} from '../icons.tsx';
import { Link, navigate } from '../nav.tsx';
import { enablePush, pushKey, pushSupported, refreshPush } from '../push.ts';
import { playDing, soundUnlocked, unlockSound } from '../sound.ts';
import { save } from '../storage.ts';
import { KULHADS_FOR_REWARD } from '../../server/pricing.ts';
import { SIZE_NAMES, type Me, type Status } from './cart.ts';
import { useDialog } from './dialog.ts';
import { isLive } from './flow.ts';
import { BirthdayAsk } from './Me.tsx';

type PublicOrder = {
  token: number;
  table: number | null; // null for old rows
  status: string;
  name: string;
  note: string;
  discount: number;
  discountKind: 'coupon' | 'birthday' | 'free_chai' | null;
  couponCode: string | null;
  paymentMethod: 'cash' | 'upi' | 'online' | null;
  stamped: number;
  yours: boolean; // placed from this phone
  total: number;
  createdAt: number;
  lines: { name: string; size: 'S' | 'M' | 'L' | null; qty: number; unitPrice: number }[];
};

// Progress: status is always text + icon, never colour alone. While ready, the last step reads "Coming to your table".
const STEPS: { status: string; label: string; icon: ReactNode }[] = [
  { status: 'new', label: 'Received', icon: <ReceiptIcon /> },
  { status: 'preparing', label: 'Preparing', icon: <FlameIcon /> },
  { status: 'ready', label: 'Served', icon: <TableIcon /> },
];

const HEADLINE: Record<string, string> = {
  new: 'We have your order. The kitchen will start it shortly.',
  preparing: 'Your order is being prepared.',
  ready: 'Ready! Coming to your table.',
  completed: 'Served. Enjoy!',
  cancelled: 'This order was cancelled.',
};

type Props = { id: string; me?: Me; refreshMe: () => Promise<unknown> | void; status?: Status };

export function OrderPage({ id, me, refreshMe, status: shop }: Props) {
  const [order, setOrder] = useState<PublicOrder>();
  const [problem, setProblem] = useState<'missing' | 'offline'>();
  const [liveStatus, setLiveStatus] = useState<string>();
  const [alarm, setAlarm] = useState(false);
  const [earned, setEarned] = useState(false); // handed over while open: maybe a kulhad to celebrate
  const [soundReady, setSoundReady] = useState(soundUnlocked);

  useEffect(() => {
    let last: string | undefined;
    let retry = 0;
    // "Not found" only when the cafe's server says so. Without internet the order is fine: keep trying.
    const fetchOrder = (): Promise<void> =>
      api<PublicOrder>(`/orders/${id}`).then(
        (o) => {
          setOrder(o);
          setProblem(undefined);
        },
        (e: ApiError) => {
          if (e.status === 404) return setProblem('missing');
          setProblem('offline');
          retry = window.setTimeout(fetchOrder, 4_000);
        },
      );
    fetchOrder();
    const stop = watchOrder(id, (status) => {
      const changed = last && last !== status;
      // Ring only on the change while this page is open, not when opening an order that is already ready.
      if (status === 'ready' && changed) {
        setAlarm(true);
        playDing(3).catch(() => {});
        navigator.vibrate?.([400, 200, 400, 200, 800]);
      }
      // Served: a kulhad may land now. Fetch the order and the card again, then show the popup.
      if (changed && status === 'completed') {
        setAlarm(false); // it's on the table: "it's coming" is old news
        Promise.all([fetchOrder(), refreshMe()]).then(() => setEarned(true));
      }
      if (changed && status === 'cancelled') refreshMe(); // a free chai in it is theirs again
      last = status;
      setLiveStatus(status);
    });
    return () => {
      stop();
      clearTimeout(retry);
    };
  }, [id]);

  if (problem === 'missing')
    return (
      <main className="page message">
        <h1>We couldn't find this order</h1>
        <p>The link may be incomplete. Your past orders are in My account.</p>
        <Link to="/me" className="button primary">
          My account
        </Link>
        <Link to="/menu" className="button">
          See the menu
        </Link>
      </main>
    );
  if (!order)
    return problem ? (
      <main className="page message">
        <h1>No internet right now</h1>
        <p role="alert">Your order is safe. This page opens by itself as soon as you're back online.</p>
      </main>
    ) : (
      <Splash />
    );

  const status = liveStatus ?? order.status;
  const live = isLive(status);
  // Served: every step done.
  const stepIndex = status === 'completed' ? STEPS.length : STEPS.findIndex((s) => s.status === status);
  const failed = status === 'cancelled';
  const paidOnline = order.paymentMethod === 'online';
  const tel = shop?.cafe.phone.replace(/[^+\d]/g, '');

  const payment =
    order.total === 0
      ? order.discountKind === 'free_chai'
        ? 'Nothing to pay (Kulhad Club)'
        : 'Nothing to pay'
      : paidOnline
        ? 'Paid online'
        : order.paymentMethod
          ? `Paid (${order.paymentMethod.toUpperCase()})`
          : failed
            ? null
            : status === 'completed'
              ? 'Paid at counter'
              : 'Pay at counter: cash or UPI, when you leave';

  return (
    <main className="page order">
      <section className={`token-block status-${status}`}>
        <p className="token num">#{order.token}</p>
        <p className="token-hint">{order.table ? `Table ${order.table}` : 'Your order number'}</p>
        <p className="headline" role="status">
          {failed && <CrossCircleIcon size={24} />}
          {HEADLINE[status] ?? ''}
        </p>
        {!failed && (
          <ol className="progress">
            {STEPS.map((s, i) => (
              <li key={s.status} className={i < stepIndex ? 'done' : i === stepIndex ? 'now' : ''}>
                <span className="progress-mark">{i < stepIndex ? <CheckIcon size={20} /> : s.icon}</span>
                <span>
                  {status === 'ready' && s.status === 'ready' ? 'Coming to your table' : s.label}
                  {i === stepIndex && <span className="visually-hidden"> (now)</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
        {order.yours && live && <NotifyButton />}
        {live && !soundReady && status !== 'ready' && (
          <button
            className="text-button"
            onClick={() => {
              unlockSound();
              setSoundReady(true);
            }}
          >
            <VolumeIcon size={20} /> Turn on the sound for the ready alert
          </button>
        )}
      </section>

      {order.yours && me?.askBirthday && live && <BirthdayAsk onDone={refreshMe} />}

      <section className="block bill">
        <h2>{order.name}'s order</h2>
        <dl className="bill-lines">
          {order.lines.map((l, i) => (
            <div key={i}>
              <dt>
                {l.name}
                {l.size && ` (${SIZE_NAMES[l.size]})`} × {l.qty}
              </dt>
              <dd>{l.unitPrice ? `₹${l.unitPrice * l.qty}` : 'FREE'}</dd>
            </div>
          ))}
          {order.discount > 0 && (
            <div className="good">
              <dt>{order.discountKind === 'coupon' ? `Coupon ${order.couponCode}` : 'Birthday offer'}</dt>
              <dd>−₹{order.discount}</dd>
            </div>
          )}
          <div className="bill-total">
            <dt>Total</dt>
            <dd className="num">₹{order.total}</dd>
          </div>
        </dl>
        {payment && (
          <p className={payment.startsWith('Pay ') ? 'paid-how' : 'paid-how good'}>
            {payment.startsWith('Pay ') ? <WalletIcon size={20} /> : <CheckIcon size={20} />} {payment}
          </p>
        )}
        {order.note && <p className="muted">Note: {order.note}</p>}
      </section>

      <div className="order-actions">
        <Link to="/menu" className="button primary">
          Order something else
        </Link>
        {tel && (
          <a href={`tel:${tel}`} className="button">
            <PhoneIcon /> Call cafe
          </a>
        )}
      </div>

      {alarm && <Alarm token={order.token} table={order.table} onClose={() => setAlarm(false)} />}
      {earned && !alarm && order.yours && order.stamped > 0 && me?.verified && (
        <KulhadEarned stamps={me.stamps ?? 0} chai={shop?.rewardChai} onClose={() => setEarned(false)} />
      )}
    </main>
  );
}

/** One clear button: "Notify me when it's ready". Hidden where push can't work (e.g. iPhone outside the Home Screen). */
function NotifyButton() {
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
      <p className="good">
        <CheckIcon size={20} /> We'll send you a notification
      </p>
    );
  if (state === 'blocked') return <p className="muted">Notifications are off in this browser — keep this page open instead.</p>;
  return (
    <button
      onClick={() => {
        unlockSound();
        enablePush().then((ok) => setState(ok ? 'on' : 'blocked'), () => setState('blocked'));
      }}
    >
      <BellIcon /> Notify me when it's ready
    </button>
  );
}

/** "+1 Kulhad earned!" — a popup when this order's kulhad lands; it leads to the card in My account. */
function KulhadEarned({ stamps, chai, onClose }: { stamps: number; chai?: Status['rewardChai']; onClose: () => void }) {
  const { props, close } = useDialog(onClose);
  const done = stamps >= KULHADS_FOR_REWARD;
  const toGo = KULHADS_FOR_REWARD - stamps;
  return (
    <dialog {...props} className={done ? 'kulhad-pop done' : 'kulhad-pop'} aria-labelledby="kp-title">
      <button className="icon-button kp-close" aria-label="Close" onClick={close}>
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

/** The in-page alarm when the order is ready: same words as the ready push. */
function Alarm({ token, table, onClose }: { token: number; table: number | null; onClose: () => void }) {
  const { props, close } = useDialog(onClose);
  return (
    // Full screen, so there is no "outside" to tap: only OK (or Back) closes it.
    <dialog {...props} onClick={undefined} className="ready-alarm" aria-labelledby="alarm-title">
      <CheckIcon size={72} />
      <h2 id="alarm-title">
        #{token} is ready{table ? ` — it's coming to Table ${table}.` : '.'}
      </h2>
      <button className="primary" autoFocus onClick={close}>
        OK
      </button>
    </dialog>
  );
}
