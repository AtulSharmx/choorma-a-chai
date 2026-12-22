import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import { useDialog } from '../customer/dialog.ts';
import { ChevronIcon, CloseIcon, KulhadIcon } from '../icons.tsx';
import { Loading, PageHead, useAsk, useToast } from './ui.tsx';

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
  const [reordering, setReordering] = useState<number | null>(null); // the category whose arrows show
  const [error, setError] = useState('');
  const [switching, setSwitching] = useState<Record<number, boolean>>({}); // item id → sold out or not, until the server confirms
  const { run, toast } = useToast();
  const { ask, dialog } = useAsk();
  const refresh = () =>
    api<Menu>('/admin/menu').then(
      (m) => {
        setError('');
        setMenu(m);
      },
      (e) => setError(e.message),
    );
  useEffect(() => {
    refresh();
  }, []);
  const change = async (path: string, body: object, done?: string) => {
    const ok = await run(api(`/admin/menu/${path}`, body), done);
    if (ok) await refresh();
    return ok;
  };

  const q = query.trim().toLowerCase();
  const items = menu?.items.filter((i) => i.name.toLowerCase().includes(q)) ?? [];
  const toConfirm = menu?.items.filter((i) => i.toConfirm).length ?? 0;
  const nothing = menu && q && items.length === 0;

  async function switchSoldOut(i: Item) {
    if (i.id in switching) return;
    setSwitching((s) => ({ ...s, [i.id]: !i.soldOut }));
    await change(`items/${i.id}/sold-out`, { soldOut: !i.soldOut });
    setSwitching(({ [i.id]: _, ...rest }) => rest); // failed: the switch goes back
  }

  async function addCategory() {
    const name = await ask({ title: 'Add a category', action: 'Add category', input: { label: 'Name' } });
    if (name) change('categories', { name }, `${name} added at the end of the menu.`);
  }
  async function renameCategory(c: Category) {
    const name = await ask({ title: `Rename ${c.name}`, action: 'Rename', input: { label: 'New name', value: c.name } });
    if (name && name !== c.name) change(`categories/${c.id}`, { name }, `Renamed to ${name}.`);
  }
  async function deleteCategory(c: Category) {
    const yes = await ask({
      title: `Delete the category ${c.name}?`,
      text: 'Only an empty category can be deleted. Move or delete its items first.',
      action: 'Delete category',
      danger: true,
    });
    if (yes) change(`categories/${c.id}/delete`, {}, `${c.name} deleted.`);
  }

  return (
    <main className="admin-page">
      <PageHead title="Menu">
        <input
          type="search"
          className="search-small"
          placeholder="Find an item"
          aria-label="Find an item"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {owner && (
          <>
            <button onClick={addCategory}>Add category</button>
            <button className="primary" onClick={() => setEditing('new')}>
              Add item
            </button>
          </>
        )}
      </PageHead>
      <div className="admin-body">
        {!menu && <Loading error={error} retry={refresh} />}
        {menu && error && <Loading error={error} retry={refresh} />}
        {owner && toConfirm > 0 && (
          <p className="banner">
            {toConfirm} {toConfirm === 1 ? 'item is' : 'items are'} marked “to confirm”: the name or price was unclear on the
            printed menu. Open each one, untick “to confirm” and save.
          </p>
        )}
        {!owner && <p className="muted">Switch an item to “Sold out” and customers can’t order it until you switch it back.</p>}
        {nothing && <p className="empty">No item has “{query.trim()}” in its name.</p>}

        {menu?.categories.map((c, ci) => {
          const inCat = items.filter((i) => i.categoryId === c.id);
          if (q && !inCat.length) return null;
          // Arrows only while this category is being reordered: the rest of the screen stays calm.
          const moving = owner && !q && reordering === c.id;
          return (
            <section key={c.id} className="card flush menu-cat">
              <div className="card-head">
                <h2>
                  {c.name} <span className="muted">{inCat.length}</span>
                </h2>
                {owner && !q && (
                  <div className="row-buttons">
                    {moving && (
                      <>
                        <button
                          className="move up quiet-button"
                          onClick={() => change(`categories/${c.id}/move`, { dir: -1 })}
                          disabled={ci === 0}
                          aria-label={`Move ${c.name} up`}
                        >
                          <ChevronIcon size={18} />
                        </button>
                        <button
                          className="move down quiet-button"
                          onClick={() => change(`categories/${c.id}/move`, { dir: 1 })}
                          disabled={ci === menu.categories.length - 1}
                          aria-label={`Move ${c.name} down`}
                        >
                          <ChevronIcon size={18} />
                        </button>
                      </>
                    )}
                    <button
                      className="reorder quiet-button"
                      aria-pressed={moving}
                      onClick={() => setReordering(moving ? null : c.id)}
                    >
                      {moving ? 'Done' : 'Reorder'}
                    </button>
                    <button className="quiet-button" onClick={() => renameCategory(c)}>
                      Rename
                    </button>
                    <button className="quiet-button danger" onClick={() => deleteCategory(c)}>
                      Delete
                    </button>
                  </div>
                )}
              </div>
              {inCat.length === 0 && <p className="empty">No items in this category yet.</p>}
              <ul className={owner ? 'menu-items owner' : 'menu-items'}>
                {inCat.map((i, ii) => {
                  const soldOut = switching[i.id] ?? !!i.soldOut;
                  return (
                    <li key={i.id}>
                      {owner &&
                        (i.photo ? (
                          <img className="photo" src={i.photo} alt="" loading="lazy" />
                        ) : (
                          <span className="photo placeholder">
                            <KulhadIcon />
                          </span>
                        ))}
                      <span className="mi-name">
                        {i.name}
                        {i.diet && <small className="muted">{DIETS[i.diet]}</small>}
                        {!!i.toConfirm && <span className="new-tag">To confirm</span>}
                      </span>
                      {owner && (
                        <span className="mi-price">
                          {i.price != null ? (
                            `₹${i.price}`
                          ) : (
                            <>
                              <small>S</small> ₹{i.priceS} <small>M</small> ₹{i.priceM} <small>L</small> ₹{i.priceL}
                            </>
                          )}
                        </span>
                      )}
                      <label className={soldOut ? 'switch sold-out' : 'switch'}>
                        <input
                          type="checkbox"
                          role="switch"
                          checked={!soldOut}
                          onChange={() => switchSoldOut(i)}
                          aria-label={`${i.name} available`}
                        />
                        {soldOut ? 'Sold out' : 'Available'}
                      </label>
                      {owner && (
                        <span className="row-buttons">
                          {moving && (
                            <>
                              <button
                                className="move up quiet-button"
                                onClick={() => change(`items/${i.id}/move`, { dir: -1 })}
                                disabled={ii === 0}
                                aria-label={`Move ${i.name} up`}
                              >
                                <ChevronIcon size={18} />
                              </button>
                              <button
                                className="move down quiet-button"
                                onClick={() => change(`items/${i.id}/move`, { dir: 1 })}
                                disabled={ii === inCat.length - 1}
                                aria-label={`Move ${i.name} down`}
                              >
                                <ChevronIcon size={18} />
                              </button>
                            </>
                          )}
                          <button className="quiet-button" onClick={() => setEditing(i)} aria-label={`Edit ${i.name}`}>
                            Edit
                          </button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {owner && menu && editing && (
        <ItemEditor
          key={editing === 'new' ? 'new' : editing.id}
          item={editing === 'new' ? null : editing}
          categories={menu.categories}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}
      {toast}
      {dialog}
    </main>
  );
}

function ItemEditor(p: { item: Item | null; categories: Category[]; onClose: () => void; onSaved: () => void }) {
  const { close, props } = useDialog(p.onClose);
  const { ask, dialog } = useAsk();
  const it = p.item;
  const [sized, setSized] = useState(it ? it.price == null : false);
  const [photo, setPhoto] = useState(it?.photo ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'' | 'saving' | 'photo'>('');

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const body = {
      categoryId: Number(f.categoryId),
      name: f.name,
      description: f.description,
      diet: f.diet || null,
      toConfirm: f.toConfirm === 'on',
      ...(sized ? { sizes: { s: Number(f.s), m: Number(f.m), l: Number(f.l) } } : { price: Number(f.price) }),
    };
    setBusy('saving');
    setError('');
    try {
      await api(it ? `/admin/menu/items/${it.id}` : '/admin/menu/items', body);
      p.onSaved();
      close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ''; // choosing the same file again tries again
    if (!file) return;
    setBusy('photo');
    setError('');
    try {
      const res = await fetch(`/api/admin/menu/items/${it!.id}/photo`, {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? 'Use a JPG, PNG or WebP photo (up to 12 MB).');
      setPhoto(data.photo);
      p.onSaved();
    } catch {
      setError('The photo was not uploaded: no connection. Please try again.');
    } finally {
      setBusy('');
    }
  }

  const remove = async (path: string, question: Parameters<typeof ask>[0], after: () => void) => {
    if (!(await ask({ ...question, danger: true }))) return;
    try {
      await api(path, {});
      after();
      p.onSaved();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    // No closing on a tap outside: what was typed would be lost.
    <dialog {...props} onClick={undefined} className="editor" aria-labelledby="editor-title">
      <form onSubmit={save}>
        <header>
          <h2 id="editor-title">{it ? `Edit ${it.name}` : 'Add an item'}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={close}>
            <CloseIcon />
          </button>
        </header>
        <div className="editor-body">
          <div className="form-grid">
            <label className="field">
              Category
              <select name="categoryId" defaultValue={it?.categoryId ?? p.categories[0]?.id}>
                {p.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Name
              <input name="name" required maxLength={60} defaultValue={it?.name} />
            </label>
            <label className="field">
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
          <label className="field">
            Short description (optional)
            <input name="description" maxLength={140} defaultValue={it?.description} />
          </label>
          <label className="check">
            <input type="checkbox" checked={sized} onChange={(e) => setSized(e.target.checked)} /> Sold in sizes S / M / L
          </label>
          <div className="form-grid">
            {sized ? (
              (['s', 'm', 'l'] as const).map((s) => (
                <label key={s} className="field">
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
              <label className="field">
                Price (₹)
                <input name="price" type="number" min={1} max={10000} required defaultValue={it?.price ?? undefined} />
              </label>
            )}
          </div>
          <label className="check">
            <input name="toConfirm" type="checkbox" defaultChecked={!!it?.toConfirm} /> Mark “to confirm” (name or price not sure
            yet)
          </label>

          {it && (
            <div className="photo-edit">
              {photo ? (
                <img className="photo" src={photo} alt="" />
              ) : (
                <span className="photo placeholder">
                  <KulhadIcon />
                </span>
              )}
              <label className="button">
                {busy === 'photo' ? 'Uploading…' : photo ? 'Replace photo' : 'Add photo'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="visually-hidden"
                  disabled={!!busy}
                  onChange={(e) => upload(e.currentTarget)}
                />
              </label>
              {photo && (
                <button
                  type="button"
                  onClick={() =>
                    remove(
                      `/admin/menu/items/${it.id}/photo/delete`,
                      {
                        title: 'Remove this photo?',
                        text: 'The menu shows a plain kulhad picture instead.',
                        action: 'Remove photo',
                      },
                      () => setPhoto(null),
                    )
                  }
                >
                  Remove photo
                </button>
              )}
            </div>
          )}
          {!it && <p className="muted">Save first, then open the item again to add a photo.</p>}
        </div>

        <footer>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="row-buttons">
            {it && (
              <button
                type="button"
                className="quiet-button danger"
                onClick={() =>
                  remove(
                    `/admin/menu/items/${it.id}/delete`,
                    {
                      title: `Delete ${it.name}?`,
                      text: 'It leaves the menu for good. Past orders keep it.',
                      action: 'Delete item',
                    },
                    close,
                  )
                }
              >
                Delete item
              </button>
            )}
            <button type="button" className="push" onClick={close}>
              Cancel
            </button>
            <button className="primary" disabled={!!busy}>
              {busy === 'saving' ? 'Saving…' : 'Save'}
            </button>
          </div>
        </footer>
      </form>
      {dialog}
    </dialog>
  );
}
