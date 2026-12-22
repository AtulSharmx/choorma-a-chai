import { Router } from 'express';
import { requireRole } from './auth.ts';
import type { DB } from './db.ts';
import { lanAddresses } from './lan.ts';
import { inWindow, toMinutes } from './time.ts';

// Owner-editable settings (Settings screen). Times are HH:MM in Asia/Kolkata, money in ₹.
export type Settings = {
  cafeName: string;
  cafePhone: string;
  cafeAddress: string;
  cafeLat: number; // the website's map links
  cafeLng: number;
  acceptingOrders: boolean; // manual ON/OFF switch
  tableCount: number; // tables 1…N, each with its own QR code (2 for the demo)
  openTime: string;
  closeTime: string; // shown to customers; ordering stops at lastOrderTime
  lastOrderTime: string; // new orders stop
  weeklyOffDay: number | null; // 0 = Sunday … 6 = Saturday, by business day; null = open every day
  birthdayDiscount: number;
  birthdayMinOrder: number;
  offerBanner: string; // shown on the customer home screen when not empty
  rewardItemId: number | null; // Kulhad Club reward chai (served Large); null = Elaichi Chai
  birthdayWishesSentOn: string; // internal: business day the 09:30 birthday pushes last went out
};

export const DEFAULT_SETTINGS: Settings = {
  cafeName: 'Choorma à Chai',
  cafePhone: '+91 8221868590',
  cafeAddress: 'Plot No. 22, Hotel SK Residency, Near Genpact, Sector-69, Badshahpur, Gurugram',
  cafeLat: 28.395836,
  cafeLng: 77.041351,
  acceptingOrders: true,
  tableCount: 2,
  openTime: '08:00',
  closeTime: '02:00',
  lastOrderTime: '01:45',
  weeklyOffDay: null,
  birthdayDiscount: 50,
  birthdayMinOrder: 149,
  offerBanner: '',
  rewardItemId: null,
  birthdayWishesSentOn: '',
};

/** Only known keys: rows left from removed settings (delivery, the online payment switch) are ignored. */
export function getSettings(db: DB): Settings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const saved = rows.filter((r) => Object.hasOwn(DEFAULT_SETTINGS, r.key)).map((r) => [r.key, JSON.parse(r.value)]);
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(saved) };
}

export function setSetting<K extends keyof Settings>(db: DB, key: K, value: Settings[K]) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(
    key,
    JSON.stringify(value),
  );
}

const text = (min: number, max: number) => (v: unknown) =>
  typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
const int = (min: number, max: number) => (v: unknown) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const num = (min: number, max: number) => (v: unknown) => typeof v === 'number' && v >= min && v <= max;
const time = (v: unknown) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

// What the Settings screen may change, and what a valid value looks like.
// (Switches, banner and the internal birthday marker have their own screens.)
const EDITABLE: Partial<Record<keyof Settings, (v: unknown) => boolean>> = {
  cafeName: text(1, 60),
  cafePhone: text(5, 20),
  cafeAddress: text(0, 200),
  cafeLat: num(-90, 90),
  cafeLng: num(-180, 180),
  openTime: time,
  closeTime: time,
  lastOrderTime: time,
  weeklyOffDay: (v) => v === null || int(0, 6)(v),
  tableCount: int(1, 50),
  birthdayDiscount: int(0, 5000),
  birthdayMinOrder: int(0, 100_000),
  rewardItemId: (v) => v === null || int(1, 1_000_000)(v),
};

// What the Settings screen calls each field, for the error message.
const LABELS: Partial<Record<keyof Settings, string>> = {
  cafeName: 'Name (1 to 60 letters)',
  cafePhone: 'Phone (5 to 20 characters)',
  cafeAddress: 'Address (up to 200 letters)',
  cafeLat: 'Latitude (-90 to 90)',
  cafeLng: 'Longitude (-180 to 180)',
  openTime: 'Opens',
  closeTime: 'Closes',
  lastOrderTime: 'Last order',
  weeklyOffDay: 'Weekly off day',
  tableCount: 'Tables (1 to 50)',
  birthdayDiscount: 'Discount (₹0 to ₹5,000)',
  birthdayMinOrder: 'On orders from (₹0 to ₹1,00,000)',
  rewardItemId: 'Free Large chai',
};

/** Settings screen (owner only). */
export function settingsRouter(db: DB) {
  const r = Router();
  r.use(requireRole(db, 'owner'));
  r.get('/', (_req, res) => {
    res.json(getSettings(db));
  });
  // For the QR page while testing on the laptop: the address phones on the same Wi-Fi can open.
  r.get('/lan', (req, res) => {
    const ip = lanAddresses()[0];
    res.json({ url: ip ? `http://${ip}:${req.socket.localPort}` : null });
  });
  r.post('/', (req, res) => {
    const changes = Object.entries(req.body ?? {});
    const wrong = changes.find(([k, v]) => !Object.hasOwn(EDITABLE, k) || !EDITABLE[k as keyof Settings]!(v));
    if (wrong) return void res.status(400).json({ error: `Please check “${LABELS[wrong[0] as keyof Settings] ?? wrong[0]}”.` });
    if (changes.some(([k]) => ['openTime', 'closeTime', 'lastOrderTime'].includes(k))) {
      const { openTime, closeTime, lastOrderTime } = { ...getSettings(db), ...req.body } as Settings;
      if (toMinutes(openTime) < 8 * 60)
        return void res.status(400).json({ error: 'The opening time can be 8:00 AM or later: order numbers and reports start their day at 8:00 AM.' });
      if (lastOrderTime !== closeTime && (lastOrderTime === openTime || !inWindow(toMinutes(lastOrderTime), openTime, closeTime)))
        return void res.status(400).json({ error: 'The last order time must be between the opening and closing times.' });
      if (openTime !== '08:00' && inWindow(8 * 60, openTime, lastOrderTime))
        return void res.status(400).json({ error: 'The last order can be 8:00 AM or earlier: order numbers and reports start a new day at 8:00 AM.' });
    }
    db.transaction(() => {
      for (const [k, v] of changes) setSetting(db, k as keyof Settings, typeof v === 'string' ? v.trim() : (v as never));
    })();
    res.json(getSettings(db));
  });
  return r;
}
