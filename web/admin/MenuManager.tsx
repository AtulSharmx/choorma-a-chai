import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import { KulhadIcon } from '../icons.tsx';

type Category = { id: number; name: string };
type Item = {
  id: number;
  categoryId: number;
  name: string;
  soldOut: number;
  // owner only:
  description?: string;
  price?: number | null;
  priceS?: number | null;
  priceM?: number | null;
  priceL?: number | null;
  diet?: string | null;
  photo?: string | null;
  toConfirm?: number;
};
type Menu = { categories: Category[]; items: Item[] };

export const DIETS: Record<string, string> = { veg: 'Veg', egg: 'Egg', nonveg: 'Non-veg' };

/** Menu screen. Counter: sold-out switches only. Owner: edit everything. */
export function MenuManager({ owner }: { owner: boolean }) {
  const [menu, setMenu] = useState<Menu>();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Item | 'new' | null>(null);
  const [error, setError] = useState('');
  const refresh = () => api<Menu>('/admin/menu').then(setMenu, (e) => setError(e.message));
  useEffect(() => {
    refresh();
  }, []);
  const run = (p: Promise<unknown>) => p.then(() => (setError(''), refresh()), (e) => setError(e.message));

  if (!menu) return null;
  const q = query.trim().toLowerCase();
  const items = menu.items.filter((i) => i.name.toLowerCase().includes(q));
  const toConfirm = menu.items.filter((i) => i.toConfirm).length;

  function addCategory() {
    const name = prompt('New category name');
    if (name) run(api('/admin/menu/categories', { name }));
  }

  return (
    <main className="admin-page">
      <header className="topbar">
        <h1>Menu</h1>
        <div className="topbar-controls">
          <input
            type="search"
            className="search-small"
            placeholder="Find an item…"
            aria-label="Find an item"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {owner && (
            <>
              <button onClick={() => setEditing('new')}>Add item</button>
              <button onClick={addCategory}>Add category</button>
            </>
          )}
        </div>
      </header>
      <div className="admin-body">
        {error && (
          <p className="banner off" role="alert">
            {error}
          </p>
        )}
        {owner && toConfirm > 0 && (
          <p className="banner">
            {toConfirm} {toConfirm === 1 ? 'item is' : 'items are'} marked “to confirm” (name or price unclear on the printed
            menu). Check and save them to clear the mark.
          </p>
        )}
        {!owner && <p className="muted">Switch an item to “Sold out” and customers can’t order it until you switch it back.</p>}

        {menu.categories.map((c, ci) => {
          const inCat = items.filter((i) => i.categoryId === c.id);
          if (q && !inCat.length) return null;
          return (
            <section key={c.id} className="card menu-cat">
              <div className="menu-cat-head">
                <h2>{c.name}</h2>
                {owner && !q && (
                  <div className="row-buttons">
                    <button onClick={() => run(api(`/admin/menu/categories/${c.id}/move`, { dir: -1 }))} disabled={ci === 0} aria-label={`Move ${c.name} up`}>
                      ↑
                    </button>
                    <button
                      onClick={() => run(api(`/admin/menu/categories/${c.id}/move`, { dir: 1 }))}
                      disabled={ci === menu.categories.length - 1}
                      aria-label={`Move ${c.name} down`}
                    >
                      ↓
                    </button>
                    <button
                      onClick={() => {
                        const name = prompt('Rename category', c.name);
                        if (name) run(api(`/admin/menu/categories/${c.id}`, { name }));
                      }}
                    >
                      Rename
                    </button>
                    <button onClick={() => confirm(`Delete category “${c.name}”?`) && run(api(`/admin/menu/categories/${c.id}/delete`, {}))}>
                      Delete
                    </button>
                  </div>
                )}
              </div>
              {inCat.length === 0 && <p className="muted">No items.</p>}
              <ul className="menu-items">
                {inCat.map((i, ii) => (
                  <li key={i.id} className={i.toConfirm ? 'to-confirm' : undefined}>
                    {owner && (i.photo ? <img className="photo" src={i.photo} alt="" /> : <span className="photo placeholder"><KulhadIcon /></span>)}
                    <span className="menu-item-text">
                      <b>{i.name}</b>
                      {owner && (
                        <span className="muted">
                          {i.price != null ? `₹${i.price}` : `S ₹${i.priceS} · M ₹${i.priceM} · L ₹${i.priceL}`}
                          {i.diet && ` · ${DIETS[i.diet]}`}
                        </span>
                      )}
                      {!!i.toConfirm && <span className="new-tag">To confirm</span>}
                    </span>
                    <label className="switch">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={!i.soldOut}
                        onChange={() => run(api(`/admin/menu/items/${i.id}/sold-out`, { soldOut: !i.soldOut }))}
                        aria-label={`${i.name} available`}
                      />
                      <span className={i.soldOut ? 'error' : undefined}>{i.soldOut ? 'Sold out' : 'Available'}</span>
                    </label>
                    {owner && (
                      <span className="row-buttons">
                        {!q && (
                          <>
                            <button onClick={() => run(api(`/admin/menu/items/${i.id}/move`, { dir: -1 }))} disabled={ii === 0} aria-label={`Move ${i.name} up`}>
                              ↑
                            </button>
                            <button
                              onClick={() => run(api(`/admin/menu/items/${i.id}/move`, { dir: 1 }))}
                              disabled={ii === inCat.length - 1}
                              aria-label={`Move ${i.name} down`}
                            >
                              ↓
                            </button>
                          </>
                        )}
                        <button onClick={() => setEditing(i)}>Edit</button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {owner && editing && (
        <ItemEditor
          item={editing === 'new' ? null : editing}
          categories={menu.categories}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}
    </main>
  );
}

function ItemEditor(p: { item: Item | null; categories: Category[]; onClose: () => void; onSaved: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const it = p.item;
  const [sized, setSized] = useState(it ? it.price == null : false);
  const [photo, setPhoto] = useState(it?.photo ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => ref.current?.showModal(), []);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const body = {
      categoryId: Number(f.categoryId),
      name: f.name,
      description: f.description,
      diet: f.diet || null,
      toConfirm: f.toConfirm === 'on',
      ...(sized ? { sizes: { s: Number(f.s), m: Number(f.m), l: Number(f.l) } } : { price: Number(f.price) }),
    };
    try {
      await api(it ? `/admin/menu/items/${it.id}` : '/admin/menu/items', body);
      p.onSaved();
      ref.current?.close();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function upload(file: File) {
    setBusy(true);
    setError('');
    const res = await fetch(`/api/admin/menu/items/${it!.id}/photo`, {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? 'Use a JPG, PNG or WebP photo (up to 12 MB).');
    setPhoto(data.photo);
    p.onSaved();
  }

  const remove = async (path: string, ask: string, after: () => void) => {
    if (!confirm(ask)) return;
    try {
      await api(path, {});
      after();
      p.onSaved();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <dialog ref={ref} className="editor" onClose={p.onClose} aria-labelledby="editor-title">
      <form onSubmit={save}>
        <h2 id="editor-title">{it ? `Edit ${it.name}` : 'Add an item'}</h2>
        <div className="form-grid">
          <label>
            Category
            <select name="categoryId" defaultValue={it?.categoryId ?? p.categories[0]?.id}>
              {p.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Name
            <input name="name" required maxLength={60} defaultValue={it?.name} />
          </label>
          <label>
            Food type
            <select name="diet" defaultValue={it?.diet ?? ''}>
              <option value="">Not shown</option>
              {Object.entries(DIETS).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Short description (optional)
          <input name="description" maxLength={140} defaultValue={it?.description} />
        </label>
        <label className="check">
          <input type="checkbox" checked={sized} onChange={(e) => setSized(e.target.checked)} /> Sold in sizes S / M / L
        </label>
        <div className="form-grid">
          {sized ? (
            (['s', 'm', 'l'] as const).map((s) => (
              <label key={s}>
                {s.toUpperCase()} price (₹)
                <input
                  name={s}
                  type="number"
                  min={1}
                  max={10000}
                  required
                  defaultValue={{ s: it?.priceS, m: it?.priceM, l: it?.priceL }[s] ?? undefined}
                />
              </label>
            ))
          ) : (
            <label>
              Price (₹)
              <input name="price" type="number" min={1} max={10000} required defaultValue={it?.price ?? undefined} />
            </label>
          )}
        </div>
        <label className="check">
          <input name="toConfirm" type="checkbox" defaultChecked={!!it?.toConfirm} /> Mark “to confirm” (name or price not sure yet)
        </label>

        {it && (
          <div className="photo-edit">
            {photo ? <img className="photo" src={photo} alt="" /> : <span className="photo placeholder"><KulhadIcon /></span>}
            <label className="button">
              {busy ? 'Uploading…' : photo ? 'Replace photo' : 'Add photo'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
              />
            </label>
            {photo && (
              <button type="button" onClick={() => remove(`/admin/menu/items/${it.id}/photo/delete`, 'Remove this photo?', () => setPhoto(null))}>
                Remove photo
              </button>
            )}
          </div>
        )}
        {!it && <p className="muted">Save first, then open the item again to add a photo.</p>}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row-buttons">
          <button className="primary narrow">Save</button>
          <button type="button" onClick={() => ref.current?.close()}>
            Cancel
          </button>
          {it && (
            <button
              type="button"
              className="danger"
              onClick={() => remove(`/admin/menu/items/${it.id}/delete`, `Delete “${it.name}” from the menu?`, () => ref.current?.close())}
            >
              Delete item
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
