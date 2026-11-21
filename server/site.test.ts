import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './testServer.ts';

const EVENING = Date.parse('2026-10-29T20:00:00+05:30');
mock.timers.enable({ apis: ['Date'], now: EVENING });

async function site() {
  mock.timers.setTime(EVENING);
  const s = await startTestServer();
  const setting = (key: string, value: unknown) =>
    s.db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, JSON.stringify(value));
  const get = async (path: string) => {
    const res = await fetch(s.base + path);
    return { status: res.status, type: res.headers.get('content-type'), html: await res.text() };
  };
  return { ...s, setting, get };
}

const PAGES = ['/', '/contact', '/terms', '/privacy', '/refund'];

test('home page: orders go to /menu, and the facts come from the menu and Settings', async () => {
  const { get, setting } = await site();
  const { status, type, html } = await get('/');
  assert.equal(status, 200);
  assert.match(type!, /text\/html/);
  assert.match(html, /href="\/menu"[^>]*>Order now</);
  assert.match(html, /Desi Ghee Choorma/);
  assert.match(html, /from <span class="num">₹20</); // chai, from the menu
  assert.match(html, /Open · orders till 1:45 AM/);
  assert.match(html, /href="tel:\+918221868590"/);
  assert.match(html, /Large Elaichi Chai is free \(worth ₹40\)/);

  setting('cafePhone', '+91 99999 00000');
  setting('offerBanner', 'Diwali week: 10% off');
  const after = (await get('/')).html;
  assert.match(after, /href="tel:\+919999900000"/);
  assert.match(after, /Diwali week: 10% off/);
});

test('home page tells the truth when closed', async () => {
  const { get, setting } = await site();
  setting('acceptingOrders', false);
  const { html } = await get('/');
  assert.match(html, /Closed\. We are not taking orders right now\./);
  assert.match(html, /href="\/menu"[^>]*>See the menu</);
  assert.doesNotMatch(html, /Order now/);
});

test('home page: ordering is at the table, no pickup or delivery', async () => {
  const { get } = await site();
  const { html } = await get('/');
  assert.doesNotMatch(html, /deliver|pick ?up/i);
  assert.match(html, /Order from your table/);
  assert.match(html, /QR code on your table/);
});

test('/screen is 404', async () => {
  const { get } = await site();
  assert.equal((await get('/screen')).status, 404);
  assert.equal((await get('/api/screen')).status, 404);
});

test('whatever the owner types is shown as text, never run as code', async () => {
  const { get, setting } = await site();
  setting('cafeName', '<script>alert(1)</script>');
  setting('offerBanner', '"><img src=x onerror=alert(1)>');
  setting('cafeAddress', '</p><script>alert(2)</script>');
  for (const path of PAGES) {
    const { html } = await get(path);
    assert.doesNotMatch(html, /<script|<img src=x/, path);
  }
  assert.match((await get('/')).html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('every page works, links the policies, and never links the dashboard', async () => {
  const { get } = await site();
  for (const path of PAGES) {
    const { status, html } = await get(path);
    assert.equal(status, 200, path);
    assert.doesNotMatch(html, /\/admin/, path);
    assert.doesNotMatch(html, /<script/, path); // the security headers would block inline scripts
    for (const link of ['/menu', '/contact', '/terms', '/privacy', '/refund']) assert.match(html, new RegExp(`href="${link}"`), `${path} → ${link}`);
    assert.match(html, /Photos are for reference only\./, path);
  }
});

test('Order buttons and category rows open the right place in the menu', async () => {
  const { db, get, setting } = await site();
  const id = db.prepare("SELECT id FROM items WHERE name = 'Desi Ghee Choorma'").pluck().get();
  const open = (await get('/')).html;
  assert.match(open, new RegExp(`href="/menu\\?item=${id}">Order<`));
  assert.match(open, /href="\/menu\?category=Cold%20Coffee"/);

  db.prepare('UPDATE items SET sold_out = 1 WHERE id = ?').run(id);
  const soldOut = (await get('/')).html;
  assert.doesNotMatch(soldOut, new RegExp(`item=${id}"`));
  assert.match(soldOut, /<span class="btn btn-off">Sold out</);

  setting('acceptingOrders', false);
  assert.doesNotMatch((await get('/')).html, /\?item=/); // closed: nothing to order yet, the button just opens the menu
});

test('the Kulhad Club keeps the kulhad to itself; footer and Find us links are all there', async () => {
  const { get } = await site();
  const { html } = await get('/');
  assert.equal(html.match(/class="steam"/g)?.length, 7); // only the card's 7
  assert.match(html, /class="btn btn-gold club-button" href="\/me">See my card</);
  assert.match(html, /maps\/search\/\?api=1&amp;query=28.395836,77.041351"[^>]*>View on map</);
  assert.match(html, /maps\/dir\/\?api=1&amp;destination=28.395836,77.041351"[^>]*>Get directions</);
  assert.match(html, /href="\/me">My stamp card</);
  assert.match(html, /href="https:\/\/www\.instagram\.com\/choorma_a_chai\/"/);
  assert.match(html, /© 2026 Choorma à Chai · Photos are for reference only\./);
});

test('policy pages describe table ordering, with no pickup or delivery', async () => {
  const { get } = await site();
  for (const path of PAGES) assert.doesNotMatch((await get(path)).html, /deliver|pick ?up|cash on/i, path);
  const { html } = await get('/terms');
  assert.match(html, /QR code on your table/);
  assert.match(html, /7 kulhads earn 1 free Large chai/);
});
