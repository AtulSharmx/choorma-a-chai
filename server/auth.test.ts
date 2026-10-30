import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireRole } from './auth.ts';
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
  for (let i = 0; i < 10; i++) statuses.push((await call('/api/auth/login', { role: 'owner', password: 'guess' })).status);
  assert.ok(statuses.every((s) => s === 401));
  assert.equal((await call('/api/auth/login', { role: 'owner', password: OWNER })).status, 429);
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
