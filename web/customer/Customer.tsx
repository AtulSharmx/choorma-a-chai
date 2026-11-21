import { useEffect, useState } from 'react';
import type { CartLine, MenuItem } from '../../server/pricing.ts';
import { api } from '../api.ts';
import { Link, usePath } from '../nav.tsx';
import { load, loadSession, save, saveSession } from '../storage.ts';
import { Checkout } from './Cart.tsx';
import { validLines, type Me, type Status } from './cart.ts';
import { tableFrom, validTable } from './flow.ts';
import { MePage } from './Me.tsx';
import { Menu } from './Menu.tsx';
import { OrderPage } from './Order.tsx';

export function Customer() {
  const path = usePath().replace(/\/+$/, ''); // "/menu/" and "/menu" are the same page
  const [menu, setMenu] = useState<MenuItem[]>();
  const [status, setStatus] = useState<Status>();
  const [me, setMe] = useState<Me>();
  const [failed, setFailed] = useState(false);
  const [cart, setCartState] = useState<CartLine[]>(() => load('cart', []));
  // Each table's QR opens /menu?table=N. Read before the menu tidies the address bar; remembered for this
  // browser tab, so a reload or the cart keeps it. Without one (website, shared link) the checkout asks.
  const [table, setTableState] = useState<number | null>(() => {
    const scanned = tableFrom(location.search);
    if (scanned) saveSession('table', scanned);
    return scanned ?? loadSession<number | null>('table', null);
  });
  const setCart = (c: CartLine[]) => {
    setCartState(c);
    save('cart', c);
  };
  const setTable = (t: number) => {
    setTableState(t);
    saveSession('table', t);
  };
  const refreshMe = () => api<Me>('/me').then(setMe, () => {});
  // Only a table the cafe has now (the owner may have set fewer tables since).
  const tableNow = status ? validTable(table, status.tableCount) : null;

  useEffect(() => {
    api<MenuItem[]>('/menu').then((m) => {
      setMenu(m);
      setCart(validLines(cart, m));
    }, () => setFailed(true));
    api<Status>('/status').then(setStatus, () => {});
    refreshMe();
  }, []);

  if (path.startsWith('/order/'))
    return <OrderPage id={path.slice('/order/'.length)} me={me} refreshMe={refreshMe} status={status} />;
  if (path === '/me') return <MePage me={me} status={status} />;
  if (path !== '/menu' && path !== '/cart') return <NotFound />;
  if (failed)
    return (
      <main className="page">
        <p className="error" role="alert">
          The menu didn't load. Check your internet and try again.
        </p>
        <button onClick={() => location.reload()}>Try again</button>
      </main>
    );
  if (!menu) return null;
  if (path === '/cart')
    return (
      <Checkout {...{ menu, cart, setCart, status, me, setTable }} table={tableNow} onPlaced={refreshMe} />
    );
  return <Menu menu={menu} cart={cart} setCart={setCart} status={status} me={me} table={tableNow} />;
}

function NotFound() {
  return (
    <main className="page not-found">
      <h1>This page doesn't exist</h1>
      <p>Check the address, or go to the menu.</p>
      <Link to="/menu" className="button primary">
        See the menu
      </Link>
      {/* A plain link: the website is not part of this app. */}
      <a href="/" className="button outline-button">
        Go to the website
      </a>
    </main>
  );
}
