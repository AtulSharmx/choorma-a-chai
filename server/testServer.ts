// Test helper: the real app on a random port with a fresh in-memory database.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import { createApp } from './app.ts';
import { openDb, type DB } from './db.ts';

export const SETUP_CODE = 'C0DE1234';

export async function startTestServer(extraRoutes?: (app: Express, db: DB) => void) {
  const db = openDb(':memory:');
  const uploadsDir = mkdtempSync(join(tmpdir(), 'cac-uploads-'));
  const app = createApp(db, SETUP_CODE, uploadsDir);
  extraRoutes?.(app, db);
  const server = app.listen(0);
  after(() => {
    server.closeAllConnections();
    server.close();
    rmSync(uploadsDir, { recursive: true, force: true });
  });
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  /** A browser of its own: separate cookies (staff login `sid`, customer device `cid`). */
  const client = () => {
    const jar = new Map<string, string>();
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const call = async (path: string, body?: object) => {
      const res = await fetch(base + path, {
        method: body ? 'POST' : 'GET',
        headers: { 'content-type': 'application/json', cookie: cookie() },
        body: body && JSON.stringify(body),
      });
      for (const c of res.headers.getSetCookie()) {
        const [k, v] = c.split(';')[0].split('=');
        if (v) jar.set(k, v);
        else jar.delete(k);
      }
      return { status: res.status, body: await res.json(), headers: res.headers };
    };
    return { call, cookie };
  };

  return { db, base, uploadsDir, client, ...client() };
}
