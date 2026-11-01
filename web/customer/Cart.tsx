import { useEffect, useRef, useState } from 'react';
import { formatDistance } from '../../server/geo.ts';
import { unitPrice, type CartLine, type MenuItem } from '../../server/pricing.ts';
import { api } from '../api.ts';
import { BackIcon, CheckIcon, ChevronIcon, GiftIcon, PhoneIcon, PinIcon, TagIcon } from '../icons.tsx';
import { Link, navigate } from '../nav.tsx';
import { loadCheckout, openCheckout, type PayStart } from '../pay.ts';
import { unlockSound } from '../sound.ts';
import { load, save } from '../storage.ts';
import { cartTotal, itemCount, SIZE_NAMES, type LastOrder, type Me, type OrderType, type Status } from './cart.ts';
import { checkoutProblem, closedText, type CheckoutState } from './flow.ts';
import type { Located } from './location.ts';
import { Stepper } from './Menu.tsx';

type Props = {
  menu: MenuItem[];
  cart: CartLine[];
  setCart: (c: CartLine[]) => void;
  status?: Status;
  me?: Me;
  type: OrderType | null;
  setType: (t: OrderType) => void;
  located: Located; // delivery: the "Use my current location" check (shared with the menu)
  locate: () => void;
  onPlaced: () => void;
};

type Discount = { kind: 'coupon'; code: string } | { kind: 'birthday' } | { kind: 'free_chai' }; // free_chai: Kulhad Club
type Quote = { subtotal: number; discount: number; deliveryFee: number; total: number };
// What the order button needs to know about the location check.
const LOCATION: Record<Located['state'], CheckoutState['location']> = {
  idle: 'not_tried',
  checking: 'finding',
  far: 'outside',
  ok: 'inside',
  weak: 'unchecked',
  blocked: 'unchecked',
  failed: 'unchecked',
};

/** The whole checkout on one screen, top to bottom; payment is the last choice. */
export function Checkout({ menu, cart, setCart, status, me, type, setType, located, locate, onPlaced }: Props) {
  const saved = load('customer', { name: '', phone: '' });
  const savedAddress = load('address', { building: '', flat: '', landmark: '' });
  const [name, setName] = useState(saved.name);
  const [phone, setPhone] = useState(saved.phone);
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [address, setAddress] = useState(savedAddress);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const d = status?.delivery;
  const delivery = type === 'delivery' && d;
  const subtotal = cartTotal(cart, menu);
  const fee = delivery && subtotal < delivery.freeAbove ? delivery.fee : 0;
  const lineFor = (l: CartLine) => menu.find((i) => i.id === l.itemId)!;

  // ---------- offers: one per order ----------
  const [applied, setApplied] = useState<Discount | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [offerNote, setOfferNote] = useState('');
  const [couponOpen, setCouponOpen] = useState(false);
  const [code, setCode] = useState('');
  const [couponError, setCouponError] = useState('');
  const quoteFor = (discount: Discount, as = type) => api<Quote>('/orders/quote', { type: as ?? 'pickup', lines: cart, discount });

  async function apply(discount: Discount, as = type) {
    try {
      setQuote(await quoteFor(discount, as));
      setApplied(discount); // replaces any other offer
      setOfferNote('');
      setCouponError('');
      return true;
    } catch (e) {
      if (discount.kind === 'coupon') setCouponError((e as Error).message);
      else setOfferNote((e as Error).message);
      return false;
    }
  }
  const removeOffer = () => {
    setApplied(null);
    setQuote(null);
  };
  // Cart or pickup/delivery changed: check the offer still fits, or take it off and say why.
  const cartKey = JSON.stringify([cart, type]);
  useEffect(() => {
    if (!applied) return;
    setQuote(null);
    quoteFor(applied).then(setQuote, (e) => {
      setApplied(null);
      setOfferNote(`Offer removed: ${(e as Error).message}`);
    });
  }, [cartKey]);

  const total = quote ? quote.total : subtotal + fee;
  const freeChai = applied?.kind === 'free_chai' ? status?.rewardChai : null; // the Kulhad Club chai in this order

  // The free chai on its own is a pickup order (delivery has a minimum).
  function addFreeChai() {
    const as = cart.length ? type : 'pickup';
    if (!cart.length) setType('pickup');
    apply({ kind: 'free_chai' }, as);
  }
  // "Add my free chai" on the Kulhad Club card or the menu: add it once the card is known.
  useEffect(() => {
    if (!me?.freeChai || !load('claimReward', false)) return;
    save('claimReward', false);
    addFreeChai();
  }, [me?.freeChai]);

  // ---------- payment ----------
  const canPayOnline = !!status?.onlinePayment && total > 0;
  const [payChoice, setPayChoice] = useState<'later' | 'upi'>('later');
  const payUpi = canPayOnline && payChoice === 'upi';
  // Online payment can't stay selected if it is switched off or not set up.
  useEffect(() => {
    if (!canPayOnline && payChoice === 'upi') setPayChoice('later');
  }, [canPayOnline]);

  const body = {
    type: type ?? undefined,
    name,
    phone,
    note,
    lines: cart,
    discount: applied ?? undefined,
    ...(type === 'delivery' && {
      address,
      location: located.state === 'ok' ? { lat: located.lat, lng: located.lng, accuracy: located.accuracy } : undefined,
    }),
  };
  const bodyKey = JSON.stringify(body);

  const baseProblem = checkoutProblem({
    items: itemCount(cart) + (freeChai ? 1 : 0),
    soldOut: cart.some((l) => lineFor(l).sold_out),
    closed: status ? closedText(status) : 'Loading…',
    type,
    deliveryClosed: type === 'delivery' ? (status?.deliveryClosedReason ?? null) : null,
    belowMinimum: delivery ? Math.max(0, delivery.minOrder - subtotal) : 0,
    location: LOCATION[located.state],
    name,
    phone,
    building: address.building,
    flat: address.flat,
    offerPending: !!applied && !quote,
    payingOnline: false,
    paymentReady: false,
  });

  // UPI: get the checkout script and the Razorpay order ready while the form is filled in,
  // so the final tap opens Razorpay instantly (no "Pop-up blocked").
  const [prepared, setPrepared] = useState<{ key: string; pay: PayStart } | null>(null);
  const [prepError, setPrepError] = useState('');
  const [scriptReady, setScriptReady] = useState(false);
  const latestKey = useRef(bodyKey);
  latestKey.current = bodyKey;
  useEffect(() => {
    if (!payUpi) return;
    loadCheckout().then(
      () => setScriptReady(true),
      (e) => setPrepError(e.message),
    );
  }, [payUpi]);
  useEffect(() => {
    if (!payUpi || baseProblem || prepared?.key === bodyKey) return;
    setPrepError('');
    const key = bodyKey;
    const t = setTimeout(() => {
      api<{ pay: PayStart }>('/orders', { ...body, payment: 'online' }).then(
        (r) => latestKey.current === key && setPrepared({ key, pay: r.pay }),
        (e) => latestKey.current === key && setPrepError(e.message),
      );
    }, 500);
    return () => clearTimeout(t);
  }, [payUpi, baseProblem, bodyKey]);

  const problem =
    baseProblem ?? (payUpi ? prepError || (prepared?.key === bodyKey && scriptReady ? null : 'Getting UPI ready…') : null);

  function finish({ id, token }: { id: string; token: number }) {
    navigator.vibrate?.(20); // one light tap: the order went through
    save('customer', { name: name.trim(), phone: phone.trim() });
    if (type === 'delivery') save('address', address);
    save('lastOrder', { id, token, at: Date.now() } satisfies LastOrder);
    setCart([]);
    onPlaced();
    navigate(`/order/${id}`, { replace: true });
  }

  function placeOrder() {
    unlockSound(); // this tap lets the "ready" ding play later
    setError('');
    if (payUpi && prepared) {
      // Straight from the tap, so the UPI app is allowed to open.
      openCheckout(prepared.pay, { name, phone }, {
        paid: (p) => {
          setBusy(true);
          api<{ id: string; token: number }>('/orders/pay', p).then(finish, (e) => {
            setError(e.message);
            setBusy(false);
          });
        },
        closed: () => setError('Payment not finished, so the order was not placed. Tap the button to try again.'),
      });
      return;
    }
    setBusy(true);
    api<{ id: string; token: number }>('/orders', body).then(finish, (e) => {
      setError(e.message);
      setBusy(false);
    });
  }

  const setQty = (index: number, qty: number) =>
    setCart(qty === 0 ? cart.filter((_, i) => i !== index) : cart.map((l, i) => (i === index ? { ...l, qty } : l)));

  if (cart.length === 0 && !freeChai)
    return (
      <main className="page checkout">
        <header className="page-head">
          <Link to="/menu" className="icon-button" aria-label="Back to the menu">
            <BackIcon />
          </Link>
          <h1>Your order</h1>
        </header>
        <div className="card">
          <p>Your cart is empty.</p>
          {me?.freeChai && status?.rewardChai && (
            <button className="primary" onClick={addFreeChai}>
              <GiftIcon size={20} /> Order just my FREE Large Chai
            </button>
          )}
          {offerNote && <p className="error">{offerNote}</p>}
          <Link to="/menu" className={me?.freeChai ? 'button outline-button' : 'button primary'}>
            See the menu
          </Link>
        </div>
      </main>
    );

  return (
    <main className="page checkout">
      <header className="page-head">
        <Link to="/menu" className="icon-button" aria-label="Back to the menu">
          <BackIcon />
        </Link>
        <h1>Your order</h1>
      </header>

      {/* a) items */}
      <section className="card">
        <ul className="cart-lines">
          {cart.map((l, index) => {
            const item = lineFor(l);
            return (
              <li key={`${l.itemId}-${l.size}`}>
                <span className="row-text">
                  <span className="item-name">
                    {item.name}
                    {l.size && ` (${SIZE_NAMES[l.size]})`}
                  </span>
                  {item.sold_out ? (
                    <span className="error">Sold out — please remove it</span>
                  ) : (
                    <span className="num">₹{unitPrice(item, l.size) * l.qty}</span>
                  )}
                </span>
                <Stepper value={l.qty} onChange={(n) => setQty(index, n)} min={0} label={`Quantity of ${item.name}`} />
              </li>
            );
          })}
          {freeChai && (
            <li className="free-line">
              <span className="row-text">
                <span className="item-name">{freeChai.name} (Large)</span>
                <span className="num">
                  {freeChai.price && <s>₹{freeChai.price}</s>} FREE
                </span>
              </span>
              <span className="free-tag">
                <GiftIcon size={18} /> Kulhad Club
              </span>
            </li>
          )}
        </ul>
        <Link to="/menu" className="button outline-button">
          + Add more items
        </Link>
      </section>

      {/* b) pickup or delivery */}
      <section className="card">
        <h2>How do you want it?</h2>
        <div className="choices" role="radiogroup" aria-label="How do you want it?">
          <Choice checked={type === 'pickup'} onSelect={() => setType('pickup')} title="Pickup at counter" />
          <Choice
            checked={type === 'delivery'}
            onSelect={() => {
              setType('delivery');
              if (located.state === 'idle') locate(); // this tap may ask for location permission
            }}
            title="Home delivery"
            hint={d ? `Within ${formatDistance(d.radiusM)}` : undefined}
            disabled={!!status?.deliveryClosedReason}
          />
        </div>
        {status?.deliveryClosedReason && <p className="muted">{status.deliveryClosedReason}</p>}

        {type === 'delivery' && d && !status?.deliveryClosedReason && (
          <div className="delivery-box">
            {subtotal < d.minOrder ? (
              <p>
                <b>Minimum order for delivery is ₹{d.minOrder}.</b> Add ₹{d.minOrder - subtotal} more.
              </p>
            ) : fee > 0 ? (
              <div className="nudge">
                <p>
                  Add <b>₹{d.freeAbove - subtotal}</b> more for free delivery
                </p>
                <div className="meter" role="progressbar" aria-label="Towards free delivery" aria-valuemin={0} aria-valuemax={d.freeAbove} aria-valuenow={subtotal}>
                  <span style={{ width: `${(100 * subtotal) / d.freeAbove}%` }} />
                </div>
              </div>
            ) : (
              <p className="good">
                <CheckIcon size={20} /> Free delivery
              </p>
            )}

            <div className="locate" aria-live="polite">
              <LocationCheck
                located={located}
                locate={locate}
                radius={d.radiusM}
                onPickup={() => setType('pickup')}
                tel={status?.cafe.phone.replace(/[^+\d]/g, '')}
              />
            </div>

            <label>
              Building / PG name
              <input value={address.building} onChange={(e) => setAddress({ ...address, building: e.target.value })} maxLength={80} autoComplete="address-line1" />
            </label>
            <label>
              Flat / room number
              <input value={address.flat} onChange={(e) => setAddress({ ...address, flat: e.target.value })} maxLength={40} autoComplete="address-line2" />
            </label>
            <label>
              Landmark <span className="muted">(optional)</span>
              <input value={address.landmark} onChange={(e) => setAddress({ ...address, landmark: e.target.value })} maxLength={80} />
            </label>
          </div>
        )}
      </section>

      {/* c) your details */}
      <section className="card">
        <h2>Your details</h2>
        <label>
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" />
        </label>
        <label>
          Mobile number
          <input
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, ''))}
            maxLength={16}
            autoComplete="tel-national"
            placeholder="10-digit mobile number"
          />
        </label>
        {noteOpen ? (
          <label>
            Note for the kitchen <span className="muted">(optional)</span>
            <textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} rows={2} placeholder="e.g. less sugar, extra hot" />
          </label>
        ) : (
          <button type="button" className="outline-button" onClick={() => setNoteOpen(true)}>
            + Add a note for the kitchen
          </button>
        )}
      </section>

      {/* d) offers */}
      <section className="card offers">
        <h2>Offers</h2>
        {/* Kulhad Club reward: one tap, no flavour to pick. */}
        {me?.freeChai && status?.rewardChai && (
          <div className={freeChai ? 'suggest reward applied' : 'suggest reward'}>
            <GiftIcon />
            <div>
              <p>
                <b>FREE Large {status.rewardChai.name}</b> from Kulhad Club
              </p>
              {freeChai ? (
                <p className="good">
                  <CheckIcon size={18} /> Added to this order
                </p>
              ) : (
                <p className="muted">
                  {status.rewardChai.price && <s>₹{status.rewardChai.price}</s>} ₹0. Your card is complete.
                </p>
              )}
            </div>
            {freeChai ? (
              <button type="button" onClick={removeOffer}>
                Remove
              </button>
            ) : (
              <button type="button" className="reward-add" onClick={addFreeChai}>
                Add free
              </button>
            )}
          </div>
        )}
        {me?.birthdayOffer && (
          <div className={applied?.kind === 'birthday' ? 'suggest applied' : 'suggest'}>
            <TagIcon />
            <div>
              <p>
                <b>Birthday week:</b> ₹{me.birthdayOffer.amount} off on ₹{me.birthdayOffer.minOrder} or more
              </p>
              {applied?.kind === 'birthday' && (
                <p className="good">
                  <CheckIcon size={18} /> Applied
                </p>
              )}
            </div>
            {applied?.kind === 'birthday' ? (
              <button type="button" onClick={removeOffer}>
                Remove
              </button>
            ) : (
              <button type="button" onClick={() => apply({ kind: 'birthday' })}>
                Apply
              </button>
            )}
          </div>
        )}
        {offerNote && <p className="error">{offerNote}</p>}

        {applied?.kind === 'coupon' ? (
          <p className="coupon-applied">
            <span className="good">
              <CheckIcon size={18} /> {applied.code} applied — ₹{quote?.discount ?? '…'} off
            </span>
            <button type="button" className="link-button" onClick={removeOffer}>
              Remove
            </button>
          </p>
        ) : couponOpen ? (
          <form
            className="coupon-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) apply({ kind: 'coupon', code: code.trim() });
            }}
          >
            <input
              autoFocus
              aria-label="Coupon code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                setCouponError('');
              }}
              maxLength={20}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="Coupon code"
            />
            <button disabled={!code.trim()}>Apply</button>
          </form>
        ) : (
          <button type="button" className="outline-button" onClick={() => setCouponOpen(true)}>
            <TagIcon /> Have a coupon code?
            <ChevronIcon size={18} />
          </button>
        )}
        {couponError && <p className="error">{couponError}</p>}
      </section>

      {/* e) bill */}
      <section className="card">
        <h2>Bill</h2>
        <dl className="bill-lines">
          <dt>Items</dt>
          <dd className="num">₹{subtotal}</dd>
          {freeChai && (
            <>
              <dt>Large {freeChai.name} (Kulhad Club)</dt>
              <dd className="num">FREE</dd>
            </>
          )}
          {type === 'delivery' && (
            <>
              <dt>Delivery</dt>
              <dd className="num">{fee ? `₹${fee}` : 'FREE'}</dd>
            </>
          )}
          {!!quote?.discount && (
            <>
              <dt>Discount</dt>
              <dd className="num">−₹{quote.discount}</dd>
            </>
          )}
          <dt className="bill-total-row">Total</dt>
          <dd className="num bill-total-row">₹{total}</dd>
        </dl>
      </section>

      {/* f) payment, last */}
      <section className="card">
        <h2>Choose payment method</h2>
        {total === 0 ? (
          <p>
            <b>Nothing to pay.</b> This one is on us.
          </p>
        ) : (
          <div className="choices" role="radiogroup" aria-label="Choose payment method">
            <Choice
              checked={payChoice === 'later'}
              onSelect={() => setPayChoice('later')}
              title={type === 'delivery' ? 'Cash on delivery' : 'Pay on Counter'}
              hint="Cash or UPI"
            />
            <Choice
              checked={payChoice === 'upi'}
              onSelect={() => setPayChoice('upi')}
              title="Pay with UPI"
              hint={canPayOnline ? 'Google Pay, PhonePe, Paytm…' : 'Not available right now'}
              disabled={!canPayOnline}
            />
          </div>
        )}
      </section>

      {/* g) the one button */}
      <div className="bottom-bar">
        {(error || problem) && (
          <p className={error ? 'error' : 'bar-reason'} role={error ? 'alert' : 'status'}>
            {error || problem}
          </p>
        )}
        <button className="primary bar-button" onClick={placeOrder} disabled={!!problem || busy}>
          <span>
            {busy ? 'Placing order…' : total === 0 ? 'Get my free chai' : payUpi ? `Pay ₹${total} with UPI` : `Place order · ₹${total}`}
          </span>
        </button>
      </div>
    </main>
  );
}

/** "Use my current location" and what it found. */
function LocationCheck(p: { located: Located; locate: () => void; radius: number; onPickup: () => void; tel?: string }) {
  const { located, locate } = p;
  const area = formatDistance(p.radius);
  const again = (
    <button type="button" onClick={locate}>
      Check again
    </button>
  );
  const typeInstead = <p className="muted">Or just fill in your address below. The cafe will call you to confirm.</p>;
  switch (located.state) {
    case 'idle':
      return (
        <>
          <button type="button" className="locate-button" onClick={locate}>
            <PinIcon size={20} /> Use my current location
          </button>
          <p className="muted">We deliver within {area} of the cafe. Your phone's GPS checks it.</p>
        </>
      );
    case 'checking':
      return (
        <p className="locating">
          <PinIcon size={20} /> Finding you…{located.accuracy != null && ` accurate to ±${located.accuracy} m so far`}
        </p>
      );
    case 'ok':
      return (
        <>
          <p className="good">
            <CheckIcon size={20} /> You're {formatDistance(located.distance)} from the cafe. We deliver here.
          </p>
          <p className="muted locate-detail">
            GPS accurate to ±{located.accuracy} m.
            <button type="button" className="link-button" onClick={locate}>
              Check again
            </button>
          </p>
        </>
      );
    case 'far':
      return (
        <>
          <p className="error">
            You're {formatDistance(located.distance)} from the cafe. We deliver only within {area}.
          </p>
          <div className="locate-actions">
            <button type="button" className="primary" onClick={p.onPickup}>
              Switch to pickup
            </button>
            {p.tel && (
              <a className="button" href={`tel:${p.tel}`}>
                <PhoneIcon size={18} /> Call cafe
              </a>
            )}
            {again}
          </div>
        </>
      );
    case 'weak':
      return (
        <>
          <p>
            <b>Your location isn't exact yet</b> (±{located.accuracy} m). Turn on GPS or go near a window, then check again.
          </p>
          {again}
          {typeInstead}
        </>
      );
    default: // blocked or failed
      return (
        <>
          <p>{located.message}</p>
          {again}
          {typeInstead}
        </>
      );
  }
}

/** A big, obviously tappable option card (radio). */
function Choice(p: { checked: boolean; onSelect: () => void; title: string; hint?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={p.checked}
      className={p.checked ? 'choice-card selected' : 'choice-card'}
      onClick={p.onSelect}
      disabled={p.disabled}
    >
      <span className="choice-mark" aria-hidden="true">
        {p.checked && <CheckIcon size={16} />}
      </span>
      <span className="choice-text">
        <b>{p.title}</b>
        {p.hint && <small>{p.hint}</small>}
      </span>
    </button>
  );
}
