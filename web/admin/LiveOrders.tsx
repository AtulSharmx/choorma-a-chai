import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { api, ApiError, liveEvents } from '../api.ts';
import { AlertIcon, CheckIcon, ChevronIcon, ClockIcon, FlameIcon, PrinterIcon, ScreenIcon } from '../icons.tsx';
import { playDing, unlockSound } from '../sound.ts';
import { load, save } from '../storage.ts';
import { Kot, placeText, printSlips, TEST_ORDER, type SlipOrder } from './print.tsx';
import { PageHead, useAsk, useToast } from './ui.tsx';

type AdminOrder = SlipOrder & {
  id: string;
  status: 'new' | 'preparing' | 'ready';
  total: number;
  seenAt: number | null;
  paymentMethod: 'cash' | 'upi' | 'online' | null;
  discount: number;
  discountKind: 'coupon' | 'birthday' | 'free_chai' | null;
  couponCode: string | null;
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
  businessDay: string;
  today: { orders: number; sales?: number }; // sales: admin only
};
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

const COLUMNS = [
  { key: 'new', title: 'New', icon: <ClockIcon /> },
  { key: 'preparing', title: 'Preparing', icon: <FlameIcon /> },
  { key: 'ready', title: 'Ready', icon: <CheckIcon /> },
];
// The one big button: the next step for this order, and what it says while the server confirms it.
const NEXT: Record<AdminOrder['status'], { status: AdminOrder['status'] | 'completed'; label: string; busy: string }> = {
  new: { status: 'preparing', label: 'Accept', busy: 'Accepting…' },
  preparing: { status: 'ready', label: 'Mark ready', busy: 'Marking ready…' },
  ready: { status: 'completed', label: 'Served', busy: 'Serving…' },
};
// After a slip moves, the next one slides up under the finger: a second tap in the same place isn't meant for it.
const DOUBLE_TAP_MS = 600;
const DOUBLE_TAP_PX = 40;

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
  const [now, setNow] = useState(Date.now());
  const [soundOn, setSoundOn] = useStored('soundOn', true);
  const [autoPrint, setAutoPrint] = useStored('autoPrint', true);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [busy, setBusy] = useState<Record<string, string>>({}); // order id → "Accepting…" until the server confirms
  // Steps tapped but not confirmed yet: the slip shows in its new column straight away, even across refreshes.
  const [moved, setMoved] = useState<Record<string, AdminOrder['status'] | 'completed'>>({});
  const lastTap = useRef({ at: 0, x: 0, y: 0 });
  const asked = useRef(0); // refreshes are numbered: an answer that comes in late never undoes a newer one
  const shown = useRef(0);
  const { say, run, toast } = useToast();
  const { ask, dialog } = useAsk();
  const topbar = useRef<HTMLElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const known = useRef<Set<string> | null>(null);
  const settled = useRef(false); // after the first load, a slip that appears has just arrived (new, or moved column)
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

  const ding = () => {
    if (soundRef.current)
      playDing().then(
        () => setSoundBlocked(false),
        () => setSoundBlocked(true),
      );
  };

  const refresh = () => {
    const id = ++asked.current;
    return api<Live>('/admin/live').then(
      (l) => {
        if (id < shown.current) return;
        shown.current = id;
        const fresh = known.current && l.orders.some((o) => o.status === 'new' && !known.current!.has(o.id));
        known.current = new Set(l.orders.map((o) => o.id));
        if (fresh) ding();
        setLive(l);
        setOffline(false);
      },
      (e) => {
        if (e instanceof ApiError && e.status === 401) onLoggedOut();
        else if (id >= shown.current) setOffline(true);
      },
    );
  };
  /** Something changed on the server just now: answers to anything asked before this are out of date. */
  const refreshAfterChange = () => {
    shown.current = asked.current + 1;
    refresh();
  };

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

  // The rails stick just under the header, whatever height it wraps to.
  useEffect(() => {
    const bar = topbar.current!;
    const resized = new ResizeObserver(() => bar.parentElement!.style.setProperty('--topbar-h', `${bar.offsetHeight}px`));
    resized.observe(bar);
    return () => resized.disconnect();
  }, []);

  const orders = (live?.orders ?? []).flatMap((o) => {
    const to = moved[o.id];
    return to === 'completed' ? [] : [to ? { ...o, status: to } : o];
  });
  useGlide(board);
  const newCount = orders.filter((o) => o.status === 'new').length;
  const unseenCount = orders.filter((o) => o.status === 'new' && !o.seenAt).length;
  const unseen = unseenCount > 0;
  useEffect(() => onNewCount(newCount), [newCount]);
  useEffect(() => {
    if (live) settled.current = true;
  }, [live]);
  useEffect(() => {
    if (unseen) ding();
  }, [now]);

  const post = (o: AdminOrder, path: string, body: object, done?: string) =>
    run(api(`/admin/orders/${o.id}/${path}`, body), done).finally(refreshAfterChange);

  async function advance(o: AdminOrder, e: MouseEvent) {
    const tap = { at: Date.now(), x: e.clientX, y: e.clientY };
    const last = lastTap.current;
    const again = tap.at - last.at < DOUBLE_TAP_MS && Math.hypot(tap.x - last.x, tap.y - last.y) < DOUBLE_TAP_PX;
    if (busy[o.id] || again) return;
    lastTap.current = tap;
    const next = NEXT[o.status];
    const without = <T,>({ [o.id]: _, ...rest }: Record<string, T>) => rest;
    setMoved((m) => ({ ...m, [o.id]: next.status }));
    setBusy((b) => ({ ...b, [o.id]: next.busy }));
    const ok = await run(api(`/admin/orders/${o.id}/status`, { status: next.status }));
    // Saved: the order itself takes the new step. Not saved: the slip goes back to where it was.
    if (ok)
      setLive(
        (l) =>
          l && {
            ...l,
            orders:
              next.status === 'completed'
                ? l.orders.filter((x) => x.id !== o.id)
                : l.orders.map((x) => (x.id === o.id ? { ...x, status: next.status as AdminOrder['status'] } : x)),
          },
      );
    setMoved(without);
    setBusy(without);
    refreshAfterChange();
    // Print after the server confirms, so a double click on two screens prints once.
    if (ok && o.status === 'new' && autoPrint) printSlips(<Kot order={o} />);
  }

  async function cancel(o: AdminOrder) {
    const yes = await ask({
      title: `Cancel order #${o.token}?`,
      text:
        'The customer will see “Cancelled”.' +
        (o.paymentMethod === 'online' ? ' It was paid online: refund it from the Razorpay dashboard.' : ''),
      action: 'Cancel order',
      keep: 'Keep order',
      danger: true,
    });
    if (yes) post(o, 'status', { status: 'cancelled' }, `Order #${o.token} cancelled.`);
  }

  function showUnseen() {
    const smooth = matchMedia('(prefers-reduced-motion: no-preference)').matches;
    document.querySelector('.slip.unseen')?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
  }

  function open(o: AdminOrder) {
    if (o.seenAt || o.status !== 'new') return;
    setLive((l) => l && { ...l, orders: l.orders.map((x) => (x.id === o.id ? { ...x, seenAt: Date.now() } : x)) });
    // Not through run(): opening one order must not take away the message about another.
    api(`/admin/orders/${o.id}/seen`, {})
      .catch((e) => say(e.message, true))
      .finally(refreshAfterChange);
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
      <PageHead title="Live Orders" sub={day} ref={topbar}>
        <ShopSwitch
          on={live?.acceptingOrders}
          onText="Accepting orders"
          offText="Not accepting orders"
          onChange={(on) => api('/admin/switches', { acceptingOrders: on }).then(refreshAfterChange, (e) => say(e.message, true))}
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
          <button
            className="small-button"
            onClick={() => printSlips(<Kot order={{ ...TEST_ORDER, createdAt: Date.now() }} test />)}
          >
            <PrinterIcon size={18} /> Test print
          </button>
        </LaptopMenu>
      </PageHead>

      {!live && !offline && (
        <p className="loading" role="status">
          Loading orders…
        </p>
      )}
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
        <p className="banner off">
          Not accepting orders. Customers still see the menu, with “We're not taking orders right now”.
        </p>
      )}
      {soundOn && soundBlocked && (
        <button
          className="banner"
          onClick={() =>
            playDing().then(
              () => setSoundBlocked(false),
              () => {},
            )
          }
        >
          The browser blocked the order sound. Click here to turn it on.
        </button>
      )}
      {offline && (
        <p className="banner warn" role="alert">
          No connection: new orders are not coming in. Trying again…
        </p>
      )}

      {/* Only once the orders are known: never a false "No orders". The strip and the board rise together. */}
      {live && (
        <div className="board" ref={board}>
          {COLUMNS.map((col) => {
            const inColumn = orders.filter((o) => o.status === col.key);
            return (
              <section key={col.key} className={`column col-${col.key}`} aria-label={col.title}>
                <h2 className="rail">
                  {col.icon}
                  {col.title}
                  {col.key === 'new' && unseen && (
                    <button className="rail-jump" onClick={showUnseen}>
                      {unseenCount} unopened <ChevronIcon size={16} />
                    </button>
                  )}
                  <span className="count">{inColumn.length}</span>
                </h2>
                <div className="slips">
                  {inColumn.map((o) => (
                    <Slip
                      key={o.id}
                      o={o}
                      now={now}
                      arriving={settled.current}
                      action={busy[o.id] ?? (o.status === 'new' && autoPrint ? 'Accept & print' : NEXT[o.status].label)}
                      busy={!!busy[o.id]}
                      onOpen={() => open(o)}
                      onAdvance={(e) => advance(o, e)}
                      onReprint={() => printSlips(<Kot order={o} />)}
                      onCancel={() => cancel(o)}
                    />
                  ))}
                  {inColumn.length === 0 && <p className="empty-col">No orders</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {toast}
      {dialog}
    </main>
  );
}

/**
 * A slip that changes place glides there: into the next column after "Accept", or up when the one above it leaves.
 * offsetLeft/Top ignore a glide still running, so a new one starts from the right spot.
 */
function useGlide(board: { current: HTMLElement | null }) {
  const places = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const now = new Map<string, { x: number; y: number }>();
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const el of board.current?.querySelectorAll<HTMLElement>('.slip-shadow') ?? []) {
      if (!el.offsetParent) return; // the board is hidden: another screen is open
      const to = { x: el.offsetLeft, y: el.offsetTop };
      const from = places.current.get(el.dataset.id!);
      now.set(el.dataset.id!, to);
      if (calm || !from || (from.x === to.x && from.y === to.y)) continue;
      el.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: 'none' }], {
        duration: 280,
        easing: 'cubic-bezier(0.77, 0, 0.175, 1)', // --ease-in-out
      });
    }
    places.current = now;
  });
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

/** Changes what customers can do, so it says the state in words and turns red when off. Neutral until the state is known. */
function ShopSwitch(p: { on: boolean | undefined; onText: string; offText: string; onChange: (on: boolean) => void }) {
  const known = p.on !== undefined;
  return (
    <label className={!known ? 'switch shop-switch pending' : p.on ? 'switch shop-switch' : 'switch shop-switch off'}>
      <input type="checkbox" role="switch" checked={!!p.on} disabled={!known} onChange={(e) => p.onChange(e.target.checked)} />
      {!known ? 'Checking…' : p.on ? p.onText : p.offText}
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
  arriving: boolean;
  action: string;
  busy: boolean;
  onOpen: () => void;
  onAdvance: (e: MouseEvent) => void;
  onReprint: () => void;
  onCancel: () => void;
};

/**
 * How the customer chose to pay at checkout, and whether it's paid. Nothing to tap: online payments
 * arrive already paid; paying at the counter counts as paid once it's Served.
 */
function PayBox({ o }: { o: AdminOrder }) {
  const [how, paid] =
    o.total === 0
      ? [o.discountKind === 'free_chai' ? 'FREE from Kulhad Club' : 'Nothing to pay', true]
      : o.paymentMethod === 'online'
        ? ['Paid online by UPI', true]
        : o.paymentMethod // marked by hand before this screen changed
          ? [`Paid by ${o.paymentMethod === 'cash' ? 'cash' : 'UPI'}`, true]
          : ['Pay at counter', false];
  return (
    <div className={paid ? 'pay-box paid' : 'pay-box'}>
      <p className="pay-line">
        <span>{how}</span>
        <b className="num">{rupees(o.total)}</b>
      </p>
      <p className="pay-state">
        {paid ? <CheckIcon size={16} /> : <ClockIcon size={16} />}
        <b>{paid ? 'Paid.' : 'Not paid yet.'}</b> {paid ? 'Nothing to collect.' : 'Customer pays at the counter.'}
      </p>
    </div>
  );
}

/** A paper kitchen chit pinned on the rail. */
function Slip({ o, now, arriving, action, busy, onOpen, onAdvance, onReprint, onCancel }: SlipProps) {
  // Decided once, when the slip appears: a new order drops in. One that only moved glides instead (useGlide).
  const [entering, setEntering] = useState(arriving && o.status === 'new');
  const minutes = minutesSince(now, o.createdAt);
  const unseen = o.status === 'new' && !o.seenAt;
  const placed = new Date(o.createdAt).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
  return (
    <div
      data-id={o.id}
      className={entering ? 'slip-shadow arriving' : 'slip-shadow'}
      onAnimationEnd={(e) => e.target === e.currentTarget && setEntering(false)}
    >
      <article className={unseen ? 'slip unseen' : 'slip'} onClick={onOpen} onFocus={onOpen}>
        <header className="slip-head">
          <span className="slip-token num">#{o.token}</span>
          <span className="slip-table">{placeText(o)}</span>
        </header>
        <p className="slip-who">
          <span className="slip-name" title={o.name}>
            {o.name}
          </span>
          <time dateTime={new Date(o.createdAt).toISOString()}>{placed}</time>
          {/* Keeps its place once seen: the buttons below must not move under the finger that opens the order. */}
          {o.status === 'new' && <span className={unseen ? 'new-tag' : 'new-tag seen'}>New</span>}
          <span className={minutes >= LATE_MINUTES ? 'slip-age late' : 'slip-age'}>
            <ClockIcon size={16} />
            {minutes} min
          </span>
        </p>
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
        {o.discountKind && <p className="slip-offer">{offerText(o)}</p>}
        <PayBox o={o} />
        <button className="slip-next" onClick={onAdvance} disabled={busy}>
          {action}
        </button>
        <div className="slip-links">
          <button onClick={onReprint}>Reprint</button>
          <button className="cancel" onClick={onCancel}>
            Cancel order
          </button>
        </div>
      </article>
    </div>
  );
}
