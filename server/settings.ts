import { Router } from 'express';
import { requireRole } from './auth.ts';
import type { DB } from './db.ts';
import { lanAddresses } from './lan.ts';

// Owner-editable settings (Settings screen). Times are HH:MM in Asia/Kolkata, money in ₹.
export type Settings = {
  cafeName: string;
  cafePhone: string;
  cafeAddress: string;
  cafeLat: number; // delivery distance is measured from here
  cafeLng: number;
  acceptingOrders: boolean; // manual ON/OFF switch
  deliveryEnabled: boolean; // manual ON/OFF switch
  openTime: string;
  closeTime: string; // shown to customers; ordering stops at lastOrderTime
  lastOrderTime: string; // new orders stop
  deliveryCutoffTime: string;
  weeklyOffDay: number | null; // 0 = Sunday … 6 = Saturday, by business day; null = open every day
  deliveryRadiusM: number; // straight line from the cafe
  deliveryMinOrder: number;
  freeDeliveryAbove: number;
  deliveryFee: number;
  birthdayDiscount: number;
  birthdayMinOrder: number;
  onlinePayment: boolean; // Razorpay; OFF by default, and only works when its keys are set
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
  deliveryEnabled: true,
  openTime: '08:00',
  closeTime: '02:00',
  lastOrderTime: '01:45',
  deliveryCutoffTime: '01:45',
  weeklyOffDay: null,
  deliveryRadiusM: 500,
  deliveryMinOrder: 79,
  freeDeliveryAbove: 149,
  deliveryFee: 20,
  birthdayDiscount: 50,
  birthdayMinOrder: 149,
  onlinePayment: false,
  offerBanner: '',
  rewardItemId: null,
  birthdayWishesSentOn: '',
};

export function getSettings(db: DB): Settings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)])) };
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
  deliveryCutoffTime: time,
  weeklyOffDay: (v) => v === null || int(0, 6)(v),
  deliveryRadiusM: int(50, 20_000),
  deliveryMinOrder: int(0, 10_000),
  freeDeliveryAbove: int(0, 100_000),
  deliveryFee: int(0, 1000),
  birthdayDiscount: int(0, 5000),
  birthdayMinOrder: int(0, 100_000),
  onlinePayment: (v) => typeof v === 'boolean',
  rewardItemId: (v) => v === null || int(1, 1_000_000)(v),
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
    const wrong = changes.find(([k, v]) => !EDITABLE[k as keyof Settings]?.(v));
    if (wrong) return void res.status(400).json({ error: `Please check “${wrong[0]}”.` });
    db.transaction(() => {
      for (const [k, v] of changes) setSetting(db, k as keyof Settings, typeof v === 'string' ? v.trim() : (v as never));
    })();
    res.json(getSettings(db));
  });
  return r;
}
