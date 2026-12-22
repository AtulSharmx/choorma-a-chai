import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireRole } from './auth.ts';
import { trustProxy } from './security.ts';
import { startTestServer } from './testServer.ts';

const start = () =>
  startTestServer((app, db) => {
    app.get('/t/owner', requireRole(db, 'owner'), (_req, res) => res.json({ ok: true }));
    app.get('/t/staff', requireRole(db, 'owner', 'counter'), (_req, res) => res.json({ ok: true }));
  });

const OWNER = 'owner-pass-1';
const COUNTER = 'counter-pass-1';

test('first-run setup needs the code from the server window', async () => {
  const { call } = await start();
  assert.deepEqual((await call('/api/auth/me')).body, { setupNeeded: true, role: null });
  assert.equal((await call('/api/auth/setup', { code: 'WRONG', ownerPassword: OWNER, counterPassword: COUNTER })).status, 403);
  assert.equal((await call('/api/auth/setup', { code: 'C0DE1234', ownerPassword: 'short', counterPassword: COUNTER })).status, 400);
  assert.equal((await call('/api/auth/setup', { code: 'C0DE1234', ownerPassword: OWNER, counterPassword: OWNER })).status, 400);
  // The whole pasted terminal line works too, in any letter case.
  const pasted = 'FIRST-TIME SETUP: open http://localhost:3000/admin and enter setup code c0de1234';
  assert.equal((await call('/api/auth/setup', { code: pasted, ownerPassword: OWNER, counterPassword: COUNTER })).status, 200);
  assert.equal((await call('/api/auth/setup', { code: 'C0DE1234', ownerPassword: 'x'.repeat(9), counterPassword: 'y'.repeat(9) })).status, 409);
  assert.deepEqual((await call('/api/auth/me')).body, { setupNeeded: false, role: null });
});

test('roles are checked on the server; owner logs out after 15 idle minutes', async () => {
  const { db, call } = await start();
  await call('/api/auth/setup', { code: 'C0DE1234', ownerPassword: OWNER, counterPassword: COUNTER });

  assert.equal((await call('/t/staff')).status, 401);
  assert.equal((await call('/api/auth/login', { role: 'counter', password: OWNER })).status, 401);
  assert.equal((await call('/api/auth/login', { role: 'admin', password: OWNER })).status, 400);

  const counter = await call('/api/auth/login', { role: 'counter', password: COUNTER });
  assert.equal(counter.status, 200);
  assert.match(counter.headers.get('set-cookie')!, /HttpOnly/i);
  assert.match(counter.headers.get('set-cookie')!, /SameSite=Strict/i);
  assert.equal((await call('/t/staff')).status, 200);
  assert.equal((await call('/t/owner')).status, 403);
  db.prepare('UPDATE sessions SET last_seen_at = last_seen_at - ?').run(3 * 3_600_000);
  assert.equal((await call('/api/auth/me')).body.role, 'counter'); // counter still in after 3 idle hours

  await call('/api/auth/logout', {});
  assert.equal((await call('/t/staff')).status, 401);

  assert.equal((await call('/api/auth/login', { role: 'owner', password: OWNER })).status, 200);
  assert.equal((await call('/t/owner')).status, 200);
  db.prepare('UPDATE sessions SET last_seen_at = last_seen_at - ?').run(14 * 60_000);
  assert.equal((await call('/t/owner')).status, 200); // 14 min idle: still in, and the clock restarts
  db.prepare('UPDATE sessions SET last_seen_at = last_seen_at - ?').run(16 * 60_000);
  assert.equal((await call('/t/owner')).status, 401);
});

test('login is rate limited', async () => {
  const { call } = await start();
  await call('/api/auth/setup', { code: 'C0DE1234', ownerPassword: OWNER, counterPassword: COUNTER });
  const statuses = [];
  for (let i = 0; i < 20; i++) statuses.push((await call('/api/auth/login', { role: 'owner', password: 'guess' })).status);
  assert.ok(statuses.every((s) => s === 401));
  assert.equal((await call('/api/auth/login', { role: 'owner', password: OWNER })).status, 429);
});

test('right passwords never use up the login limit (many phones and laptops share one Wi-Fi)', async () => {
  const { call } = await start();
  await call('/api/auth/setup', { code: 'C0DE1234', ownerPassword: OWNER, counterPassword: COUNTER });
  for (let i = 0; i < 25; i++) assert.equal((await call('/api/auth/login', { role: 'owner', password: OWNER })).status, 200);
});

test('public API: menu without internal fields, security headers, no CORS', async () => {
  const { db, call } = await start();
  const res = await call('/api/menu');
  assert.equal(res.body.length, 55);
  assert.ok(!('to_confirm' in res.body[0]));
  assert.deepEqual(
    db.prepare('SELECT name FROM items WHERE to_confirm = 1 ORDER BY name').pluck().all(),
    ['Mint Mojito', 'Pops Fries'],
  );
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal((await call('/api/nope')).status, 404);
});

/** Wrong logins against a production server, sent with this X-Forwarded-For. */
async function wrongLogins(env: Record<string, string>) {
  const before = { NODE_ENV: process.env.NODE_ENV, RENDER: process.env.RENDER };
  delete process.env.RENDER;
  Object.assign(process.env, { NODE_ENV: 'production' }, env);
  const { base } = await startTestServer();
  for (const [k, v] of Object.entries(before)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  return async (forwarded: string) =>
    (await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': forwarded },
      body: JSON.stringify({ role: 'owner', password: 'wrong-password' }),
    })).status;
}

test('a customer who hangs up mid-request has no address: that is no proxy, and no error', () => {
  assert.equal(trustProxy()(undefined, 0), false);
});

test('rate limits are per customer, not per hosting proxy', async () => {
  const tryLogin = await wrongLogins({ RENDER: 'true' });
  const proxies = '172.68.1.9, 10.2.3.4'; // Cloudflare, then Render
  for (let i = 0; i < 20; i++) assert.equal(await tryLogin(`49.36.10.1, ${proxies}`), 401);
  assert.equal(await tryLogin(`49.36.10.1, ${proxies}`), 429);
  assert.equal(await tryLogin(`1.2.3.4, 49.36.10.1, ${proxies}`), 429); // a made-up address in front changes nothing
  assert.equal(await tryLogin(`49.36.10.2, ${proxies}`), 401); // the next customer is not locked out
});

test('a visitor whose own address is Cloudflare\'s cannot make up addresses to get more tries', async () => {
  const onRender = await wrongLogins({ RENDER: 'true' });
  for (let i = 0; i < 20; i++) assert.equal(await onRender(`9.9.9.${i}, 2a06:98c0:3600::103, 172.68.1.9, 10.2.3.4`), 401);
  assert.equal(await onRender('9.9.9.99, 2a06:98c0:3600::103, 172.68.1.9, 10.2.3.4'), 429);
  const elsewhere = await wrongLogins({}); // Railway, a tunnel: no Cloudflare address is expected at all
  for (let i = 0; i < 20; i++) assert.equal(await elsewhere(`9.9.9.${i}, 172.68.1.9, 10.2.3.4`), 401);
  assert.equal(await elsewhere('9.9.9.99, 172.68.1.9, 10.2.3.4'), 429);
});

test('the dashboard refreshing itself does not keep an idle admin logged in', async () => {
  const { client, call, db } = await startTestServer();
  await call('/api/auth/setup', { code: 'C0DE1234', ownerPassword: 'owner-pass-1', counterPassword: 'counter-pass-1' });
  const owner = client();
  await owner.call('/api/auth/login', { role: 'owner', password: 'owner-pass-1' });
  const seen = () => db.prepare("SELECT last_seen_at FROM sessions WHERE role = 'owner'").pluck().get() as number;
  const idle = Date.now() - 10 * 60_000;
  db.prepare("UPDATE sessions SET last_seen_at = ? WHERE role = 'owner'").run(idle);
  await owner.call('/api/admin/live'); // Live Orders asks every few seconds by itself
  assert.equal(seen(), idle);
  await owner.call('/api/auth/me'); // sent while someone is really using the dashboard
  assert.ok(seen() > idle);
});
