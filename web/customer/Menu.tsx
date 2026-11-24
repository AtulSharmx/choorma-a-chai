import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { unitPrice, type CartLine, type MenuItem, type Size } from '../../server/pricing.ts';
import { to12h } from '../../server/time.ts';
import { CheckIcon, ChevronIcon, ClockIcon, CloseIcon, FlameIcon, GiftIcon, KulhadIcon, UserIcon } from '../icons.tsx';
import { watchOrder } from '../api.ts';
import { Link } from '../nav.tsx';
import { addLine, cartTotal, itemCount, MAX_QTY, priceLabel, SIZE_NAMES, type Me, type Status } from './cart.ts';
import { KULHADS_FOR_REWARD } from '../../server/pricing.ts';
import { activeOrder, closedText, isLive, menuLink, trackerText } from './flow.ts';
import { claimReward, initialOf } from './Me.tsx';
import { load } from '../storage.ts';

const HIGHLIGHT = 'Choorma Special';

type Props = { menu: MenuItem[]; cart: CartLine[]; setCart: (c: CartLine[]) => void; status?: Status; me?: Me; table: number | null };

export function Menu({ menu, cart, setCart, status, me, table }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<MenuItem | null>(null);
  const categories = [...new Set(menu.map((i) => i.category))].sort((a, b) => +(b === HIGHLIGHT) - +(a === HIGHLIGHT));
  const q = query.trim().toLowerCase();
  const shown = q ? menu.filter((i) => i.name.toLowerCase().includes(q)) : menu;
  const inCart = (id: number) => itemCount(cart.filter((l) => l.itemId === id));
  const sectionId = (c: string) => `cat-${categories.indexOf(c)}`;
  const closedNow = status ? closedText(status) : null;
  // Orders come only from a table: opened without its QR (website, shared link), the menu is browse-only.
  const closed = closedNow ?? (status && !table ? 'To order, scan the QR code on your table.' : null);
  const live = me ? activeOrder(me.orders) : null;
  const initial = initialOf(load('customer', { name: '' }).name || me?.name);

  // The chips stick right under the header, whose height changes with the order bar.
  const head = useRef<HTMLElement>(null);
  const [headH, setHeadH] = useState(64);
  useLayoutEffect(() => {
    const el = head.current!;
    const measure = () => setHeadH(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Links from the website. Waits for the status, because a closed cafe can't open an item.
  useEffect(() => {
    if (!status || !location.search) return;
    const { item, category } = menuLink(location.search, menu);
    if (item && !item.sold_out && !closed) setOpen(item);
    if (category) document.getElementById(sectionId(category))?.scrollIntoView();
    history.replaceState(null, '', location.pathname); // a reload shouldn't open it again
  }, [status]);

  return (
    <div className="menu-page" style={{ '--head-h': `${headH}px` } as CSSProperties}>
      <header className="app-head" ref={head}>
        <div className="brand-row">
          <img src="/icon.svg" width="36" height="36" alt="" />
          <div className="brand-text">
            <h1>{status?.cafe.name ?? 'Choorma à Chai'}</h1>
            {status && (
              <span className={status.closedReason ? 'pill closed' : 'pill open'}>
                <span className="dot" aria-hidden="true" />
                {status.closedReason ? 'Closed' : `Open · orders till ${to12h(status.lastOrderTime)}`}
              </span>
            )}
            {table && <span className="pill table-pill">Table {table}</span>}
          </div>
          {/* Kulhad Club progress, always in sight (opens the card). */}
          {me?.verified && !me.freeChai && !!me.stamps && (
            <Link to="/me" className="kulhad-chip" aria-label={`Kulhad Club: ${me.stamps} of ${KULHADS_FOR_REWARD} kulhads`}>
              <KulhadIcon />
              <span className="num">
                {me.stamps}/{KULHADS_FOR_REWARD}
              </span>
            </Link>
          )}
          <Link to="/me" className="profile-button" aria-label={me?.freeChai ? 'My account: free chai ready' : 'My account'}>
            {initial ? <span className="profile-initial">{initial}</span> : <UserIcon />}
            {me?.freeChai && (
              <span className="reward-dot" aria-hidden="true">
                <GiftIcon size={14} />
              </span>
            )}
          </Link>
        </div>
      </header>

      <div className="menu-search">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search chai, coffee, maggie…"
          aria-label="Search the menu"
          enterKeyHint="search"
        />
      </div>
      {!q && (
        <nav className="chips" aria-label="Menu sections">
          {categories.map((c) => (
            <button key={c} className="chip" onClick={() => document.getElementById(sectionId(c))?.scrollIntoView()}>
              {c}
            </button>
          ))}
        </nav>
      )}

      <main className="menu-body">
        {closed && (
          <p className={closedNow ? 'strip closed-strip' : 'strip table-strip'} role="status">
            {closedNow && <ClockIcon size={20} />}
            {closed}
          </p>
        )}
        {me?.freeChai && status?.rewardChai && !closed && (
          <div className="strip reward-strip">
            <GiftIcon size={24} />
            <span>
              <b>Your FREE Large Chai is ready</b>
              <br />
              Add it to this order, or get it on its own.
            </span>
            <button className="strip-button" onClick={claimReward}>
              Add free
            </button>
          </div>
        )}
        {status?.offerBanner && <p className="strip offer-strip">{status.offerBanner}</p>}
        {categories
          .filter((c) => shown.some((i) => i.category === c))
          .map((c) =>
            c === HIGHLIGHT && !q ? (
              <section key={c} id={sectionId(c)} className="highlight">
                <h2>{c}</h2>
                <div className="cards">
                  {shown
                    .filter((i) => i.category === c)
                    .map((i) => (
                      <button key={i.id} className="card-item" onClick={() => setOpen(i)} disabled={!!i.sold_out || !!closed}>
                        <Photo item={i} />
                        <span className="item-name">{i.name}<Diet diet={i.diet} /></span>
                        <span className="item-foot">
                          <span className="num">{priceLabel(i)}</span>
                          <AddTag item={i} qty={inCart(i.id)} />
                        </span>
                      </button>
                    ))}
                </div>
              </section>
            ) : (
              <section key={c} id={sectionId(c)}>
                <h2>{c}</h2>
                <ul className="rows">
                  {shown
                    .filter((i) => i.category === c)
                    .map((i) => (
                      <li key={i.id}>
                        <button className="row" onClick={() => setOpen(i)} disabled={!!i.sold_out || !!closed}>
                          <Photo item={i} />
                          <span className="row-text">
                            <span className="item-name">{i.name}<Diet diet={i.diet} /></span>
                            <span className="num">{priceLabel(i)}</span>
                          </span>
                          <AddTag item={i} qty={inCart(i.id)} />
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ),
          )}
        {shown.length === 0 && <p className="empty">Nothing on the menu matches “{query.trim()}”.</p>}
        <p className="fine-print">Photos are for reference only.</p>
        {/* Plain links: these pages are the website, not part of this app. */}
        <nav className="menu-links" aria-label="About the cafe">
          <a href="/">About the cafe</a>
          <a href="/contact">Contact</a>
          <a href="/terms">Terms</a>
          <a href="/privacy">Privacy</a>
          <a href="/refund">Refunds</a>
        </nav>
      </main>

      {/* Bottom, in thumb reach: the live order to track, then the cart. */}
      {(live || cart.length > 0) && (
        <div className="bottom-bar">
          {live && <OrderTracker order={live} />}
          {cart.length > 0 && (
            <Link to="/cart" className="button primary bar-button">
              <span>View cart · {itemCount(cart)} {itemCount(cart) === 1 ? 'item' : 'items'}</span>
              <span className="num">₹{cartTotal(cart, menu)}</span>
            </Link>
          )}
        </div>
      )}

      {open && (
        <ItemSheet
          item={open}
          onClose={() => setOpen(null)}
          onAdd={(line) => {
            setCart(addLine(cart, line));
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}

/** "Order #22 · Preparing — Track ›", live; turmeric "Coming to your table" when it's ready. */
const TRACKER_ICON: Record<string, ReactNode> = {
  new: <ClockIcon size={22} />,
  preparing: <FlameIcon size={22} />,
  ready: <CheckIcon size={22} />,
};

/** The live order as a card at the bottom of the menu, kept up to date. Tapping it opens the order. */
function OrderTracker({ order }: { order: { id: string; token: number; status: string } }) {
  const [status, setStatus] = useState(order.status);
  useEffect(() => {
    setStatus(order.status);
    return watchOrder(order.id, setStatus);
  }, [order.id]);
  if (!isLive(status)) return null;
  const { title, stage, ready } = trackerText({ token: order.token, status });
  return (
    <Link to={`/order/${order.id}`} className={`order-tracker status-${status}`}>
      <span className="tracker-icon">{TRACKER_ICON[status]}</span>
      <span className="tracker-text">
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

function AddTag({ item, qty }: { item: MenuItem; qty: number }) {
  if (item.sold_out) return <span className="tag sold">Sold out</span>;
  // key: the little bounce replays each time the count changes
  return (
    <span key={qty} className={qty ? 'tag added' : 'tag'}>
      {qty ? `${qty} added` : 'Add'}
    </span>
  );
}

function Photo({ item }: { item: MenuItem }) {
  return item.photo ? (
    <img className="photo" src={item.photo} alt="" loading="lazy" />
  ) : (
    <span className="photo placeholder">
      <KulhadIcon />
    </span>
  );
}

function ItemSheet({ item, onClose, onAdd }: { item: MenuItem; onClose: () => void; onAdd: (l: CartLine) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const sized = item.price === null;
  const [size, setSize] = useState<Size | undefined>(sized ? 'M' : undefined);
  const [qty, setQty] = useState(1);
  useEffect(() => ref.current?.showModal(), []);

  return (
    // Native <dialog>: focus trap, Esc and the phone's back button close it.
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="sheet-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      <div className="sheet-body">
        <div className="sheet-head">
          <h2 id="sheet-title">{item.name}</h2>
          <button className="icon-button" aria-label="Close" onClick={() => ref.current?.close()}>
            <CloseIcon />
          </button>
        </div>
        {item.photo && <img className="sheet-photo" src={item.photo} alt="" />}
        {item.description && <p className="muted">{item.description}</p>}
        {sized && (
          <fieldset className="sizes">
            <legend>Size</legend>
            {(['S', 'M', 'L'] as const).map((s) => (
              <label key={s}>
                <input type="radio" name="size" checked={size === s} onChange={() => setSize(s)} />
                <span>
                  {SIZE_NAMES[s]}
                  <b className="num">₹{unitPrice(item, s)}</b>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="qty-row">
          <span>Quantity</span>
          <Stepper value={qty} onChange={setQty} min={1} label={`Quantity of ${item.name}`} />
        </div>
        <button className="primary bar-button" onClick={() => onAdd({ itemId: item.id, size, qty })}>
          <span>Add to cart</span>
          <span className="num">₹{unitPrice(item, size) * qty}</span>
        </button>
      </div>
    </dialog>
  );
}

export function Stepper(p: { value: number; onChange: (n: number) => void; min: number; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={p.label}>
      <button type="button" aria-label="One less" onClick={() => p.onChange(p.value - 1)} disabled={p.value <= p.min}>
        −
      </button>
      <span className="num" aria-live="polite">
        {p.value}
      </span>
      <button type="button" aria-label="One more" onClick={() => p.onChange(p.value + 1)} disabled={p.value >= MAX_QTY}>
        +
      </button>
    </div>
  );
}
