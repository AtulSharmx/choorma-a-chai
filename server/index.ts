import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import express from 'express';
import webpush from 'web-push';
import { createApp } from './app.ts';
import { openDb } from './db.ts';
import { lanAddresses } from './lan.ts';
import { sendBirthdayWishes } from './notify.ts';

const prod = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT) || 3000;
// Not ./data/app.db: that is main's (Choorma's) database, and this branch's migrations differ.
const dbPath = process.env.DB_PATH || './data/table-dev.db';
const db = openDb(dbPath);

// First run: a one-time code shown only in this terminal, so only whoever runs the server can create the logins.
const setupCode = db.prepare('SELECT 1 FROM users').get() ? null : randomBytes(4).toString('hex').toUpperCase();

// Web Push keys. Locally they are made once and saved in .env (never printed). On the real server they
// must come from its environment settings: new keys there would silently break every saved subscription.
if (!process.env.VAPID_PUBLIC_KEY && !prod) {
  const keys = webpush.generateVAPIDKeys();
  const lines = {
    VAPID_PUBLIC_KEY: keys.publicKey,
    VAPID_PRIVATE_KEY: keys.privateKey,
    VAPID_SUBJECT: 'mailto:owner@example.com',
  };
  appendFileSync(
    '.env',
    `\n# Web Push keys, made automatically on first run. Keep them secret; copy them to the real server later.\n${Object.entries(
      lines,
    )
      .map(([k, v]) => `${k}=${v}`)
      .join('\n')}\n`,
  );
  Object.assign(process.env, lines);
  console.log('  Web Push keys were created and saved in .env');
}
if (!process.env.VAPID_PUBLIC_KEY) console.log('  Push notifications are OFF: VAPID keys are missing.');

const uploadsDir = join(dirname(dbPath), 'uploads');
mkdirSync(uploadsDir, { recursive: true });
const app = createApp(db, setupCode, uploadsDir);
const server = createServer(app);

// Birthday wishes go out once a day from 09:30.
const birthdays = () => sendBirthdayWishes(db, Date.now()).catch((e) => console.error('Birthday wishes failed:', e.message));
birthdays();
setInterval(birthdays, 5 * 60_000);

if (prod) {
  const dist = join(import.meta.dirname, '../dist');
  // Built files have a hash in their name, so phones keep them for a year. One that no longer exists (a page opened
  // before an update) must be a 404, not the HTML page below.
  app.use('/assets', express.static(join(dist, 'assets'), { maxAge: '365d', immutable: true, fallthrough: false }));
  app.use(express.static(dist, { redirect: false }));
  app.get('/{*path}', (req, res) => (/\.\w+$/.test(req.path) ? res.status(404).end() : res.sendFile(join(dist, 'index.html'))));
} else {
  const { createServer: createVite } = await import('vite');
  const vite = await createVite({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
  app.use(vite.middlewares);
}

server.listen(port, () => {
  const lan = lanAddresses().map((ip) => `  Phone (same Wi-Fi): http://${ip}:${port}`);
  console.log(`\nChoorma à Chai is running\n  This laptop:        http://localhost:${port}\n${lan.join('\n')}\n`);
  if (setupCode) console.log(`  FIRST-TIME SETUP: open http://localhost:${port}/admin and enter setup code ${setupCode}\n`);
});
