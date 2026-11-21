import { useEffect, useRef, useState } from 'react';
import { unitPrice, type CartLine, type MenuItem } from '../../server/pricing.ts';
import { api } from '../api.ts';
import { BackIcon, CheckIcon, ChevronIcon, GiftIcon, TagIcon } from '../icons.tsx';
import { Link, navigate } from '../nav.tsx';
import { loadCheckout, openCheckout, type PayStart } from '../pay.ts';
import { unlockSound } from '../sound.ts';
import { load, save } from '../storage.ts';
import { cartTotal, itemCount, SIZE_NAMES, type LastOrder, type Me, type Status } from './cart.ts';
import { checkoutProblem, closedText } from './flow.ts';
import { Stepper } from './Menu.tsx';

type Props = {
  menu: MenuItem[];
  cart: CartLine[];
  setCart: (c: CartLine[]) => void;
  status?: Status;
  me?: Me;
  table: number | null; // null = no valid table yet: the checkout asks for it
  setTable: (t: number) => void;
  onPlaced: () => void;
};

type Discount = { kind: 'coupon'; code: string } | { kind: 'birthday' } | { kind: 'free_chai' }; // free_chai: Kulhad Club
type Quote = { subtotal: number; discount: number; total: number };

/** The whole checkout on one screen, top to bottom; payment is the last choice. */
export function Checkout({ menu, cart, setCart, status, me, table, setTable, onPlaced }: Props) {
  const saved = load('customer', { name: '', phone: '' });
  const [name, setName] = useState(saved.name);
  const [phone, setPhone] = useState(saved.phone);
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [pickingTable, setPickingTable] = useState(false); // "Change" was tapped
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const subtotal = cartTotal(cart, menu);
  const lineFor = (l: CartLine) => menu.find((i) => i.id === l.itemId)!;

  // ---------- offers: one per order ----------
  const [applied, setApplied] = useState<Discount | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [offerNote, setOfferNote] = useState('');
  const [couponOpen, setCouponOpen] = useState(false);
  const [code, setCode] = useState('');
  const [couponError, setCouponError] = useState('');
  const quoteFor = (discount: Discount) => api<Quote>('/orders/quote', { lines: cart, discount });

  async function apply(discount: Discount) {
    try {
      setQuote(await quoteFor(discount));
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
  // Cart changed: check the offer still fits, or take it off and say why.
  const cartKey = JSON.stringify(cart);
  useEffect(() => {
    if (!applied) return;
    setQuote(null);
    quoteFor(applied).then(setQuote, (e) => {
      setApplied(null);
      setOfferNote(`Offer removed: ${(e as Error).message}`);
    });
  }, [cartKey]);

  const total = quote ? quote.total : subtotal;
  const freeChai = applied?.kind === 'free_chai' ? status?.rewardChai : null; // the Kulhad Club chai in this order

  const addFreeChai = () => apply({ kind: 'free_chai' });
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
  // Online payment can't stay selected if it is not set up (or there is nothing to pay).
  useEffect(() => {
    if (!canPayOnline && payChoice === 'upi') setPayChoice('later');
  }, [canPayOnline]);

  const body = {
    table: table ?? undefined,
    name,
    phone,
    note,
    lines: cart,
    discount: applied ?? undefined,
  };
  const bodyKey = JSON.stringify(body);

  const baseProblem = checkoutProblem({
    items: itemCount(cart) + (freeChai ? 1 : 0),
    soldOut: cart.some((l) => lineFor(l).sold_out),
    closed: status ? closedText(status) : 'Loading…',
    table,
    name,
    phone,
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

      {/* b) the table: from its QR code, or picked here */}
      <section className="card">
        {table && !pickingTable ? (
          <p>
            <b>Table {table}</b> ·{' '}
            <button type="button" className="link-button" onClick={() => setPickingTable(true)}>
              Change
            </button>
          </p>
        ) : (
          <>
            <h2>Which table are you at?</h2>
            <div className="choices" role="radiogroup" aria-label="Which table are you at?">
              {Array.from({ length: status?.tableCount ?? 0 }, (_, i) => i + 1).map((n) => (
                <Choice
                  key={n}
                  checked={table === n}
                  onSelect={() => {
                    setTable(n);
                    setPickingTable(false);
                  }}
                  title={`Table ${n}`}
                />
              ))}
            </div>
          </>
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
              title="Pay at counter"
              hint="Cash or UPI, when you leave"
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
