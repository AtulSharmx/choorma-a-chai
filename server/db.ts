import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { MENU_SEED, stockPhoto } from './menuSeed.ts';
import type { MenuItem } from './pricing.ts';

export type DB = Database.Database;

// Append new migrations at the end; never edit one that has run on the real server.
export const MIGRATIONS = [
  `
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); -- value is JSON

  CREATE TABLE users (
    role TEXT PRIMARY KEY CHECK (role IN ('owner', 'counter')),
    password_hash TEXT NOT NULL
  );

  CREATE TABLE sessions (
    id TEXT PRIMARY KEY, -- sha256 of the cookie token, never the token itself
    role TEXT NOT NULL REFERENCES users (role),
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
  );

  CREATE TABLE categories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    sort INTEGER NOT NULL
  );

  CREATE TABLE items (
    id INTEGER PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES categories (id),
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price INTEGER, -- ₹, single-price items
    price_s INTEGER, price_m INTEGER, price_l INTEGER, -- ₹, S/M/L items (chai)
    diet TEXT, -- empty on purpose: the owner fills it in
    photo TEXT, -- file in the uploads folder; NULL = placeholder
    to_confirm INTEGER NOT NULL DEFAULT 0,
    sold_out INTEGER NOT NULL DEFAULT 0,
    sort INTEGER NOT NULL,
    CHECK (
      (price IS NOT NULL AND price_s IS NULL AND price_m IS NULL AND price_l IS NULL) OR
      (price IS NULL AND price_s IS NOT NULL AND price_m IS NOT NULL AND price_l IS NOT NULL)
    )
  );
  `,
  `
  CREATE TABLE orders (
    id TEXT PRIMARY KEY, -- long random id: the only way to look an order up from outside
    token INTEGER NOT NULL, -- daily number shown as #42, display only
    business_day TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('pickup', 'delivery')),
    status TEXT NOT NULL DEFAULT 'new',
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    subtotal INTEGER NOT NULL, -- ₹, all amounts computed by the server
    discount INTEGER NOT NULL DEFAULT 0,
    delivery_fee INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (business_day, token)
  );
  CREATE INDEX orders_phone ON orders (phone);

  CREATE TABLE order_items (
    order_id TEXT NOT NULL REFERENCES orders (id),
    item_id INTEGER, -- no foreign key: menu items can be deleted, the order keeps its own copy
    name TEXT NOT NULL,
    size TEXT,
    qty INTEGER NOT NULL,
    unit_price INTEGER NOT NULL
  );
  CREATE INDEX order_items_order ON order_items (order_id);
  `,
  `
  ALTER TABLE orders ADD COLUMN seen_at INTEGER; -- a staff member opened the new order
  ALTER TABLE orders ADD COLUMN accepted_at INTEGER;
  ALTER TABLE orders ADD COLUMN ready_at INTEGER;
  ALTER TABLE orders ADD COLUMN closed_at INTEGER; -- completed or cancelled
  ALTER TABLE orders ADD COLUMN payment_method TEXT CHECK (payment_method IN ('cash', 'upi', 'online'));
  ALTER TABLE orders ADD COLUMN paid_at INTEGER;
  CREATE INDEX orders_status ON orders (status);
  `,
  `
  ALTER TABLE orders ADD COLUMN address_building TEXT;
  ALTER TABLE orders ADD COLUMN address_flat TEXT;
  ALTER TABLE orders ADD COLUMN address_landmark TEXT;
  ALTER TABLE orders ADD COLUMN lat REAL;
  ALTER TABLE orders ADD COLUMN lng REAL;
  ALTER TABLE orders ADD COLUMN distance_m INTEGER; -- NULL = location not verified

  CREATE TABLE customers (
    phone TEXT PRIMARY KEY,
    strikes INTEGER NOT NULL DEFAULT 0, -- delivery: customer not found / refused
    blocked INTEGER NOT NULL DEFAULT 0 -- owner switched off cash on delivery for this number
  );
  `,
  `
  ALTER TABLE customers ADD COLUMN stamps INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE customers ADD COLUMN last_stamp_day TEXT; -- business day of the last stamp (max one a day)
  ALTER TABLE customers ADD COLUMN birthday_day INTEGER; -- day + month only, never the year
  ALTER TABLE customers ADD COLUMN birthday_month INTEGER;
  ALTER TABLE customers ADD COLUMN birthday_skipped_at INTEGER;
  ALTER TABLE customers ADD COLUMN birthday_used_on TEXT; -- business day the birthday offer was used

  ALTER TABLE orders ADD COLUMN discount_kind TEXT CHECK (discount_kind IN ('coupon', 'birthday', 'free_chai'));
  ALTER TABLE orders ADD COLUMN coupon_code TEXT;
  ALTER TABLE orders ADD COLUMN device TEXT; -- customer_devices.id that placed it
  ALTER TABLE orders ADD COLUMN stamped INTEGER NOT NULL DEFAULT 0;
  CREATE INDEX orders_device ON orders (device);

  -- A phone's browser, remembered by a cookie after it orders (no passwords for customers).
  CREATE TABLE customer_devices (
    id TEXT PRIMARY KEY, -- sha256 of the cookie token
    phone TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE coupons (
    code TEXT PRIMARY KEY, -- stored in capitals
    kind TEXT NOT NULL CHECK (kind IN ('flat', 'percent')),
    value INTEGER NOT NULL,
    min_order INTEGER NOT NULL DEFAULT 0,
    expires_on TEXT, -- last valid business day
    active INTEGER NOT NULL DEFAULT 1
  );
  `,
  `
  CREATE TABLE push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    device TEXT NOT NULL, -- customer_devices.id of the browser that allowed notifications
    created_at INTEGER NOT NULL
  );
  CREATE INDEX push_device ON push_subscriptions (device);
  `,
  `
  ALTER TABLE orders ADD COLUMN payment_ref TEXT; -- Razorpay payment id when paid online

  -- Online payments in progress. The order itself is saved only once Razorpay confirms the payment.
  -- ponytail: abandoned rows just stay (tiny); clear old unpaid ones if this table ever grows large.
  CREATE TABLE online_payments (
    razorpay_order_id TEXT PRIMARY KEY,
    order_json TEXT NOT NULL,
    amount INTEGER NOT NULL, -- ₹
    created_at INTEGER NOT NULL,
    paid_at INTEGER,
    razorpay_payment_id TEXT
  );
  `,
  `
  ALTER TABLE orders ADD COLUMN location_accuracy_m INTEGER; -- ± metres of the customer's GPS reading
  `,
  // Stock photos for menus made before they existed — only where the owner hasn't set a photo.
  MENU_SEED.flatMap(([, items]) => items.map(([name]) => [name, stockPhoto(name)] as const))
    .map(([name, photo]) => `UPDATE items SET photo = '${photo}' WHERE name = '${name.replaceAll("'", "''")}' AND photo IS NULL;`)
    .join('\n'),
  // The two Choorma items got stock photos later (until the cafe's own are added from the admin Menu).
  ['Desi Ghee Choorma', 'Dry Fruit Choorma']
    .map((name) => `UPDATE items SET photo = '${stockPhoto(name)}' WHERE name = '${name}' AND photo IS NULL;`)
    .join('\n'),
  // Table orders: type 'table' and table_no; 'points' for the coming Kulhad Club points. SQLite can't change a CHECK,
  // so orders is rebuilt with the same columns (the delivery ones stay, unused). order_items points at orders: its
  // foreign keys wait for the commit, and inserting the rows back into the new orders settles them.
  `
  PRAGMA defer_foreign_keys = ON;
  CREATE TEMP TABLE orders_copy AS SELECT * FROM orders;
  DROP TABLE orders;
  CREATE TABLE orders (
    id TEXT PRIMARY KEY, -- long random id: the only way to look an order up from outside
    token INTEGER NOT NULL, -- daily number shown as #42, display only
    business_day TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('pickup', 'delivery', 'table')), -- new orders are all 'table'
    status TEXT NOT NULL DEFAULT 'new',
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    subtotal INTEGER NOT NULL, -- ₹, all amounts computed by the server
    discount INTEGER NOT NULL DEFAULT 0,
    delivery_fee INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    seen_at INTEGER, -- a staff member opened the new order
    accepted_at INTEGER,
    ready_at INTEGER,
    closed_at INTEGER, -- completed or cancelled
    payment_method TEXT CHECK (payment_method IN ('cash', 'upi', 'online')),
    paid_at INTEGER,
    address_building TEXT,
    address_flat TEXT,
    address_landmark TEXT,
    lat REAL,
    lng REAL,
    distance_m INTEGER,
    discount_kind TEXT CHECK (discount_kind IN ('coupon', 'birthday', 'free_chai', 'points')),
    coupon_code TEXT,
    device TEXT, -- customer_devices.id that placed it
    stamped INTEGER NOT NULL DEFAULT 0,
    payment_ref TEXT, -- Razorpay payment id when paid online
    location_accuracy_m INTEGER,
    table_no INTEGER, -- 1…tableCount; NULL for pickup / delivery orders from before tables
    UNIQUE (business_day, token)
  );
  INSERT INTO orders (id, token, business_day, type, status, name, phone, note, subtotal, discount, delivery_fee, total,
                      created_at, seen_at, accepted_at, ready_at, closed_at, payment_method, paid_at, address_building,
                      address_flat, address_landmark, lat, lng, distance_m, discount_kind, coupon_code, device, stamped,
                      payment_ref, location_accuracy_m)
  SELECT id, token, business_day, type, status, name, phone, note, subtotal, discount, delivery_fee, total,
         created_at, seen_at, accepted_at, ready_at, closed_at, payment_method, paid_at, address_building,
         address_flat, address_landmark, lat, lng, distance_m, discount_kind, coupon_code, device, stamped,
         payment_ref, location_accuracy_m
  FROM orders_copy;
  DROP TABLE orders_copy;
  CREATE INDEX orders_phone ON orders (phone);
  CREATE INDEX orders_status ON orders (status);
  CREATE INDEX orders_device ON orders (device);
  `,
  `
  ALTER TABLE orders ADD COLUMN request_id TEXT; -- one per checkout: the same order sent twice is saved once
  CREATE UNIQUE INDEX orders_request ON orders (request_id) WHERE request_id IS NOT NULL;
  `,
];

/** upTo: run only the first N migrations (tests of a migration start from an older database). */
export function openDb(path: string, upTo = MIGRATIONS.length): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const version = db.pragma('user_version', { simple: true }) as number;
  MIGRATIONS.slice(version, upTo).forEach((sql, i) =>
    db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${version + i + 1}`);
    })(),
  );

  if (version === 0) seedMenu(db); // a new database only: a menu the owner emptied stays empty
  return db;
}

function seedMenu(db: DB) {
  const addCategory = db.prepare('INSERT INTO categories (name, sort) VALUES (?, ?)');
  const addItem = db.prepare(
    'INSERT INTO items (category_id, name, price, price_s, price_m, price_l, to_confirm, sort, photo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  db.transaction(() =>
    MENU_SEED.forEach(([category, items], c) => {
      const categoryId = addCategory.run(category, c).lastInsertRowid;
      items.forEach(([name, price, toConfirm], i) => {
        const [s, m, l] = Array.isArray(price) ? price : [null, null, null];
        addItem.run(categoryId, name, Array.isArray(price) ? null : price, s, m, l, toConfirm ? 1 : 0, i, stockPhoto(name));
      });
    }),
  )();
}

/** Public menu, in display order. Also the price list the server charges from. */
export function menuItems(db: DB): MenuItem[] {
  return db
    .prepare(
      `SELECT i.id, c.name AS category, i.name, i.description, i.price, i.price_s, i.price_m, i.price_l, i.diet, i.photo, i.sold_out
       FROM items i JOIN categories c ON c.id = i.category_id
       ORDER BY c.sort, i.sort`,
    )
    .all() as MenuItem[];
}
