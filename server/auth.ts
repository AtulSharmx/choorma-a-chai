import { Router, type Request, type RequestHandler } from 'express';
import { compare, hash } from 'bcryptjs';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { DB } from './db.ts';
import { paymentsInfo } from './payments.ts';
import { rateLimit, readCookie } from './security.ts';

export type Role = 'owner' | 'counter';
const ROLES: Role[] = ['owner', 'counter'];

// Owner: logged out after 15 min idle. Counter: the counter laptop stays logged in all day.
const IDLE_MS: Record<Role, number> = { owner: 15 * 60_000, counter: 24 * 60 * 60_000 };
const COOKIE = 'sid';
const sha256 = (s: string) => createHash('sha256').update(s).digest();
const sessionId = (req: Request) => {
  const token = readCookie(req, COOKIE);
  return token && sha256(token).toString('hex');
};

/** Role of the logged-in session, or null. Each call counts as activity, except what the dashboard asks for by itself. */
export function sessionRole(db: DB, req: Request): Role | null {
  const id = sessionId(req);
  if (!id) return null;
  const s = db.prepare('SELECT role, last_seen_at FROM sessions WHERE id = ?').get(id) as
    | { role: Role; last_seen_at: number }
    | undefined;
  if (!s) return null;
  const now = Date.now();
  if (now - s.last_seen_at > IDLE_MS[s.role]) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
    return null;
  }
  const automatic = s.role === 'owner' && /^\/api\/admin\/(live|events)$/.test(req.originalUrl);
  if (!automatic) db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(now, id);
  return s.role;
}

/** Guard for admin APIs: the role is always checked here on the server. */
export const requireRole =
  (db: DB, ...roles: Role[]): RequestHandler =>
  (req, res, next) => {
    const role = sessionRole(db, req);
    if (!role) return void res.status(401).json({ error: 'Please log in again.' });
    if (!roles.includes(role)) return void res.status(403).json({ error: 'This login cannot do that.' });
    res.locals.role = role;
    next();
  };

function passwordProblem(p: unknown): string | null {
  if (typeof p !== 'string' || p.length < 8) return 'Passwords need at least 8 characters.';
  if (Buffer.byteLength(p) > 72) return 'Passwords can be at most 72 characters.'; // bcrypt ignores the rest
  return null;
}

export function authRouter(db: DB, setupCode: string | null) {
  const r = Router();
  const setupLimit = rateLimit(10, 15 * 60_000);
  const loginLimit = rateLimit(20, 15 * 60_000, { failedOnly: true });
  const setupNeeded = () => !db.prepare('SELECT 1 FROM users').get();

  r.get('/me', (req, res) => {
    const role = sessionRole(db, req);
    // Staff also learn whether Razorpay keys are test keys (yellow "Test mode" bar).
    res.json({ setupNeeded: setupNeeded(), role, ...(role && { payments: paymentsInfo() }) });
  });

  r.post('/setup', setupLimit, async (req, res) => {
    const { code, ownerPassword, counterPassword } = req.body ?? {};
    if (!setupCode || !setupNeeded()) return void res.status(409).json({ error: 'Setup is already done.' });
    // Also accept the whole pasted terminal line: "...enter setup code 9B0FD271".
    const typed = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const codeOk = timingSafeEqual(sha256(typed.match(/[0-9A-F]{8}$/)?.[0] ?? typed), sha256(setupCode));
    if (!codeOk)
      return void res.status(403).json({
        error: 'Wrong setup code. Use the 8 letters and numbers after “setup code” in the terminal where the app is running.',
      });
    const problem = passwordProblem(ownerPassword) ?? passwordProblem(counterPassword);
    if (problem) return void res.status(400).json({ error: problem });
    if (ownerPassword === counterPassword)
      return void res.status(400).json({ error: 'Admin and staff passwords must be different.' });

    const [ownerHash, counterHash] = await Promise.all([hash(ownerPassword, 12), hash(counterPassword, 12)]);
    const add = db.prepare('INSERT INTO users (role, password_hash) VALUES (?, ?)');
    try {
      db.transaction(() => {
        add.run('owner', ownerHash);
        add.run('counter', counterHash);
      })();
    } catch {
      return void res.status(409).json({ error: 'Setup is already done.' }); // lost a race with another setup
    }
    setupCode = null;
    res.json({ ok: true });
  });

  r.post('/login', loginLimit, async (req, res) => {
    const { role, password } = req.body ?? {};
    if (!ROLES.includes(role) || typeof password !== 'string' || password.length > 200)
      return void res.status(400).json({ error: 'Choose Staff or Admin and enter the password.' });
    const user = db.prepare('SELECT password_hash FROM users WHERE role = ?').get(role) as
      | { password_hash: string }
      | undefined;
    if (!user || !(await compare(password, user.password_hash)))
      return void res.status(401).json({ error: 'Wrong password. Check that you chose Staff or Admin correctly, then try again.' });

    const now = Date.now();
    const token = randomBytes(32).toString('base64url');
    db.prepare("DELETE FROM sessions WHERE (role = 'owner' AND last_seen_at < ?) OR last_seen_at < ?").run(
      now - IDLE_MS.owner,
      now - IDLE_MS.counter,
    );
    db.prepare('INSERT INTO sessions (id, role, created_at, last_seen_at) VALUES (?, ?, ?, ?)').run(
      sha256(token).toString('hex'),
      role,
      now,
      now,
    );
    res.cookie(COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      // Counter survives a browser restart; owner's cookie ends with the browser.
      maxAge: role === 'counter' ? 30 * 24 * 60 * 60_000 : undefined,
    });
    res.json({ role });
  });

  r.post('/logout', (req, res) => {
    const id = sessionId(req);
    if (id) db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  // Owner changes either password (Settings). Everyone else logged in with it is logged out.
  r.post('/password', requireRole(db, 'owner'), async (req, res) => {
    const { role, password } = req.body ?? {};
    if (!ROLES.includes(role)) return void res.status(400).json({ error: 'Choose Admin or Staff.' });
    const problem = passwordProblem(password);
    if (problem) return void res.status(400).json({ error: problem });
    const other = db.prepare('SELECT password_hash FROM users WHERE role != ?').pluck().get(role) as string;
    if (await compare(password, other))
      return void res.status(400).json({ error: 'Admin and staff passwords must be different.' });
    db.prepare('UPDATE users SET password_hash = ? WHERE role = ?').run(await hash(password, 12), role);
    db.prepare('DELETE FROM sessions WHERE role = ? AND id != ?').run(role, sessionId(req));
    res.json({ ok: true });
  });

  return r;
}
