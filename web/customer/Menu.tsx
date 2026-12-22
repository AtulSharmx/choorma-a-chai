import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KULHADS_FOR_REWARD, unitPrice, type CartLine, type MenuItem, type Size } from '../../server/pricing.ts';
import { to12h } from '../../server/time.ts';
import { watchOrder } from '../api.ts';
import {
  CheckIcon,
  ChevronIcon,
  ClockIcon,
  CloseIcon,
  FlameIcon,
  GiftIcon,
  KulhadIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
  TableIcon,
  TagIcon,
  UserIcon,
} from '../icons.tsx';
import { Link } from '../nav.tsx';
import { load } from '../storage.ts';
import { addLine, cartTotal, itemCount, MAX_QTY, priceLabel, roomFor, SIZE_NAMES, type Me, type Status } from './cart.ts';
import { useDialog, useJustOpened } from './dialog.ts';
import { activeOrder, closedText, isLive, menuLink, SCAN_TEXT, trackerText } from './flow.ts';
import { claimReward, initialOf } from './Me.tsx';

const HIGHLIGHT = 'Choorma Special';

type Props = {
  menu: MenuItem[];
  cart: CartLine[];
  setCart: (c: CartLine[]) => void;
  status: Status;
  me?: Me;
  refreshMe: () => void;
  table: number | null;
};

export function Menu({ menu, cart, setCart, status, me, refreshMe, table }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<MenuItem | null>(null);
  const categories = [...new Set(menu.map((i) => i.category))].sort((a, b) => +(b === HIGHLIGHT) - +(a === HIGHLIGHT));
  const q = query.trim().toLowerCase();
  const shown = q ? menu.filter((i) => i.name.toLowerCase().includes(q)) : menu;
  const inCart = (id: number) => itemCount(cart.filter((l) => l.itemId === id));
  const sectionId = (c: string) => `cat-${categories.indexOf(c)}`;
  // Orders come only from a table: opened without its QR (website, shared link), the menu is for reading.
  const closedNow = closedText(status);
  const closed = closedNow ?? (table ? null : SCAN_TEXT);
  const live = me ? activeOrder(me.orders) : null;
  const initial = initialOf(load('customer', { name: '' }).name || me?.name);
  const { active, jumpTo } = useSections(categories, sectionId);

  // Links from the website open an item, or jump to a section.
  useEffect(() => {
    if (!location.search) return;
    const { item, category } = menuLink(location.search, menu);
    if (item) setOpen(item);
    if (category) document.getElementById(sectionId(category))?.scrollIntoView({ behavior: 'instant' });
    history.replaceState(null, '', location.pathname); // a reload shouldn't open it again
  }, []);

  // The latest price and sold-out state. Taken off the menu meanwhile: the sheet goes too.
  const openItem = open && menu.find((i) => i.id === open.id);

  const Row = ({ item }: { item: MenuItem }) => (
    <button className="row" onClick={() => setOpen(item)} disabled={!!item.sold_out}>
      <Photo item={item} />
      <span className="row-text">
        <span className="item-name">{item.name}</span>
        <span className="price">{priceLabel(item)}</span>
        <Diet diet={item.diet} />
      </span>
      <AddTag item={item} qty={inCart(item.id)} off={!!closed} />
    </button>
  );

  return (
    <div className="menu-page">
      <header className="app-head">
        <img src="/icon.svg" width="38" height="38" alt="" />
        <div className="brand-text">
          <h1>{status.cafe.name}</h1>
          <span className={status.closedReason ? 'open-state closed' : 'open-state'}>
            {status.closedReason ? (
              'Closed'
            ) : (
              <span>
                Open<span className="wide-only"> · orders</span> till {to12h(status.lastOrderTime)}
              </span>
            )}
          </span>
        </div>
        {/* Kulhad Club progress, always in sight (opens the card). */}
        {me?.verified && !me.freeChai && !!me.stamps && (
          <Link to="/me" className="kulhad-chip" aria-label={`Kulhad Club: ${me.stamps} of ${KULHADS_FOR_REWARD} kulhads`}>
            <KulhadIcon />
            {me.stamps}/{KULHADS_FOR_REWARD}
          </Link>
        )}
        <Link to="/me" className="profile-button" aria-label={me?.freeChai ? 'My account: free chai ready' : 'My account'}>
          {initial || <UserIcon />}
          {me?.freeChai && (
            <span className="reward-dot" aria-hidden="true">
              <GiftIcon size={13} />
            </span>
          )}
        </Link>
      </header>

      {/* Under the header, on the same green: which table, or why ordering is off. */}
      <div className="menu-top">
        <p className="situation" role="status">
          {closedNow ? <ClockIcon size={22} /> : <TableIcon size={22} />}
          {closed ?? (
            <span>
              <b>Table {table}</b> We'll bring your order here.
            </span>
          )}
        </p>
        {me?.freeChai && status.rewardChai && !closed && (
          <div className="reward-strip">
            <GiftIcon size={24} />
            <p>
              <b>Your FREE Large Chai is ready</b>
              With this order, or on its own.
            </p>
            <button onClick={claimReward}>Add free</button>
          </div>
        )}
        <label className="search">
          <span className="visually-hidden">Search the menu</span>
          <SearchIcon size={20} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chai, coffee, maggie…"
            enterKeyHint="search"
          />
        </label>
      </div>

      {!q && <Tabs {...{ categories, active, jumpTo }} />}

      <main className="menu-body">
        {status.offerBanner && !q && (
          <p className="offer-strip">
            <TagIcon size={20} /> {status.offerBanner}
          </p>
        )}
        {categories
          .filter((c) => shown.some((i) => i.category === c))
          .map((c) => {
            const items = shown.filter((i) => i.category === c);
            return (
              <section key={c} id={sectionId(c)} className="menu-section">
                <h2>{c}</h2>
                {c === HIGHLIGHT && !q ? (
                  <div className="specials">
                    {items.map((i) => (
                      <button key={i.id} className="special" onClick={() => setOpen(i)} disabled={!!i.sold_out}>
                        <Photo item={i} />
                        <span className="item-name">{i.name}</span>
                        <Diet diet={i.diet} />
                        <span className="special-foot">
                          <span className="price">{priceLabel(i)}</span>
                          <AddTag item={i} qty={inCart(i.id)} off={!!closed} />
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <ul className="rows">
                    {items.map((i) => (
                      <li key={i.id}>{Row({ item: i })}</li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        {shown.length === 0 && (
          <div className="empty">
            <p>Nothing on the menu matches “{query.trim()}”.</p>
            <button onClick={() => setQuery('')}>See the whole menu</button>
          </div>
        )}
        <footer className="menu-foot">
          <p>Photos are for reference only.</p>
          {/* Plain links: these pages are the website, not part of this app. */}
          <nav aria-label="About the cafe">
            <a href="/">About the cafe</a>
            <a href="/contact">Contact</a>
            <a href="/terms">Terms</a>
            <a href="/privacy">Privacy</a>
            <a href="/refund">Refunds</a>
          </nav>
        </footer>
      </main>

      {/* Bottom, in thumb reach: the live order to track, then the cart. */}
      {(live || cart.length > 0) && (
        <div className="bottom-bar">
          {live && <OrderTracker order={live} onChange={refreshMe} />}
          {cart.length > 0 && (
            <Link to="/cart" className="button primary cart-bar">
              <span>
                View cart
                <small>
                  {itemCount(cart)} {itemCount(cart) === 1 ? 'item' : 'items'}
                </small>
              </span>
              <span className="num">₹{cartTotal(cart, menu)}</span>
              <ChevronIcon size={20} />
            </Link>
          )}
        </div>
      )}

      {openItem && (
        <ItemSheet
          key={`${openItem.id}-${openItem.price === null}`} // one price became S/M/L, or back: start the sheet again
          item={openItem}
          cart={cart}
          closed={closed}
          onClose={() => setOpen(null)}
          onAdd={(line) => setCart(addLine(cart, line))}
        />
      )}
    </div>
  );
}

/** Which section is on screen, and a way to jump to one (the tab lights up at once, not section by section on the way). */
function useSections(categories: string[], sectionId: (c: string) => string) {
  const [active, setActive] = useState(categories[0]);
  const jumping = useRef(0); // a timer while a jump is scrolling
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      if (jumping.current) return;
      const line = 140; // just under the sticky header and tabs
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      const above = categories.filter((c) => (document.getElementById(sectionId(c))?.getBoundingClientRect().top ?? Infinity) <= line);
      setActive((atEnd && scrollY > 0 ? categories.at(-1) : above.at(-1)) ?? categories[0]);
    };
    const onScroll = () => (frame ||= requestAnimationFrame(look));
    addEventListener('scroll', onScroll, { passive: true });
    return () => {
      removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [categories.join()]);
  const jumpTo = (c: string) => {
    clearTimeout(jumping.current);
    jumping.current = window.setTimeout(() => (jumping.current = 0), 900);
    setActive(c);
    document.getElementById(sectionId(c))?.scrollIntoView();
  };
  return { active, jumpTo };
}

function Tabs({ categories, active, jumpTo }: { categories: string[]; active: string; jumpTo: (c: string) => void }) {
  const nav = useRef<HTMLElement>(null);
  // Keep the lit tab in view as the page scrolls. Only the tab row moves, never the page.
  useEffect(() => {
    const tab = nav.current?.querySelector<HTMLElement>('[aria-current]');
    if (tab) nav.current!.scrollTo({ left: tab.offsetLeft - (nav.current!.clientWidth - tab.offsetWidth) / 2 });
  }, [active]);
  return (
    <nav className="tabs" aria-label="Menu sections" ref={nav}>
      {categories.map((c) => (
        <button key={c} aria-current={c === active || undefined} onClick={() => jumpTo(c)}>
          {c}
        </button>
      ))}
    </nav>
  );
}

/** The shape of the menu while it loads, so nothing jumps when it arrives. */
export const MenuSkeleton = ({ table }: { table: number | null }) => (
  <div className="menu-page" aria-busy="true">
    <header className="app-head">
      <img src="/icon.svg" width="38" height="38" alt="" />
      <div className="brand-text">
        <h1>Choorma à Chai</h1>
        <span className="open-state loading">Opening the menu…</span>
      </div>
    </header>
    <div className="menu-top">
      {table && (
        <p className="situation">
          <TableIcon size={22} />
          <span>
            <b>Table {table}</b> We'll bring your order here.
          </span>
        </p>
      )}
      <span className="search" />
    </div>
    <div className="menu-body">
      <div className="menu-section" aria-hidden="true">
        <ul className="rows">
          {Array.from({ length: 7 }, (_, i) => (
            <li key={i} className="row bones">
              <span className="photo" />
              <span className="row-text">
                <i style={{ width: `${62 - (i % 3) * 11}%` }} />
                <i style={{ width: '26%' }} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  </div>
);

const TRACKER_ICON: Record<string, ReactNode> = {
  new: <ClockIcon size={22} />,
  preparing: <FlameIcon size={22} />,
  ready: <CheckIcon size={22} />,
};

/** The live order as a card at the bottom of the menu, kept up to date. Tapping it opens the order. */
function OrderTracker({ order, onChange }: { order: { id: string; token: number; status: string }; onChange: () => void }) {
  const [status, setStatus] = useState(order.status);
  useEffect(() => {
    let last = order.status;
    setStatus(last);
    return watchOrder(order.id, (now) => {
      setStatus(now);
      if (now !== last && !isLive(now)) onChange(); // served: a kulhad may have landed, and an older order may still be live
      last = now;
    });
  }, [order.id]);
  if (!isLive(status)) return null;
  const { title, stage } = trackerText({ token: order.token, status });
  return (
    <Link to={`/order/${order.id}`} className={`order-tracker status-${status}`}>
      <span className="tracker-icon">{TRACKER_ICON[status]}</span>
      <span className="tracker-text" role="status">
        <b>{title}</b>
        <span>{stage}</span>
      </span>
      <span className="tracker-cta">
        Track <ChevronIcon size={16} />
      </span>
    </Link>
  );
}

const DIET_TEXT: Record<string, string> = { veg: 'Veg', egg: 'Egg', nonveg: 'Non-veg' };

/** Food type, only when the owner has set it: mark + word, never colour alone. */
function Diet({ diet }: { diet: string | null }) {
  if (!diet || !DIET_TEXT[diet]) return null;
  return (
    <span className={`diet diet-${diet}`}>
      <span className="diet-mark" aria-hidden="true" />
      {DIET_TEXT[diet]}
    </span>
  );
}

function AddTag({ item, qty, off }: { item: MenuItem; qty: number; off: boolean }) {
  if (item.sold_out) return <span className="tag sold">Sold out</span>;
  // key: the little bounce replays each time the count changes
  return (
    <span key={qty} className={qty ? 'tag added' : off ? 'tag off' : 'tag'}>
      {qty ? `${qty} added` : 'Add'}
    </span>
  );
}

function Photo({ item }: { item: MenuItem }) {
  return item.photo ? (
    <img className="photo" src={item.photo} alt="" loading="lazy" decoding="async" />
  ) : (
    <span className="photo placeholder">
      <KulhadIcon />
    </span>
  );
}

type SheetProps = { item: MenuItem; cart: CartLine[]; closed: string | null; onClose: () => void; onAdd: (l: CartLine) => void };

function ItemSheet({ item, cart, closed, onClose, onAdd }: SheetProps) {
  const { props, close } = useDialog(onClose);
  const justOpened = useJustOpened(500);
  const sized = item.price === null;
  const [size, setSize] = useState<Size | undefined>(sized ? 'M' : undefined);
  const [wanted, setQty] = useState(1);
  const room = roomFor(cart, item.id, size);
  const qty = Math.max(1, Math.min(wanted, room));
  const no = closed ?? (item.sold_out ? 'Sold out right now' : room < 1 ? `${MAX_QTY} in your cart already, the most for one item` : null);

  return (
    <dialog {...props} className="sheet" aria-labelledby="sheet-title">
      <div className="sheet-body">
        <button className="icon-button sheet-close" aria-label="Close" onClick={close}>
          <CloseIcon />
        </button>
        {item.photo && <img className="sheet-photo" src={item.photo} alt="" />}
        <div className="sheet-head">
          <h2 id="sheet-title">{item.name}</h2>
          {!sized && <span className="price">{priceLabel(item)}</span>}
        </div>
        <Diet diet={item.diet} />
        {item.description && <p className="muted">{item.description}</p>}
        {sized && (
          <fieldset className="sizes">
            <legend>Size</legend>
            {(['S', 'M', 'L'] as const).map((s) => (
              <label key={s}>
                <input type="radio" name="size" checked={size === s} onChange={() => setSize(s)} />
                <span>
                  {SIZE_NAMES[s]}
                  <b>₹{unitPrice(item, s)}</b>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {no ? (
          <p className="sheet-no" role="status">
            {no}
          </p>
        ) : (
          <div className="sheet-foot">
            <Stepper value={qty} onChange={setQty} min={1} max={room} label={`Quantity of ${item.name}`} />
            <button
              className="primary"
              onClick={() => {
                if (justOpened()) return;
                onAdd({ itemId: item.id, size, qty });
                close();
              }}
            >
              Add <span className="num">₹{unitPrice(item, size) * qty}</span>
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}

export function Stepper(p: { value: number; onChange: (n: number) => void; min: number; max?: number; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={p.label}>
      <button type="button" aria-label="One less" onClick={() => p.onChange(p.value - 1)} disabled={p.value <= p.min}>
        <MinusIcon size={18} />
      </button>
      <span aria-live="polite">{p.value}</span>
      <button type="button" aria-label="One more" onClick={() => p.onChange(p.value + 1)} disabled={p.value >= (p.max ?? MAX_QTY)}>
        <PlusIcon size={18} />
      </button>
    </div>
  );
}
