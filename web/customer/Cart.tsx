import { useEffect, useRef, useState, type ReactNode } from 'react';
import { unitPrice, type CartLine, type MenuItem } from '../../server/pricing.ts';
import { api, ApiError } from '../api.ts';
import { BackIcon, CheckIcon, GiftIcon, PlusIcon, TableIcon, TagIcon } from '../icons.tsx';
import { Link, navigate } from '../nav.tsx';
import { loadCheckout, openCheckout, type PayStart, type PaySuccess } from '../pay.ts';
import { unlockSound } from '../sound.ts';
import { load, loadSession, save, saveSession } from '../storage.ts';
import { cartTotal, itemCount, SIZE_NAMES, type LastOrder, type Me, type Status } from './cart.ts';
import { useJustOpened } from './dialog.ts';
import { checkoutProblem, closedText, SCAN_TEXT } from './flow.ts';
import { Stepper } from './Menu.tsx';

type Props = {
  menu: MenuItem[];
  cart: CartLine[];
  setCart: (c: CartLine[]) => void;
  status: Status;
  me?: Me;
  table: number | null; // from the table's QR; null = opened without one, so no ordering
  onPlaced: (ordered: CartLine[]) => void;
  refreshMenu: () => void;
};

type Discount = { kind: 'coupon'; code: string } | { kind: 'birthday' } | { kind: 'free_chai' }; // free_chai: Kulhad Club
type Quote = { subtotal: number; discount: number; total: number };
type Placed = { id: string; token: number };
type Paid = { pay: PaySuccess; lines: CartLine[] };

let confirmedPayment = ''; // the last Razorpay payment whose order was confirmed

/** The same order sent twice (the first answer got lost) must be cooked once: one long random key per order contents. */
function requestIdFor(contents: string) {
  const last = loadSession('orderAttempt', { contents: '', id: '' });
  if (last.contents === contents) return last.id;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  saveSession('orderAttempt', { contents, id });
  return id;
}

/** The whole checkout on one screen, top to bottom; payment is the last choice. */
export function Checkout({ menu, cart, setCart, status, me, table, onPlaced, refreshMenu }: Props) {
  // Half-filled, then "Add more items" or a reload: nothing typed is lost (until the tab closes).
  const [draft] = useState(() => ({
    note: '',
    applied: null as Discount | null,
    payChoice: 'later' as 'later' | 'upi',
    ...load('customer', { name: '', phone: '' }),
    ...loadSession('draft', {}),
    // Here for the free chai: it takes the place of the offer that was on.
    ...(me?.freeChai && load('claimReward', false) ? { applied: null } : {}),
  }));
  const [name, setName] = useState(draft.name ?? '');
  const [phone, setPhone] = useState(draft.phone ?? '');
  const [note, setNote] = useState(draft.note);
  const [noteOpen, setNoteOpen] = useState(!!draft.note);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const subtotal = cartTotal(cart, menu);
  const lineFor = (l: CartLine) => menu.find((i) => i.id === l.itemId)!;

  // ---------- offers: one per order ----------
  const [applied, setApplied] = useState(draft.applied);
  const [quote, setQuote] = useState<(Quote & { cart: string }) | null>(null);
  const [offerNote, setOfferNote] = useState('');
  const [couponOpen, setCouponOpen] = useState(false);
  const [code, setCode] = useState('');
  const [couponError, setCouponError] = useState('');
  const cartKey = JSON.stringify([cart, subtotal]);
  const asked = useRef(0); // only the answer to the latest question counts: on a slow network they can arrive out of order
  const quoteFor = async (discount: Discount) => {
    const mine = ++asked.current;
    const answer = await api<Quote>('/orders/quote', { lines: cart, discount }).catch((e: ApiError) => e);
    return mine === asked.current ? answer : null;
  };

  async function apply(discount: Discount) {
    setOfferNote('');
    setCouponError('');
    const answer = await quoteFor(discount);
    if (!answer) return;
    if (answer instanceof Error) return discount.kind === 'coupon' ? setCouponError(answer.message) : setOfferNote(answer.message);
    setQuote({ ...answer, cart: cartKey });
    setApplied(discount); // replaces any other offer
  }
  const removeOffer = () => {
    asked.current++;
    setApplied(null);
    setQuote(null);
  };
  // "Needs an order of ₹149 or more" may no longer be true.
  useEffect(() => {
    setOfferNote('');
    setCouponError('');
  }, [cartKey]);
  // Cart changed: check the offer still fits, or take it off and say why. Waits for the tapping to stop.
  const [quoteTry, setQuoteTry] = useState(0);
  useEffect(() => {
    if (!applied || quote?.cart === cartKey) return;
    if (!cart.length && applied.kind !== 'free_chai') return removeOffer();
    const timers = [
      window.setTimeout(async () => {
        const answer = await quoteFor(applied);
        if (!answer) return;
        if (!(answer instanceof Error)) return setQuote({ ...answer, cart: cartKey });
        // Only the cafe's "no" takes the offer off. A bad network doesn't: ask again.
        if (answer.status !== 400) return void timers.push(window.setTimeout(() => setQuoteTry((n) => n + 1), 3_000));
        removeOffer();
        setOfferNote(`Offer removed: ${answer.message}`);
      }, 250),
    ];
    return () => timers.forEach(clearTimeout);
  }, [cartKey, applied, quoteTry]);

  const quoted = quote?.cart === cartKey ? quote : null;
  const total = quoted ? quoted.total : subtotal;
  const checking = !!applied && !quoted;
  const freeChai = applied?.kind === 'free_chai' ? status.rewardChai : null; // the Kulhad Club chai in this order

  const addFreeChai = () => apply({ kind: 'free_chai' });
  // "Add my free chai" on the Kulhad Club card or the menu: add it once the card is known.
  useEffect(() => {
    if (!me?.freeChai || !load('claimReward', false)) return;
    save('claimReward', false);
    addFreeChai();
  }, [me?.freeChai]);

  // ---------- payment ----------
  const canPayOnline = status.onlinePayment && total > 0;
  const [payChoice, setPayChoice] = useState(draft.payChoice);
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
    total, // the server charges its own price, and says so if this one is out of date
  };
  const bodyKey = JSON.stringify(body);
  // Whatever went wrong last time was about the order as it was.
  useEffect(() => {
    saveSession('draft', { name, phone, note, applied, payChoice });
    if (!paid) setError('');
  }, [name, phone, note, applied, payChoice, cart]);

  const baseProblem = checkoutProblem({
    items: itemCount(cart) + (freeChai ? 1 : 0),
    soldOut: cart.some((l) => lineFor(l).sold_out),
    closed: closedText(status),
    table,
    name,
    phone,
    offerPending: checking,
    payingOnline: false,
    paymentReady: false,
  });

  // 409: closed meanwhile, or a price changed. Get the new menu, and ask for the offer's new total.
  function outOfDate(e: ApiError) {
    if (e.status !== 409) return;
    refreshMenu();
    setQuote(null);
    setQuoteTry((n) => n + 1);
  }

  // UPI: get the checkout script and the Razorpay order ready while the form is filled in,
  // so the final tap opens Razorpay instantly (no "Pop-up blocked").
  const [prepared, setPrepared] = useState<{ key: string; pay: PayStart } | null>(null);
  const [prepError, setPrepError] = useState('');
  const [scriptError, setScriptError] = useState('');
  const [prepTry, setPrepTry] = useState(0); // "Try again"
  const [scriptReady, setScriptReady] = useState(false);
  const latestKey = useRef(bodyKey);
  latestKey.current = bodyKey;
  useEffect(() => {
    if (!payUpi) return;
    setScriptError('');
    loadCheckout().then(
      () => setScriptReady(true),
      (e) => setScriptError(e.message),
    );
  }, [payUpi, prepTry]);
  useEffect(() => {
    if (!payUpi || baseProblem || prepared?.key === bodyKey) return;
    setPrepError('');
    const key = bodyKey;
    const t = setTimeout(() => {
      api<{ pay: PayStart }>('/orders', { ...body, payment: 'online' }).then(
        (r) => latestKey.current === key && setPrepared({ key, pay: r.pay }),
        (e) => {
          if (latestKey.current !== key) return;
          setPrepError(e.message);
          outOfDate(e);
        },
      );
    }, 500);
    return () => clearTimeout(t);
  }, [payUpi, baseProblem, bodyKey, prepTry, prepared]);
  // Left open for long, the cafe may have closed or run out: get it ready again, which checks everything again.
  useEffect(() => {
    if (!prepared) return;
    const t = setTimeout(() => setPrepared(null), 5 * 60_000);
    return () => clearTimeout(t);
  }, [prepared]);

  const upiReady = prepared?.key === bodyKey && scriptReady;
  const upiError = scriptError || prepError;
  const problem = baseProblem ?? (payUpi && !upiReady ? upiError || 'Getting UPI ready…' : null);

  function finish({ id, token }: Placed, ordered: CartLine[]) {
    navigator.vibrate?.(20); // one light tap: the order went through
    save('customer', { name: name.trim(), phone: phone.trim() });
    save('lastOrder', { id, token, at: Date.now() } satisfies LastOrder);
    saveSession('orderAttempt', null);
    saveSession('draft', null);
    save('paid', null);
    // Gone back to the menu meanwhile? They stay there: the order shows up at the bottom.
    if (location.pathname !== '/cart') return onPlaced(ordered);
    navigate(`/order/${id}`, { replace: true, together: () => onPlaced(ordered) });
  }

  // The money is taken: from here the only way is to confirm the order, never to pay a second time.
  // Kept on the phone until then, so closing the page doesn't lose it.
  const [paid, setPaid] = useState(() => load<Paid | null>('paid', null));
  useEffect(() => {
    if (paid) confirmPaid(paid);
  }, []);
  function confirmPaid(p: Paid, triesLeft = 5) {
    setPaid(p);
    save('paid', p);
    setBusy(true);
    setError('');
    api<Placed>('/orders/pay', p.pay).then((placed) => {
      // A checkout opened again meanwhile confirms it too: the ordered items leave the cart only once.
      const again = confirmedPayment === p.pay.razorpay_payment_id;
      confirmedPayment = p.pay.razorpay_payment_id;
      finish(placed, again ? [] : p.lines);
    }, (e: ApiError) => {
      const network = e.status === 0 || e.status >= 500;
      if (network && triesLeft) return setTimeout(confirmPaid, 2_000, p, triesLeft - 1);
      if (!network) save('paid', null); // the cafe's server said no: this screen still says what to do
      setError(network ? 'Your payment went through, but the order is not confirmed yet. Check your internet and tap the button.' : e.message);
      setBusy(false);
    });
  }

  const justOpened = useJustOpened(800);
  function placeOrder() {
    if (justOpened()) return;
    unlockSound(); // this tap lets the "ready" ding play later
    setError('');
    if (paid) return confirmPaid(paid);
    if (payUpi && prepared) {
      // Straight from the tap, so the UPI app is allowed to open.
      openCheckout(prepared.pay, { name, phone }, {
        paid: (pay) => confirmPaid({ pay, lines: cart }),
        closed: () => setError('Payment not finished, so the order was not placed. Tap the button to try again.'),
      });
      return;
    }
    setBusy(true);
    api<Placed>('/orders', { ...body, requestId: requestIdFor(bodyKey) }).then((placed) => finish(placed, cart), (e) => {
      setError(e.message);
      setBusy(false);
      outOfDate(e);
    });
  }

  const setQty = (index: number, qty: number) =>
    setCart(qty === 0 ? cart.filter((_, i) => i !== index) : cart.map((l, i) => (i === index ? { ...l, qty } : l)));

  const head = (
    <header className="page-head">
      <Link to="/menu" back className="icon-button" aria-label="Back to the menu">
        <BackIcon />
      </Link>
      <h1>Your order</h1>
    </header>
  );

  if (cart.length === 0 && !freeChai && !paid)
    return (
      <main className="page checkout">
        {head}
        <div className="block empty">
          <p>
            <b>Your cart is empty</b>
            Add something from the menu and it shows up here.
          </p>
          {me?.freeChai && status.rewardChai && (
            <button className="primary" onClick={addFreeChai}>
              <GiftIcon size={20} /> Order just my FREE Large Chai
            </button>
          )}
          {offerNote && <p className="error">{offerNote}</p>}
          <Link to="/menu" className={me?.freeChai ? 'button' : 'button primary'}>
            See the menu
          </Link>
        </div>
      </main>
    );

  return (
    <main className="page checkout">
      {head}

      {/* a) items */}
      <section className="block">
        <ul className="cart-lines">
          {cart.map((l, index) => {
            const item = lineFor(l);
            return (
              <li key={`${l.itemId}-${l.size}`}>
                <span className="row-text">
                  <span className="item-name">{item.name}</span>
                  {item.sold_out ? (
                    <span className="error">Sold out, please remove it</span>
                  ) : (
                    <span className="muted">
                      {l.size && `${SIZE_NAMES[l.size]}, `}₹{unitPrice(item, l.size)}
                    </span>
                  )}
                </span>
                <Stepper value={l.qty} onChange={(n) => setQty(index, n)} min={0} label={`Quantity of ${item.name}`} />
                <span className="price line-total">₹{unitPrice(item, l.size) * l.qty}</span>
              </li>
            );
          })}
          {freeChai && (
            <li className="free-line">
              <span className="row-text">
                <span className="item-name">{freeChai.name}</span>
                <span className="muted">Large, from Kulhad Club</span>
              </span>
              <span className="price">
                {freeChai.price && <s>₹{freeChai.price}</s>} FREE
              </span>
            </li>
          )}
        </ul>
        <Link to="/menu" className="text-button">
          <PlusIcon size={18} /> Add more items
        </Link>
      </section>

      {/* b) the table (only from its QR code, never picked by hand), c) your details */}
      <section className="block">
        <p className={table ? 'table-line' : 'table-line missing'}>
          <TableIcon size={24} />
          {table ? (
            <span>
              <b>Table {table}</b> We'll bring your order here.
            </span>
          ) : (
            <span>{SCAN_TEXT}</span>
          )}
        </p>
        <label className="field">
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" />
        </label>
        <label className="field">
          Mobile number
          <input
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, ''))}
            maxLength={24}
            autoComplete="tel-national"
            placeholder="10-digit mobile number"
          />
        </label>
        {noteOpen ? (
          <label className="field">
            <span>
              Note for the kitchen <span className="muted">(optional)</span>
            </span>
            <textarea autoFocus={!draft.note} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} rows={2} placeholder="e.g. less sugar, extra hot" />
          </label>
        ) : (
          <button type="button" className="text-button" onClick={() => setNoteOpen(true)}>
            <PlusIcon size={18} /> Add a note for the kitchen
          </button>
        )}
      </section>

      {/* d) offers */}
      <section className="block offers">
        <h2>Offers</h2>
        {/* Kulhad Club reward: one tap, no flavour to pick. */}
        {me?.freeChai && status.rewardChai && (
          <Suggestion
            gold
            icon={<GiftIcon />}
            title={`FREE Large ${status.rewardChai.name}`}
            hint="From Kulhad Club. Your card is complete."
            on={!!freeChai}
            add={['Add free', addFreeChai]}
            remove={removeOffer}
          />
        )}
        {me?.birthdayOffer && (
          <Suggestion
            icon={<TagIcon />}
            title={`₹${me.birthdayOffer.amount} off, it's your birthday week`}
            hint={`On orders of ₹${me.birthdayOffer.minOrder} or more`}
            on={applied?.kind === 'birthday'}
            add={['Apply', () => apply({ kind: 'birthday' })]}
            remove={removeOffer}
          />
        )}
        {offerNote && <p className="error">{offerNote}</p>}

        {applied?.kind === 'coupon' ? (
          <p className="coupon-applied">
            <CheckIcon size={20} />
            <span>
              <b>{applied.code}</b> applied{quoted ? ` — ₹${quoted.discount} off` : '…'}
            </span>
            <button type="button" className="text-button" onClick={removeOffer}>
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
          <button type="button" className="text-button" onClick={() => setCouponOpen(true)}>
            <TagIcon size={18} /> Have a coupon code?
          </button>
        )}
        {couponError && (
          <p className="error" role="alert">
            {couponError}
          </p>
        )}
      </section>

      {/* e) bill */}
      <section className="block">
        <h2>Bill</h2>
        <dl className={checking ? 'bill-lines checking' : 'bill-lines'}>
          <div>
            <dt>Items</dt>
            <dd>₹{subtotal}</dd>
          </div>
          {freeChai && (
            <div>
              <dt>Large {freeChai.name} (Kulhad Club)</dt>
              <dd>FREE</dd>
            </div>
          )}
          {!!quoted?.discount && (
            <div className="good">
              <dt>Discount</dt>
              <dd>−₹{quoted.discount}</dd>
            </div>
          )}
          <div className="bill-total">
            <dt>Total</dt>
            <dd className="num">₹{total}</dd>
          </div>
        </dl>
      </section>

      {/* f) payment, last */}
      <section className="block">
        <h2 id="pay-title">Choose payment method</h2>
        {total === 0 ? (
          <p>
            <b>Nothing to pay.</b> This one is on us.
          </p>
        ) : (
          <div className="pay-choices" role="radiogroup" aria-labelledby="pay-title">
            <Choice checked={!payUpi} onSelect={() => setPayChoice('later')} title="Pay at counter" hint="Cash or UPI, when you leave" />
            <Choice
              checked={payUpi}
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
        {(error || (!paid && problem)) && (
          <p className={error ? 'bar-reason error' : 'bar-reason'} role={error ? 'alert' : 'status'}>
            {error || problem}
            {!error && upiError && problem === upiError && (
              <button className="text-button" onClick={() => setPrepTry((n) => n + 1)}>
                Try again
              </button>
            )}
          </p>
        )}
        <button className="primary place-order" onClick={placeOrder} disabled={busy || (!paid && !!problem)}>
          {busy
            ? paid
              ? 'Payment received. Confirming…'
              : 'Placing order…'
            : paid
              ? 'Confirm my order'
              : total === 0
                ? freeChai ? 'Get my free chai' : 'Place order · ₹0'
                : payUpi
                  ? `Pay ₹${total} with UPI`
                  : `Place order · ₹${total}`}
        </button>
      </div>
    </main>
  );
}

/** An offer the customer can add with one tap: the free chai or the birthday discount. */
function Suggestion(p: {
  icon: ReactNode;
  title: string;
  hint: string;
  on: boolean;
  add: [string, () => void];
  remove: () => void;
  gold?: boolean;
}) {
  return (
    <div className={`suggest${p.gold ? ' gold' : ''}${p.on ? ' on' : ''}`}>
      {p.on ? <CheckIcon /> : p.icon}
      <p>
        <b>{p.title}</b>
        {p.on ? 'Added to this order' : p.hint}
      </p>
      <button type="button" className={p.on ? 'text-button' : ''} onClick={p.on ? p.remove : p.add[1]}>
        {p.on ? 'Remove' : p.add[0]}
      </button>
    </div>
  );
}

/** One payment option: the whole row is the radio button. */
function Choice(p: { checked: boolean; onSelect: () => void; title: string; hint: string; disabled?: boolean }) {
  return (
    <label className="pay-choice">
      <input type="radio" name="payment" checked={p.checked} onChange={p.onSelect} disabled={p.disabled} />
      <span>
        <b>{p.title}</b>
        {p.hint}
      </span>
    </label>
  );
}
