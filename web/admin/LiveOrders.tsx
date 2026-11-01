import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { api, ApiError, liveEvents } from '../api.ts';
import { AlertIcon, CheckIcon, ChevronIcon, ClockIcon, FlameIcon, PinIcon, PrinterIcon, ScreenIcon } from '../icons.tsx';
import { playDing, unlockSound } from '../sound.ts';
import { load, save } from '../storage.ts';
import { formatPhone, Kot, locationText, printSlips, slipsFor, TEST_ORDER, type DeliveryInfo, type SlipOrder } from './print.tsx';

type OrderType = 'pickup' | 'delivery';
type AdminOrder = SlipOrder & {
  id: string;
  type: OrderType;
  status: 'new' | 'preparing' | 'ready' | 'out_for_delivery';
  total: number;
  seenAt: number | null;
  paymentMethod: 'cash' | 'upi' | 'online' | null;
  discount: number;
  discountKind: 'coupon' | 'birthday' | 'free_chai' | null;
  couponCode: string | null;
  delivery: DeliveryInfo | null;
};

const offerText = (o: AdminOrder) =>
  o.discountKind === 'free_chai'
    ? 'FREE Large Chai (Kulhad Club)'
    : o.discountKind === 'coupon'
      ? `Coupon ${o.couponCode} −₹${o.discount}`
      : o.discountKind === 'birthday'
        ? `Birthday offer −₹${o.discount}`
        : '';
type Live = {
  orders: AdminOrder[];
  acceptingOrders: boolean;
  deliveryEnabled: boolean;
  businessDay: string;
  today: { orders: number; sales?: number }; // sales: admin only
};
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

const COLUMNS = [
  { key: 'new', statuses: ['new'], title: 'New', icon: <ClockIcon /> },
  { key: 'preparing', statuses: ['preparing'], title: 'Preparing', icon: <FlameIcon /> },
  { key: 'ready', statuses: ['ready', 'out_for_delivery'], title: 'Ready · Out for delivery', icon: <CheckIcon /> },
];
// The one big button: the next step for this order.
const NEXT: Record<OrderType, Record<string, { status: string; label: string }>> = {
  pickup: {
    new: { status: 'preparing', label: 'Accept' },
    preparing: { status: 'ready', label: 'Mark ready' },
    ready: { status: 'completed', label: 'Collected' },
  },
  delivery: {
    new: { status: 'preparing', label: 'Accept' },
    preparing: { status: 'out_for_delivery', label: 'Out for delivery' },
    out_for_delivery: { status: 'delivered', label: 'Delivered' },
  },
};

/** The small secondary action under the big button. */
function sideAction(o: AdminOrder) {
  const refund = o.paymentMethod === 'online' ? ' It was paid online: refund it from the Razorpay dashboard.' : '';
  if (o.type === 'delivery' && o.status === 'new')
    return { label: 'Reject', status: 'cancelled', ask: `Reject order #${o.token}? The customer will see “Cancelled”.${refund}` };
  if (o.status === 'out_for_delivery')
    return {
      label: 'Customer not found',
      status: 'not_found',
      ask: `Mark #${o.token} as “customer not found / refused”? This number gets a strike. After 2 strikes, cash on delivery is switched off for it.`,
    };
  return { label: 'Cancel order', status: 'cancelled', ask: `Cancel order #${o.token}? The customer will see “Cancelled”.${refund}` };
}
const LATE_MINUTES = 10;
// `now` only ticks every 30 seconds, so an order can be newer than it.
const minutesSince = (now: number, ms: number) => Math.max(0, Math.floor((now - ms) / 60_000));
const REMIND_MS = 30_000; // ding again while a new order is still unopened
const CHECK_MS = 5_000; // orders still arrive quickly if the live connection dies or a network blocks it

function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => load(key, initial));
  return [value, (v: T) => (setValue(v), save(key, v))] as const;
}

export function LiveOrders({ onNewCount, onLoggedOut }: { onNewCount: (n: number) => void; onLoggedOut: () => void }) {
  const [live, setLive] = useState<Live>();
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState(Date.now());
  const [soundOn, setSoundOn] = useStored('soundOn', true);
  const [autoPrint, setAutoPrint] = useStored('autoPrint', true);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const known = useRef<Set<string> | null>(null);
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

  const ding = () => {
    if (soundRef.current) playDing().then(() => setSoundBlocked(false), () => setSoundBlocked(true));
  };
  const flash = (message: string) => {
    setNotice(message);
    setTimeout(() => setNotice(''), 6000);
  };

  const refresh = () =>
    api<Live>('/admin/live').then(
      (l) => {
        const fresh = known.current && l.orders.some((o) => o.status === 'new' && !known.current!.has(o.id));
        known.current = new Set(l.orders.map((o) => o.id));
        if (fresh) ding();
        setLive(l);
        setOffline(false);
      },
      (e) => (e instanceof ApiError && e.status === 401 ? onLoggedOut() : setOffline(true)),
    );

  useEffect(() => {
    refresh();
    const events = liveEvents('/api/admin/events');
    events.onopen = refresh; // also catches up after a reconnect
    events.onmessage = refresh;
    events.onerror = refresh; // refresh finds out whether we're really offline or logged out
    const check = setInterval(refresh, CHECK_MS);
    const tick = setInterval(() => setNow(Date.now()), REMIND_MS);
    const wentOffline = () => setOffline(true);
    addEventListener('offline', wentOffline);
    addEventListener('online', refresh);
    addEventListener('pointerdown', unlockSound, { once: true });
    return () => {
      events.close();
      clearInterval(check);
      clearInterval(tick);
      removeEventListener('offline', wentOffline);
      removeEventListener('online', refresh);
    };
  }, []);

  const orders = live?.orders ?? [];
  const newCount = orders.filter((o) => o.status === 'new').length;
  const unseen = orders.some((o) => o.status === 'new' && !o.seenAt);
  useEffect(() => onNewCount(newCount), [newCount]);
  useEffect(() => {
    if (unseen) ding();
  }, [now]);

  async function post(o: AdminOrder, path: string, body: object) {
    try {
      await api(`/admin/orders/${o.id}/${path}`, body);
      return true;
    } catch (e) {
      flash((e as Error).message);
      return false;
    } finally {
      refresh();
    }
  }

  async function advance(o: AdminOrder) {
    // Print after the server confirms, so a double click on two screens prints once.
    if ((await post(o, 'status', { status: NEXT[o.type][o.status].status })) && o.status === 'new' && autoPrint)
      printSlips(slipsFor(o));
  }

  function open(o: AdminOrder) {
    if (o.seenAt || o.status !== 'new') return;
    setLive((l) => l && { ...l, orders: l.orders.map((x) => (x.id === o.id ? { ...x, seenAt: Date.now() } : x)) });
    post(o, 'seen', {});
  }

  const day = live
    ? new Date(`${live.businessDay}T12:00:00Z`).toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      })
    : '';
  // The strip above the board: what the counter needs at a glance.
  const waiting = orders.filter((o) => o.status === 'new' || o.status === 'preparing');
  const longestWait = waiting.length ? Math.max(...waiting.map((o) => minutesSince(now, o.createdAt))) : null;
  const toCollect = orders.filter((o) => !o.paymentMethod).reduce((sum, o) => sum + o.total, 0);

  return (
    <main className="live">
      <header className="topbar">
        <div className="topbar-title">
          <h1>Live Orders</h1>
          <p className="muted">{day}</p>
        </div>
        <div className="topbar-controls">
          <ShopSwitch
            on={live?.acceptingOrders ?? true}
            onText="Accepting orders"
            offText="Not accepting orders"
            onChange={(on) => api('/admin/switches', { acceptingOrders: on }).then(refresh, (e) => flash(e.message))}
          />
          <ShopSwitch
            on={live?.deliveryEnabled ?? true}
            onText="Delivery on"
            offText="Delivery off"
            onChange={(on) => api('/admin/switches', { deliveryEnabled: on }).then(refresh, (e) => flash(e.message))}
          />
          <LaptopMenu warning={[!soundOn && 'Sound off', !autoPrint && 'Auto-print off'].filter(Boolean).join(', ')}>
            <Switch
              label="Sound"
              checked={soundOn}
              onChange={(on) => {
                setSoundOn(on);
                if (on) unlockSound();
              }}
            />
            <Switch label="Auto-print" checked={autoPrint} onChange={setAutoPrint} />
            <button className="small-button" onClick={() => printSlips(<Kot order={{ ...TEST_ORDER, createdAt: Date.now() }} test />)}>
              <PrinterIcon size={18} /> Test print
            </button>
          </LaptopMenu>
        </div>
      </header>

      {live && (
        <dl className="ledger">
          <Stat label="Orders today" value={String(live.today.orders)} />
          <Stat label="Waiting or preparing" value={String(waiting.length)} />
          <Stat
            label="Longest wait"
            value={longestWait == null ? '—' : `${longestWait} min`}
            late={longestWait != null && longestWait >= LATE_MINUTES}
          />
          <Stat label="To collect (unpaid)" value={rupees(toCollect)} />
          {live.today.sales != null && <Stat label="Sales today" value={rupees(live.today.sales)} />}
        </dl>
      )}

      {live && !live.acceptingOrders && (
        <p className="banner off">Not accepting orders. Customers still see the menu, with “We're not taking orders right now”.</p>
      )}
      {live && live.acceptingOrders && !live.deliveryEnabled && (
        <p className="banner off">Delivery is OFF. Customers can only choose pickup.</p>
      )}
      {soundOn && soundBlocked && (
        <button className="banner" onClick={() => playDing().then(() => setSoundBlocked(false), () => {})}>
          The browser blocked the order sound. Click here to turn it on.
        </button>
      )}
      {(notice || offline) && (
        <p className="banner warn" role="alert">
          {notice || 'No connection: new orders are not coming in. Trying again…'}
        </p>
      )}

      <div className="board">
        {COLUMNS.map((col) => {
          const inColumn = orders.filter((o) => col.statuses.includes(o.status));
          return (
            <section key={col.key} className={`column col-${col.key}`} aria-label={col.title}>
              <h2 className="rail">
                {col.icon}
                {col.title}
                <span className="count">{inColumn.length}</span>
              </h2>
              <div className="slips">
                {inColumn.map((o) => {
                  const side = sideAction(o);
                  return (
                    <Slip
                      key={o.id}
                      o={o}
                      now={now}
                      action={o.status === 'new' && autoPrint ? 'Accept & print' : NEXT[o.type][o.status].label}
                      sideLabel={side.label}
                      onOpen={() => open(o)}
                      onAdvance={() => advance(o)}
                      onReprint={() => printSlips(slipsFor(o))}
                      onSide={() => confirm(side.ask) && post(o, 'status', { status: side.status })}
                    />
                  );
                })}
                {inColumn.length === 0 && <p className="empty-col">No orders</p>}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}

function Stat({ label, value, late }: { label: string; value: string; late?: boolean }) {
  return (
    <div className={late ? 'stat late' : 'stat'}>
      <dt>{label}</dt>
      <dd className="num">
        {late && <AlertIcon size={20} />}
        {value}
      </dd>
    </div>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}: <b>{checked ? 'ON' : 'OFF'}</b>
    </label>
  );
}

/** Changes what customers can do, so it says the state in words and turns red when off. */
function ShopSwitch(p: { on: boolean; onText: string; offText: string; onChange: (on: boolean) => void }) {
  return (
    <label className={p.on ? 'switch shop-switch' : 'switch shop-switch off'}>
      <input type="checkbox" role="switch" checked={p.on} onChange={(e) => p.onChange(e.target.checked)} />
      {p.on ? p.onText : p.offText}
    </label>
  );
}

const MENU_W = 270; // .laptop-menu in admin.css

/** Settings for this laptop only, out of the way. If one that could cost an order is off, the button says so. */
function LaptopMenu({ warning, children }: { warning: string; children: ReactNode }) {
  const [place, setPlace] = useState<CSSProperties>();
  return (
    <>
      <button
        className={warning ? 'laptop-button warn' : 'laptop-button'}
        popoverTarget="laptop-menu"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const w = document.documentElement.clientWidth;
          setPlace({ top: r.bottom + 6, right: Math.max(12, Math.min(w - r.right, w - MENU_W - 12)) }); // stays on a narrow screen
        }}
      >
        {warning ? <AlertIcon size={20} /> : <ScreenIcon />}
        {warning || 'This laptop'}
        <ChevronIcon size={16} />
      </button>
      {/* The browser closes it on an outside click or Esc. */}
      <div id="laptop-menu" popover="auto" className="laptop-menu" style={place}>
        <p className="muted">Only for this laptop. Customers don't see these.</p>
        {children}
      </div>
    </>
  );
}

type SlipProps = {
  o: AdminOrder;
  now: number;
  action: string;
  sideLabel: string;
  onOpen: () => void;
  onAdvance: () => void;
  onReprint: () => void;
  onSide: () => void;
};

/**
 * How the customer chose to pay at checkout, and whether it's paid. Nothing to tap: online payments
 * arrive already paid; paying at the counter / on delivery counts as paid once it's Collected / Delivered.
 */
function PayBox({ o }: { o: AdminOrder }) {
  const [how, paid] =
    o.total === 0
      ? ['FREE from Kulhad Club', true]
      : o.paymentMethod === 'online'
        ? ['Paid online by UPI', true]
        : o.paymentMethod // marked by hand before this screen changed
          ? [`Paid by ${o.paymentMethod === 'cash' ? 'cash' : 'UPI'}`, true]
          : [o.type === 'delivery' ? 'Cash on delivery' : 'Pay at counter', false];
  return (
    <div className={paid ? 'pay-box paid' : 'pay-box'}>
      <p className="pay-line">
        <span>{how}</span>
        <b className="num">₹{o.total}</b>
      </p>
      <p className="pay-hint">
        {paid ? (
          <span className="pay-chip paid">
            <CheckIcon size={16} /> Paid
          </span>
        ) : (
          <span className="pay-chip">
            <ClockIcon size={16} /> Not paid yet
          </span>
        )}
        {paid ? 'Nothing to collect.' : o.type === 'delivery' ? 'Rider collects cash or UPI.' : 'Customer pays when collecting.'}
      </p>
    </div>
  );
}

/** A paper kitchen chit pinned on the rail. */
function Slip({ o, now, action, sideLabel, onOpen, onAdvance, onReprint, onSide }: SlipProps) {
  const minutes = minutesSince(now, o.createdAt);
  const unseen = o.status === 'new' && !o.seenAt;
  const d = o.delivery;
  const stage = d && (o.status === 'new' ? 'Waiting for accept' : o.status === 'out_for_delivery' ? 'Out for delivery' : '');
  const placed = new Date(o.createdAt).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
  return (
    <div className="slip-shadow">
      <article className={unseen ? 'slip unseen' : 'slip'} onClick={onOpen} onFocus={onOpen}>
        <header className="slip-head">
          <span className="slip-token num">#{o.token}</span>
          <span className={minutes >= LATE_MINUTES ? 'slip-age late' : 'slip-age'}>
            <ClockIcon size={18} />
            {minutes} min
          </span>
        </header>
        <p className="slip-type">
          <span className={d ? 'type-tag delivery' : 'type-tag'}>{o.type.toUpperCase()}</span>
          {stage && <span>{stage}</span>}
          {unseen && <span className="new-tag">NEW</span>}
        </p>
        {d && (
          <div className="slip-delivery">
            <p>
              <PinIcon size={18} />
              <span>
                {d.building}, {d.flat}
                {d.landmark && ` · ${d.landmark}`}
              </span>
            </p>
            <p className={d.distanceM == null ? 'loc-warn' : 'loc-ok'}>
              {d.distanceM == null ? <AlertIcon size={18} /> : <CheckIcon size={18} />}
              <span>
                {d.distanceM == null ? 'Location not verified: call before accepting' : `Location checked · ${locationText(d)}`}
                {d.lat != null && (
                  <>
                    {' · '}
                    <a href={`https://www.google.com/maps?q=${d.lat},${d.lng}`} target="_blank" rel="noreferrer">
                      Map
                    </a>
                  </>
                )}
              </span>
            </p>
            {d.delivered + d.failed === 0 ? (
              <div className="new-customer">
                <span className="new-tag">New customer</span>
                <a className="button call" href={`tel:+91${d.phone}`}>
                  Call customer · {formatPhone(d.phone)}
                </a>
              </div>
            ) : (
              <p>
                {d.delivered} delivered, {d.failed} failed ·{' '}
                <a href={`tel:+91${d.phone}`}>{formatPhone(d.phone)}</a>
              </p>
            )}
          </div>
        )}
        <ul className="slip-items">
          {o.lines.map((l, i) => (
            <li key={i}>
              <span>
                {l.name}
                {l.size && ` ${l.size}`}
                {l.free && <span className="free-badge"> FREE</span>}
              </span>
              <b>×{l.qty}</b>
            </li>
          ))}
        </ul>
        {o.note && <p className="slip-note">Note: {o.note}</p>}
        <p className="slip-meta">
          {o.name} · {placed}
        </p>
        {o.discountKind && <p className="slip-offer">{offerText(o)}</p>}
        <PayBox o={o} />
        <button className="slip-next" onClick={onAdvance}>
          {action}
        </button>
        <div className="slip-links">
          <button onClick={onReprint}>Reprint</button>
          <button onClick={onSide}>{sideLabel}</button>
        </div>
      </article>
    </div>
  );
}
