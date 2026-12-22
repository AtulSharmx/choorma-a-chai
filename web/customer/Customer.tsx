import { useEffect, useRef, useState } from 'react';
import type { CartLine, MenuItem } from '../../server/pricing.ts';
import { api } from '../api.ts';
import { Splash } from '../icons.tsx';
import { Link, navigate, usePath } from '../nav.tsx';
import { load, loadSession, save, saveSession } from '../storage.ts';
import { Checkout } from './Cart.tsx';
import { validLines, withoutLines, type Me, type Status } from './cart.ts';
import { tableFrom, validTable } from './flow.ts';
import { MePage } from './Me.tsx';
import { Menu, MenuSkeleton } from './Menu.tsx';
import { OrderPage } from './Order.tsx';

const REFRESH_MS = 60_000; // a customer can sit with the menu open for an hour: prices, sold out and closing time move on
const RETRY_MS = 4_000;

export function Customer() {
  const path = usePath().replace(/\/+$/, ''); // "/menu/" and "/menu" are the same page
  const [menu, setMenu] = useState<MenuItem[]>();
  const [status, setStatus] = useState<Status>();
  const [me, setMe] = useState<Me>();
  const [offline, setOffline] = useState(false);
  const [cart, setCartState] = useState<CartLine[]>(() => load('cart', []));
  // Each table's QR opens /menu?table=N. Read before the menu tidies the address bar; remembered for this
  // browser tab, so a reload or the cart keeps it. Without one (website, shared link) the menu can be
  // browsed, but ordering needs the table's QR: nobody picks a table by hand.
  const [scanned] = useState(() => tableFrom(location.search));
  const [remembered] = useState(() => loadSession<number | null>('table', null));
  const setCart = (c: CartLine[]) => {
    setCartState(c);
    save('cart', c);
  };
  const refreshMe = () => api<Me>('/me').then(setMe, () => {});
  // Only a table the cafe has now (the owner may have set fewer tables since). Until we know, trust the QR.
  const table = status ? (validTable(scanned, status.tableCount) ?? validTable(remembered, status.tableCount)) : (scanned ?? remembered);
  useEffect(() => {
    if (status && table) saveSession('table', table);
  }, [!status, table]);

  // The menu and the open/closed status: now, once a minute, and when the phone wakes up. Retried soon when it fails.
  const refreshMenu = useRef(() => {});
  const cartNow = useRef(cart);
  cartNow.current = cart;
  const menuNow = useRef(menu);
  menuNow.current = menu;
  useEffect(() => {
    let timer = 0;
    let stopped = false;
    const refresh = async () => {
      clearTimeout(timer);
      let wait = REFRESH_MS;
      if (!document.hidden) {
        try {
          const [m, s] = await Promise.all([api<MenuItem[]>('/menu'), api<Status>('/status')]);
          if (stopped) return;
          setMenu(m);
          setStatus(s);
          setOffline(false);
          const valid = validLines(cartNow.current, m);
          if (valid.length !== cartNow.current.length) setCart(valid);
        } catch {
          if (stopped) return;
          setOffline(true);
          wait = RETRY_MS;
        }
      }
      clearTimeout(timer);
      timer = window.setTimeout(refresh, wait);
    };
    const onWake = () => {
      if (document.hidden) return;
      refresh();
      refreshMe();
    };
    // The same cart open in another tab.
    const onOtherTab = (e: StorageEvent) => {
      if (e.key !== 'cart') return;
      const theirs = load<CartLine[]>('cart', []);
      setCartState(menuNow.current ? validLines(theirs, menuNow.current) : theirs);
    };
    addEventListener('storage', onOtherTab);
    refreshMenu.current = refresh;
    refresh();
    // Paid, but the page was closed before the order was confirmed: the checkout finishes it.
    if (load('paid', null) && location.pathname !== '/cart') navigate('/cart', { replace: true });
    document.addEventListener('visibilitychange', onWake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onWake);
      removeEventListener('storage', onOtherTab);
    };
  }, []);
  // Orders and kulhads move on while the customer looks around: each screen opens with the latest.
  useEffect(() => void refreshMe(), [path]);

  if (path.startsWith('/order/'))
    return <OrderPage key={path} id={path.slice('/order/'.length)} me={me} refreshMe={refreshMe} status={status} />;
  if (path === '/me') return <MePage me={me} status={status} />;
  if (path !== '/menu' && path !== '/cart') return <NotFound />;
  if (!menu || !status)
    return offline ? (
      <main className="page message">
        <h1>The menu didn't load</h1>
        <p role="alert">Check your internet. We keep trying, and the menu opens by itself.</p>
        <button onClick={() => location.reload()}>Try again</button>
      </main>
    ) : path === '/cart' ? (
      <Splash />
    ) : (
      <MenuSkeleton table={table} />
    );
  const onPlaced = (ordered: CartLine[]) => {
    setCart(withoutLines(cartNow.current, ordered));
    refreshMe();
  };
  if (path === '/cart') return <Checkout {...{ menu, cart, setCart, status, me, table, onPlaced }} refreshMenu={() => refreshMenu.current()} />;
  return <Menu {...{ menu, cart, setCart, status, me, refreshMe, table }} />;
}

function NotFound() {
  return (
    <main className="page message">
      <h1>This page doesn't exist</h1>
      <p>Check the address, or go to the menu.</p>
      <Link to="/menu" className="button primary">
        See the menu
      </Link>
      {/* A plain link: the website is not part of this app. */}
      <a href="/" className="button">
        Go to the website
      </a>
    </main>
  );
}
