import { useEffect, useState } from 'react';
import type { CartLine, MenuItem } from '../../server/pricing.ts';
import { api } from '../api.ts';
import { Link, usePath } from '../nav.tsx';
import { load, save } from '../storage.ts';
import { Checkout } from './Cart.tsx';
import { validLines, type Me, type OrderType, type Status } from './cart.ts';
import { useDeliveryCheck } from './location.ts';
import { MePage } from './Me.tsx';
import { Menu } from './Menu.tsx';
import { OrderPage } from './Order.tsx';

// The pickup/delivery choice lasts for this visit only (sessionStorage).
const session = {
  get: (k: string) => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      sessionStorage.setItem(k, v);
    } catch {
      // private mode: the choice just isn't remembered
    }
  },
};

export function Customer() {
  const path = usePath().replace(/\/+$/, ''); // "/menu/" and "/menu" are the same page
  const [menu, setMenu] = useState<MenuItem[]>();
  const [status, setStatus] = useState<Status>();
  const [me, setMe] = useState<Me>();
  const [failed, setFailed] = useState(false);
  const [cart, setCartState] = useState<CartLine[]>(() => load('cart', []));
  // One QR for tables, posters and shared links: the customer chooses pickup or delivery in the cart.
  const [type, setTypeState] = useState<OrderType | null>(() => session.get('orderType') as OrderType | null);
  const setCart = (c: CartLine[]) => {
    setCartState(c);
    save('cart', c);
  };
  const setType = (t: OrderType) => {
    setTypeState(t);
    session.set('orderType', t);
  };
  const refreshMe = () => api<Me>('/me').then(setMe, () => {});
  const { located, locate } = useDeliveryCheck(status?.delivery);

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
      <Checkout {...{ menu, cart, setCart, status, me, type, setType, located, locate }} onPlaced={refreshMe} />
    );
  return <Menu menu={menu} cart={cart} setCart={setCart} status={status} me={me} />;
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
