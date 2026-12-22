import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MIGRATIONS, openDb } from './db.ts';

test('migration keeps old orders and items', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cac-db-'));
  try {
    const path = join(dir, 'app.db');
    // A database from before tables, with a pickup order and a delivery order on its way.
    const old = openDb(path, MIGRATIONS.findIndex((sql) => sql.includes('table_no')));
    const addOrder = old.prepare(
      `INSERT INTO orders (id, token, business_day, type, status, name, phone, subtotal, total, created_at, address_building)
       VALUES (?, ?, '2026-11-19', ?, ?, 'Asha', '9876543210', 60, 60, 0, ?)`,
    );
    addOrder.run('pickup-order', 1, 'pickup', 'completed', null);
    addOrder.run('delivery-order', 2, 'delivery', 'out_for_delivery', 'Sunrise PG');
    const addItem = old.prepare("INSERT INTO order_items (order_id, item_id, name, size, qty, unit_price) VALUES (?, 1, ?, 'M', 2, 30)");
    addItem.run('pickup-order', 'Elaichi Chai');
    addItem.run('delivery-order', 'Adrak Chai');
    old.close();

    const db = openDb(path);
    assert.deepEqual(db.prepare('SELECT id, type, status, address_building AS building, table_no AS tableNo FROM orders ORDER BY token').all(), [
      { id: 'pickup-order', type: 'pickup', status: 'completed', building: null, tableNo: null },
      { id: 'delivery-order', type: 'delivery', status: 'out_for_delivery', building: 'Sunrise PG', tableNo: null },
    ]);
    assert.deepEqual(db.prepare('SELECT order_id, name FROM order_items ORDER BY rowid').all(), [
      { order_id: 'pickup-order', name: 'Elaichi Chai' },
      { order_id: 'delivery-order', name: 'Adrak Chai' },
    ]);
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    assert.deepEqual(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'orders' AND sql IS NOT NULL ORDER BY name").pluck().all(),
      ['orders_device', 'orders_phone', 'orders_request', 'orders_status'],
    );
    db.prepare(
      `INSERT INTO orders (id, token, business_day, type, name, phone, subtotal, total, created_at, discount_kind, table_no)
       VALUES ('table-order', 1, '2026-11-20', 'table', 'Ravi', '9123456789', 60, 10, 0, 'points', 2)`,
    ).run();
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the printed menu is added once: a menu the owner emptied stays empty', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cac-db-'));
  try {
    const db = openDb(join(dir, 'app.db'));
    db.exec('DELETE FROM items; DELETE FROM categories;');
    db.close();
    const again = openDb(join(dir, 'app.db'));
    assert.equal(again.prepare('SELECT COUNT(*) FROM categories').pluck().get(), 0);
    again.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
