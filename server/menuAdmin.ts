import { randomBytes } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import express, { Router } from 'express';
import sharp from 'sharp';
import { requireRole } from './auth.ts';
import type { DB } from './db.ts';

type Item = { id: number; category_id: number; photo: string | null; sort: number };

const price = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 10_000;

/** Menu screen. Counter: sold-out switches only (no prices). Owner: everything. */
export function menuAdminRouter(db: DB, uploadsDir: string) {
  const r = Router();
  const staff = requireRole(db, 'owner', 'counter');
  const owner = requireRole(db, 'owner');
  const item = (id: unknown) => db.prepare('SELECT * FROM items WHERE id = ?').get(Number(id)) as Item | undefined;
  const nextSort = (table: 'items' | 'categories', categoryId?: number) =>
    (table === 'items'
      ? db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 FROM items WHERE category_id = ?').pluck().get(categoryId)
      : db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 FROM categories').pluck().get()) as number;

  r.get('/', staff, (_req, res) => {
    const categories = db.prepare('SELECT id, name FROM categories ORDER BY sort').all();
    const items = db
      .prepare(
        `SELECT id, category_id AS categoryId, name, description, price, price_s AS priceS, price_m AS priceM,
                price_l AS priceL, diet, photo, to_confirm AS toConfirm, sold_out AS soldOut
         FROM items ORDER BY sort`,
      )
      .all() as Record<string, unknown>[];
    // Counter never sees menu prices.
    const forCounter = (i: Record<string, unknown>) => ({ id: i.id, categoryId: i.categoryId, name: i.name, soldOut: i.soldOut });
    res.json({ categories, items: res.locals.role === 'owner' ? items : items.map(forCounter) });
  });

  r.post('/items/:id/sold-out', staff, (req, res) => {
    const soldOut = req.body?.soldOut;
    if (typeof soldOut !== 'boolean') return void res.status(400).json({ error: 'Bad value.' });
    const { changes } = db.prepare('UPDATE items SET sold_out = ? WHERE id = ?').run(soldOut ? 1 : 0, Number(req.params.id));
    if (!changes) return void res.status(404).json({ error: 'Item not found.' });
    res.json({ ok: true });
  });

  /** Checks an item from the edit form. Returns the columns to save, or an error message. */
  function parseItem(b: Record<string, any>) {
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (!name || name.length > 60) return 'Item name: 1 to 60 letters.';
    if (!db.prepare('SELECT 1 FROM categories WHERE id = ?').get(b.categoryId)) return 'Choose a category.';
    const description = typeof b.description === 'string' ? b.description.trim() : '';
    if (description.length > 140) return 'Keep the description under 140 letters.';
    if (![null, 'veg', 'egg', 'nonveg'].includes(b.diet)) return 'Bad food type.';
    const sized = b.sizes != null;
    if (sized ? ![b.sizes.s, b.sizes.m, b.sizes.l].every(price) : !price(b.price))
      return 'Prices must be whole rupees from ₹1 to ₹10,000.';
    return {
      category_id: b.categoryId as number,
      name,
      description,
      diet: b.diet as string | null,
      price: sized ? null : (b.price as number),
      price_s: sized ? b.sizes.s : null,
      price_m: sized ? b.sizes.m : null,
      price_l: sized ? b.sizes.l : null,
      to_confirm: b.toConfirm ? 1 : 0,
    };
  }

  r.post('/items', owner, (req, res) => {
    const it = parseItem(req.body ?? {});
    if (typeof it === 'string') return void res.status(400).json({ error: it });
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO items (category_id, name, description, diet, price, price_s, price_m, price_l, to_confirm, sort)
         VALUES (@category_id, @name, @description, @diet, @price, @price_s, @price_m, @price_l, @to_confirm, @sort)`,
      )
      .run({ ...it, sort: nextSort('items', it.category_id) });
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  r.post('/items/:id', owner, (req, res) => {
    const old = item(req.params.id);
    if (!old) return void res.status(404).json({ error: 'Item not found.' });
    const it = parseItem(req.body ?? {});
    if (typeof it === 'string') return void res.status(400).json({ error: it });
    const sort = it.category_id === old.category_id ? old.sort : nextSort('items', it.category_id);
    db.prepare(
      `UPDATE items SET category_id = @category_id, name = @name, description = @description, diet = @diet, price = @price,
         price_s = @price_s, price_m = @price_m, price_l = @price_l, to_confirm = @to_confirm, sort = @sort WHERE id = @id`,
    ).run({ ...it, sort, id: old.id });
    res.json({ ok: true });
  });

  const removePhotoFile = (photo: string | null) =>
    photo?.startsWith('/uploads/') && unlink(join(uploadsDir, photo.slice('/uploads/'.length))).catch(() => {});

  r.post('/items/:id/delete', owner, (req, res) => {
    const old = item(req.params.id);
    if (!old) return void res.status(404).json({ error: 'Item not found.' });
    db.prepare('DELETE FROM items WHERE id = ?').run(old.id); // past orders keep their own copy of name and price
    removePhotoFile(old.photo);
    res.json({ ok: true });
  });

  // Move up (-1) or down (+1) within its category / the category list.
  const move = (table: 'items' | 'categories', id: number, dir: unknown, scope = '') => {
    if (dir !== -1 && dir !== 1) return false;
    const rows = db.prepare(`SELECT id, sort FROM ${table} ${scope} ORDER BY sort`).all() as { id: number; sort: number }[];
    const i = rows.findIndex((x) => x.id === id);
    const j = i + (dir as number);
    if (i < 0 || j < 0 || j >= rows.length) return true; // already at the end
    db.transaction(() => {
      const set = db.prepare(`UPDATE ${table} SET sort = ? WHERE id = ?`);
      rows.forEach((x, k) => set.run(k === i ? j : k === j ? i : k, x.id)); // also tidies up gaps
    })();
    return true;
  };

  r.post('/items/:id/move', owner, (req, res) => {
    const old = item(req.params.id);
    if (!old) return void res.status(404).json({ error: 'Item not found.' });
    if (!move('items', old.id, req.body?.dir, `WHERE category_id = ${Number(old.category_id)}`))
      return void res.status(400).json({ error: 'Bad direction.' });
    res.json({ ok: true });
  });

  // Photo: any phone/camera JPG, PNG or WebP → small square WebP (also strips location data from the file).
  r.post(
    '/items/:id/photo',
    owner,
    express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '12mb' }),
    async (req, res) => {
      const old = item(req.params.id);
      if (!old) return void res.status(404).json({ error: 'Item not found.' });
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        return void res.status(400).json({ error: 'Choose a JPG, PNG or WebP photo.' });
      let webp: Buffer;
      try {
        webp = await sharp(req.body, { limitInputPixels: 200_000_000 })
          .rotate()
          .resize(480, 480, { fit: 'cover' })
          .webp({ quality: 72 })
          .toBuffer();
      } catch {
        return void res.status(400).json({ error: 'That file is not a photo we can read.' });
      }
      const photo = `/uploads/${randomBytes(9).toString('base64url')}.webp`;
      await writeFile(join(uploadsDir, photo.slice('/uploads/'.length)), webp);
      db.prepare('UPDATE items SET photo = ? WHERE id = ?').run(photo, old.id);
      removePhotoFile(old.photo);
      res.json({ photo });
    },
  );

  r.post('/items/:id/photo/delete', owner, (req, res) => {
    const old = item(req.params.id);
    if (!old) return void res.status(404).json({ error: 'Item not found.' });
    db.prepare('UPDATE items SET photo = NULL WHERE id = ?').run(old.id);
    removePhotoFile(old.photo);
    res.json({ ok: true });
  });

  const categoryName = (v: unknown) => (typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 40 ? v.trim() : null);
  const sameName = (name: string, id = 0) =>
    db.prepare('SELECT 1 FROM categories WHERE name = ? COLLATE NOCASE AND id != ?').get(name, id);

  r.post('/categories', owner, (req, res) => {
    const name = categoryName(req.body?.name);
    if (!name) return void res.status(400).json({ error: 'Category name: 1 to 40 letters.' });
    if (sameName(name)) return void res.status(409).json({ error: 'That category already exists.' });
    const { lastInsertRowid } = db.prepare('INSERT INTO categories (name, sort) VALUES (?, ?)').run(name, nextSort('categories'));
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  r.post('/categories/:id', owner, (req, res) => {
    const name = categoryName(req.body?.name);
    const id = Number(req.params.id);
    if (!name) return void res.status(400).json({ error: 'Category name: 1 to 40 letters.' });
    if (sameName(name, id)) return void res.status(409).json({ error: 'That category already exists.' });
    const { changes } = db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, id);
    if (!changes) return void res.status(404).json({ error: 'Category not found.' });
    res.json({ ok: true });
  });

  r.post('/categories/:id/move', owner, (req, res) => {
    if (!move('categories', Number(req.params.id), req.body?.dir)) return void res.status(400).json({ error: 'Bad direction.' });
    res.json({ ok: true });
  });

  r.post('/categories/:id/delete', owner, (req, res) => {
    const id = Number(req.params.id);
    if (db.prepare('SELECT 1 FROM items WHERE category_id = ?').get(id))
      return void res.status(409).json({ error: 'Move or delete its items first.' });
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  return r;
}
