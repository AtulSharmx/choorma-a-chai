import { Router, type Request } from 'express';
import { menuItems, type DB } from './db.ts';
import { formatDistance } from './geo.ts';
import { NEW_CUSTOMER_COD_CAP, NEW_CUSTOMER_DELIVERIES, STRIKES_TO_BLOCK } from './orders.ts';
import { onlinePaymentOn } from './payments.ts';
import { KULHADS_FOR_REWARD, rewardChai, type MenuItem } from './pricing.ts';
import { getSettings, type Settings } from './settings.ts';
import { orderingClosedReason, to12h } from './time.ts';

// The public website: plain pages made by the server, so they open fast and Google can read them.
// Everything comes from Settings and the menu, so it stays correct by itself. QR codes skip it and go straight to /menu.
// No link to /admin here on purpose. No scripts either: the security headers wouldn't allow inline ones, and nothing needs them.

const HIGHLIGHT = 'Choorma Special'; // same category the menu highlights
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const UPDATED = '30 October 2026'; // of the policy pages: change it when their wording changes

/** Safe HTML: whatever goes into an h`…` template is escaped, unless it is itself h`…`. */
class Html {
  text: string;
  constructor(text: string) {
    this.text = text;
  }
}
type Part = string | number | Html | Part[] | false | null | undefined;
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const toText = (v: Part): string =>
  v instanceof Html
    ? v.text
    : Array.isArray(v)
      ? v.map(toText).join('')
      : v === false || v == null
        ? ''
        : String(v).replace(/[&<>"']/g, (c) => ESCAPES[c]);
const h = (strings: TemplateStringsArray, ...parts: Part[]) =>
  new Html(strings.reduce((out, s, i) => out + toText(parts[i - 1]) + s));

const telLink = (s: Settings) => `tel:${s.cafePhone.replace(/[^+\d]/g, '')}`;
// Google's free Maps links: no key, no paid API.
const mapLink = (s: Settings) => `https://www.google.com/maps/search/?api=1&query=${s.cafeLat},${s.cafeLng}`;
const directionsLink = (s: Settings) => `https://www.google.com/maps/dir/?api=1&destination=${s.cafeLat},${s.cafeLng}`;
const INSTAGRAM = 'https://www.instagram.com/choorma_a_chai/';
const shortTime = (hhmm: string) => to12h(hhmm).replace(':00', ''); // '8 AM', '1:45 AM'
const openDays = (s: Settings) => (s.weeklyOffDay === null ? 'Open every day' : `Closed on ${WEEKDAYS[s.weeklyOffDay]}s`);

function page(req: Request, s: Settings, meta: { title: string; description: string; path: string }, body: Html) {
  const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  return h`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#123A24" />
    <title>${meta.title}</title>
    <meta name="description" content="${meta.description}" />
    <link rel="canonical" href="${base}${meta.path}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${s.cafeName}" />
    <meta property="og:title" content="${meta.title}" />
    <meta property="og:description" content="${meta.description}" />
    <meta property="og:url" content="${base}${meta.path}" />
    <meta property="og:image" content="${base}/og.jpg" />
    <link rel="icon" href="/icon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="/icon-192.png" />
    <link rel="stylesheet" href="/site.css" />
  </head>
  <body>
${body}
  </body>
</html>
`.text;
}

const footer = (s: Settings) => h`
    <footer class="foot">
      <div class="wrap">
        <div class="foot-grid">
          <div class="foot-brand">
            <img src="/icon.svg" width="48" height="48" alt="" />
            <p class="foot-name">${s.cafeName}</p>
            <p>Every Kulhad Starts A Conversation</p>
          </div>
          <div class="foot-visit">
            <p>${s.cafeAddress}</p>
            <a href="${telLink(s)}">${s.cafePhone}</a>
            <p>${shortTime(s.openTime)} to ${shortTime(s.closeTime)}. ${openDays(s)}.</p>
          </div>
          <nav class="foot-links" aria-label="Order and follow">
            <a href="/menu">Menu</a>
            <a href="/me">My stamp card</a>
            <a href="${INSTAGRAM}" target="_blank" rel="noreferrer">Instagram</a>
          </nav>
          <nav class="foot-links" aria-label="Policies">
            <a href="/terms">Terms</a>
            <a href="/privacy">Privacy</a>
            <a href="/refund">Refunds</a>
            <a href="/contact">Contact</a>
          </nav>
        </div>
        <p class="foot-note">© 2026 ${s.cafeName} · Photos are for reference only.</p>
      </div>
    </footer>`;

/** The app's kulhad, drawn the same way as on the Kulhad Club card. */
const KULHAD = h`<svg viewBox="0 0 40 44" aria-hidden="true"><path class="steam" d="M15 4c-1.5 2 1.5 3.5 0 5.5M20 2.5c-1.5 2 1.5 3.5 0 5.5M25 4c-1.5 2 1.5 3.5 0 5.5"/><path class="body" d="M8 16h24l-2.8 20.5a3.5 3.5 0 0 1-3.5 3H14.3a3.5 3.5 0 0 1-3.5-3z"/><rect class="rim" x="6" y="12.5" width="28" height="5" rx="2.5"/></svg>`;
const GIFT = h`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>`;

const CHEVRON = (points: string) =>
  h`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${points}"/></svg>`;

function home(req: Request, db: DB) {
  const s = getSettings(db);
  const items = menuItems(db);
  const closed = orderingClosedReason(Date.now(), s, 'pickup');
  const cta = closed ? 'See the menu' : 'Order now';
  const online = onlinePaymentOn(db);
  const chai = rewardChai(new Map(items.map((i) => [i.id, i])), s);

  const groups = new Map<string, MenuItem[]>();
  for (const i of items) groups.set(i.category, [...(groups.get(i.category) ?? []), i]);
  const special = groups.get(HIGHLIGHT) ?? [];
  const rows = [...groups].filter(([name]) => name !== HIGHLIGHT);

  return page(
    req,
    s,
    {
      title: `${s.cafeName} | Kulhad chai in Sector-69, Gurugram`,
      description: `Kulhad chai, choorma, coffee, shakes and snacks in Sector-69, Gurugram. Open ${shortTime(s.openTime)} to ${shortTime(s.closeTime)}. Order online for pickup or home delivery.`,
      path: '/',
    },
    h`    <header class="hero">
      <div class="wrap hero-in">
        <img class="hero-logo" src="/logo.webp" srcset="/logo.webp 400w, /logo-720.webp 720w" sizes="(min-width: 860px) 440px, 220px" width="400" height="400" alt="" fetchpriority="high" />
        <div class="hero-text">
          <h1><span class="hero-name">${s.cafeName}</span> <span class="hero-line">Every Kulhad Starts A Conversation</span></h1>
          <p class="hero-sub">Kulhad chai, choorma, coffee, shakes and snacks in Sector-69, Gurugram.</p>
          <p class="${closed ? 'status closed' : 'status open'}">
            <span class="dot" aria-hidden="true"></span>
            ${closed ? `Closed. ${closed}` : `Open · orders till ${to12h(s.lastOrderTime)}`}
          </p>
          ${s.offerBanner && h`<p class="offer">${s.offerBanner}</p>`}
          <div class="hero-actions">
            <a class="btn btn-gold" href="/menu">${cta}</a>
            <a class="btn btn-ghost" href="${telLink(s)}">Call the cafe</a>
          </div>
        </div>
      </div>
      <a class="scroll-hint" href="#more" aria-label="Scroll down">${CHEVRON('M6 9l6 6 6-6')}</a>
    </header>

    <!-- Sits right after the first screen and sticks to the top once it gets there: no script needed. -->
    <nav class="site-bar" aria-label="Main">
      <div class="wrap site-bar-in">
        <a class="site-brand" href="/"><img src="/icon.svg" width="36" height="36" alt="" />${s.cafeName}</a>
        <a class="btn btn-gold site-order" href="/menu">${cta}</a>
      </div>
    </nav>

    <main id="more">
      ${special.length > 0 && h`<section class="wrap band special-band" aria-labelledby="special">
        <h2 id="special">${HIGHLIGHT}</h2>
        <ul class="specials">
          ${special.map(
            (i) => h`<li>
            ${i.photo ? h`<img src="${i.photo}" width="480" height="360" alt="" loading="lazy" />` : h`<span class="photo-blank"></span>`}
            <div class="special-body">
              <span class="special-name">${i.name}</span>
              <span class="num">₹${i.price ?? i.price_s}</span>
              ${
                i.sold_out
                  ? h`<span class="btn btn-off">Sold out</span>`
                  : closed
                    ? h`<a class="btn btn-dark" href="/menu">${cta}</a>`
                    : h`<a class="btn btn-dark" href="/menu?item=${i.id}">Order</a>`
              }
            </div>
          </li>`,
          )}
        </ul>
      </section>`}

      <section class="wrap band" aria-labelledby="menu">
        <h2 id="menu">On the menu</h2>
        <ul class="menu-rows">
          ${rows.map(
            ([name, list]) => h`<li>
            <a href="/menu?category=${encodeURIComponent(name)}">
              <span class="row-main">
                <span class="row-top">
                  <span class="row-name">${name}</span>
                  <span class="leader" aria-hidden="true"></span>
                  <span class="row-price">from <span class="num">₹${Math.min(...list.map((i) => i.price ?? i.price_s!))}</span></span>
                </span>
                <span class="row-items">${list.slice(0, 3).map((i) => i.name).join(', ')}${list.length > 3 && ' and more'}</span>
              </span>
              <span class="row-chevron">${CHEVRON('M9 6l6 6-6 6')}</span>
            </a>
          </li>`,
          )}
        </ul>
        <a class="btn btn-dark menu-cta" href="/menu">${cta}</a>
      </section>

      <section class="wrap band" aria-labelledby="club">
        <div class="club">
          <div class="club-text">
            <h2 id="club">Kulhad Club</h2>
            <p class="club-deal">${KULHADS_FOR_REWARD} kulhads, then a Large ${chai?.name ?? 'Chai'} is free${chai?.price_l && ` (worth ₹${chai.price_l})`}.</p>
            <p class="club-rule">1 kulhad for each collected order of ₹49 or more, one a day. No sign-up: your mobile number is your card.</p>
            <a class="btn btn-gold club-button" href="/me">See my card</a>
          </div>
          <ol class="kulhads" aria-hidden="true">
            ${Array.from({ length: KULHADS_FOR_REWARD }, () => h`<li>${KULHAD}</li>`)}
            <li class="gift">${GIFT}<span>FREE</span></li>
          </ol>
        </div>
      </section>

      <section class="wrap band" aria-labelledby="ways">
        <h2 id="ways">Pickup or home delivery</h2>
        <div class="ways">
          <div>
            <h3>Pick up at the counter</h3>
            <p>Order here, keep your token number, and collect when it's ready. Pay at the counter by cash or UPI${online && ', or online by UPI'}.</p>
          </div>
          ${s.deliveryEnabled && h`<div>
            <h3>Home delivery</h3>
            <p>Within ${formatDistance(s.deliveryRadiusM)} of the cafe. Minimum order ₹${s.deliveryMinOrder}. Free from ₹${s.freeDeliveryAbove}, ₹${s.deliveryFee} below that. Pay on delivery by cash or UPI${online && ', or online by UPI'}.</p>
          </div>`}
        </div>
      </section>

      <section class="wrap band" aria-labelledby="find">
        <h2 id="find">Find us</h2>
        <div class="find">
          <div>
            <p class="hours num">${shortTime(s.openTime)} to ${shortTime(s.closeTime)}</p>
            <p>${openDays(s)}. Last order ${shortTime(s.lastOrderTime)}.</p>
          </div>
          <div>
            <p class="address">${s.cafeAddress}</p>
            <div class="find-actions">
              <a class="btn btn-dark" href="${directionsLink(s)}" target="_blank" rel="noreferrer">Get directions</a>
              <a class="btn btn-line" href="${mapLink(s)}" target="_blank" rel="noreferrer">View on map</a>
              <a class="btn btn-line" href="${telLink(s)}">Call ${s.cafePhone}</a>
            </div>
          </div>
        </div>
      </section>
    </main>
${footer(s)}`,
  );
}

function policy(req: Request, s: Settings, path: string, title: string, description: string, content: Html) {
  return page(
    req,
    s,
    { title: `${title} | ${s.cafeName}`, description, path },
    h`    <header class="doc-head">
      <div class="wrap doc-head-in">
        <a class="doc-brand" href="/"><img src="/icon.svg" width="36" height="36" alt="" />${s.cafeName}</a>
        <a class="btn btn-dark doc-order" href="/menu">Order now</a>
      </div>
    </header>
    <main class="wrap doc">
      <h1>${title}</h1>
${content}
    </main>
${footer(s)}`,
  );
}

const contact = (req: Request, s: Settings) =>
  policy(
    req,
    s,
    '/contact',
    'Contact',
    `How to reach ${s.cafeName}: phone, address and opening hours.`,
    h`      <p>The quickest way to reach us is to call. For an order, keep your token number ready.</p>
      <h2>Phone</h2>
      <p><a href="${telLink(s)}">${s.cafePhone}</a></p>
      <h2>Address</h2>
      <p>${s.cafeName}<br />${s.cafeAddress}</p>
      <p><a href="${directionsLink(s)}" target="_blank" rel="noreferrer">Get directions</a></p>
      <h2>Hours</h2>
      <p>${shortTime(s.openTime)} to ${shortTime(s.closeTime)}. ${openDays(s)}. Last order ${shortTime(s.lastOrderTime)}.</p>`,
  );

const terms = (req: Request, s: Settings) =>
  policy(
    req,
    s,
    '/terms',
    'Terms',
    `The rules for ordering from ${s.cafeName}: pickup, home delivery, payment and offers.`,
    h`      <p class="doc-date">Last updated ${UPDATED}</p>
      <p>These terms apply when you order from ${s.cafeName} on this website. By placing an order you agree to them.</p>
      <h2>Orders and prices</h2>
      <p>Prices are in Indian rupees and are final: no tax is added on top. The price you see when you place the order is the price you pay. Photos are for reference only, so your food may look different.</p>
      <p>We may refuse or cancel an order, for example if an item has run out. If you have already paid online, we refund you (see <a href="/refund">Refunds</a>).</p>
      <h2>Pickup</h2>
      <p>After ordering you get a token number. Show it at the counter when your order is ready.</p>
      <h2>Home delivery</h2>
      <p>We deliver within ${formatDistance(s.deliveryRadiusM)} of the cafe, measured in a straight line. The minimum order is ₹${s.deliveryMinOrder}. Delivery is free from ₹${s.freeDeliveryAbove} and costs ₹${s.deliveryFee} below that. The cafe must accept a delivery order before it is made, and may call you to confirm it. Please keep your phone with you.</p>
      <h2>Payment</h2>
      <p>You can pay at the counter for pickup and on delivery for home delivery, by cash or UPI. When online payment is available, you can also pay by UPI through Razorpay.</p>
      <p>A cash on delivery order can be up to ₹${NEW_CUSTOMER_COD_CAP} until a number has ${NEW_CUSTOMER_DELIVERIES} successful deliveries. If we can't find you or you refuse a delivery ${STRIKES_TO_BLOCK} times, cash on delivery stops for that number.</p>
      <h2>Offers</h2>
      <p>Only one discount applies to an order: a coupon, the birthday offer or the free chai.</p>
      <p>Kulhad Club: you get 1 kulhad for each collected or delivered order of ₹49 or more, at most one a day for each mobile number. ${KULHADS_FOR_REWARD} kulhads earn 1 free Large chai, and the cafe chooses the flavour. Offers have no cash value, and we may change or end them.</p>
      <h2>Changes</h2>
      <p>We may change the menu, prices and these terms. The terms in force when you place an order apply to that order. Indian law applies to these terms.</p>
      <h2>Questions</h2>
      <p>Call us on <a href="${telLink(s)}">${s.cafePhone}</a>.</p>`,
  );

const privacy = (req: Request, s: Settings) =>
  policy(
    req,
    s,
    '/privacy',
    'Privacy',
    `What ${s.cafeName} collects when you order, why, and who sees it.`,
    h`      <p class="doc-date">Last updated ${UPDATED}</p>
      <p>This page explains what we collect when you order from ${s.cafeName}, and why.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Your name and mobile number, for your order and your Kulhad Club card.</li>
        <li>For home delivery: your address, and your phone's location if you allow it, to check that you are inside our delivery area.</li>
        <li>What you ordered and when.</li>
        <li>Your birthday, only if you give it: day and month, never the year.</li>
        <li>If you allow notifications: a code from your browser that lets us send them.</li>
      </ul>
      <h2>Who sees it</h2>
      <ul>
        <li>The cafe's staff and owner, to make and deliver your order.</li>
        <li>Razorpay, if you pay online. They handle the payment; we never see your UPI PIN or bank details.</li>
        <li>The companies that run this website for us (hosting) and your browser's notification service.</li>
      </ul>
      <p>We don't sell your details, and we don't use advertising or tracking on this website.</p>
      <h2>What stays on your phone</h2>
      <p>A cookie remembers your phone after you order, so you can see your orders and Kulhad Club card. Your cart, name and address are saved in your browser so you don't have to type them again. Clearing your browser's data removes them.</p>
      <h2>How long we keep it</h2>
      <p>We keep order records for as long as we need them for the cafe's accounts and your Kulhad Club card.</p>
      <h2>Your choices</h2>
      <p>You can refuse location and notifications in your browser and still order. To correct or remove your details, call us on <a href="${telLink(s)}">${s.cafePhone}</a>. Records we must keep for the cafe's accounts may stay.</p>`,
  );

const refund = (req: Request, s: Settings) =>
  policy(
    req,
    s,
    '/refund',
    'Refunds and cancellation',
    `How to cancel an order from ${s.cafeName}, and how refunds work.`,
    h`      <p class="doc-date">Last updated ${UPDATED}</p>
      <h2>Cancelling an order</h2>
      <ul>
        <li>Home delivery, paying on delivery: you can cancel for free on your order page until the cafe accepts the order.</li>
        <li>Pickup orders, accepted orders and orders paid online: call us on <a href="${telLink(s)}">${s.cafePhone}</a>. Once your food is being made, we may not be able to cancel it.</li>
      </ul>
      <h2>Refunds</h2>
      <p>If the cafe cancels an order you paid for online, we refund the full amount to the UPI account you paid from. Refunds usually take 5 to 7 working days to arrive, depending on your bank. If you paid in cash, we return it at the counter.</p>
      <h2>A problem with your food</h2>
      <p>If something is wrong or missing, tell the counter or call us as soon as you can, and we will put it right with a replacement or a refund for that item.</p>
      <h2>Offers</h2>
      <p>If an order that used your free chai or birthday offer is cancelled, you get the offer back.</p>`,
  );

export function siteRouter(db: DB) {
  const r = Router();
  const send = (make: (req: Request) => string) => (req: Request, res: import('express').Response) => {
    res.set('Cache-Control', 'no-cache'); // open / closed and prices are always current
    res.type('html').send(make(req));
  };
  r.get('/', send((req) => home(req, db)));
  r.get('/contact', send((req) => contact(req, getSettings(db))));
  r.get('/terms', send((req) => terms(req, getSettings(db))));
  r.get('/privacy', send((req) => privacy(req, getSettings(db))));
  r.get('/refund', send((req) => refund(req, getSettings(db))));
  return r;
}
