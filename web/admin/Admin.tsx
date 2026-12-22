import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { to12h } from '../../server/time.ts';
import { api } from '../api.ts';
import type { Status } from '../customer/cart.ts';
import {
  BellIcon,
  BookIcon,
  ChartIcon,
  CheckIcon,
  EyeIcon,
  GearIcon,
  HistoryIcon,
  LogoutIcon,
  MenuIcon,
  ReceiptIcon,
  ShieldIcon,
  TagIcon,
  UsersIcon,
} from '../icons.tsx';
import { Link, usePath } from '../nav.tsx';
import { load, save } from '../storage.ts';
import { Customers } from './Customers.tsx';
import { useSidebar } from './sidebar.ts';
import { LiveOrders } from './LiveOrders.tsx';
import { MenuManager } from './MenuManager.tsx';
import { Notifications } from './Notifications.tsx';
import { Offers } from './Offers.tsx';
import { OrderHistory } from './OrderHistory.tsx';
import { Reports } from './Reports.tsx';
import { QrSheet, Settings } from './Settings.tsx';
import { Loading } from './ui.tsx';
import './admin.css';

// In code the roles stay 'owner' / 'counter'; people see Admin / Staff.
export type Role = 'owner' | 'counter';
export const ROLE_NAME: Record<Role, string> = { owner: 'Admin', counter: 'Staff' };
type Me = { setupNeeded: boolean; role: Role | null; payments?: { configured: boolean; testMode: boolean } };

const OWNER_IDLE_MS = 15 * 60_000;

/** Logging out works without internet too: the login screen comes at once, and the server hears about it when it can. */
const tellServer = () =>
  load('logoutPending', false) ? api('/auth/logout', {}).then(() => save('logoutPending', false)) : Promise.resolve();

export function Admin() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(false);
  const refresh = () =>
    tellServer()
      .then(() => api<Me>('/auth/me'))
      .then(
        (m) => {
          setError('');
          setMe(m);
        },
        (e) => setError(e.message),
      );
  const unknown = !me;
  useEffect(() => {
    refresh();
    addEventListener('online', refresh);
    const again = unknown ? setInterval(refresh, 5000) : 0; // the server may still be starting
    return () => {
      removeEventListener('online', refresh);
      clearInterval(again);
    };
  }, [unknown]);
  const showLogin = () => setMe((m) => m && { ...m, role: null });

  if (!me)
    return error ? (
      <main className="admin-main admin-body">
        <Loading error={error} retry={refresh} />
      </main>
    ) : null;
  if (me.setupNeeded)
    return (
      <Setup
        onDone={() => {
          setCreated(true);
          refresh();
        }}
      />
    );
  if (!me.role)
    return (
      <Login
        onDone={() => {
          save('logoutPending', false); // that was the login before this one
          refresh();
        }}
        created={created}
      />
    );
  if (me.role === 'owner' && location.pathname === '/admin/qr') return <QrSheet />; // printable, no sidebar
  return (
    <Shell
      role={me.role}
      testMode={!!me.payments?.testMode}
      onSessionEnded={showLogin}
      onLogout={() => {
        save('logoutPending', true);
        showLogin();
        tellServer().catch(() => {}); // offline: refresh() tries again when the internet is back
      }}
    />
  );
}

/** Submits a form as JSON and shows the server's error message, if any. */
function useSubmit(path: string, onDone: () => void) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(path, Object.fromEntries(new FormData(e.currentTarget)));
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { submit, error, busy };
}

/** Login and first-time setup: the cafe on one side, the form on the other. */
function AuthLayout({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>();
  useEffect(() => {
    api<Status>('/status').then(setStatus, () => {});
  }, []);
  return (
    <div className="auth">
      <aside className="auth-brand">
        <img src="/logo.webp" alt="" width="240" height="240" />
        <div>
          <p className="auth-cafe">Choorma à Chai</p>
          <p className="auth-tagline">Every Kulhad Starts A Conversation</p>
        </div>
        {status && (
          <p className={status.closedReason ? 'auth-status closed' : 'auth-status'}>
            <span className="dot" aria-hidden="true" />
            {status.closedReason ? 'Not taking orders right now' : `Open for orders till ${to12h(status.lastOrderTime)}`}
          </p>
        )}
      </aside>
      <main className="auth-main">{children}</main>
    </div>
  );
}

const ROLE_CARDS: { role: Role; icon: ReactNode; hint: string }[] = [
  { role: 'counter', icon: <ReceiptIcon />, hint: 'Live orders and sold-out items. Stays logged in all day.' },
  { role: 'owner', icon: <ShieldIcon />, hint: 'Everything, plus prices, reports and settings. Logs out after 15 min idle.' },
];

function Login({ onDone, created }: { onDone: () => void; created: boolean }) {
  const { submit, error, busy } = useSubmit('/auth/login', onDone);
  const [role, setRole] = useState<Role>(() => load('loginRole', 'counter'));
  const [show, setShow] = useState(false);
  return (
    <AuthLayout>
      <form className="auth-form" onSubmit={submit}>
        <header>
          <h1>Log in to the dashboard</h1>
          <p className="muted">Choose who is using this laptop, then enter that password.</p>
        </header>
        {created && (
          <p className="auth-note">
            <CheckIcon size={20} /> Both logins are ready. Log in with one of them.
          </p>
        )}
        <fieldset className="role-cards">
          <legend className="visually-hidden">Who is logging in?</legend>
          {ROLE_CARDS.map((c) => (
            <label key={c.role} className={role === c.role ? 'role-card selected' : 'role-card'}>
              <input
                type="radio"
                name="role"
                value={c.role}
                checked={role === c.role}
                onChange={() => {
                  setRole(c.role);
                  save('loginRole', c.role);
                }}
                className="visually-hidden"
              />
              <span className="role-icon">{c.icon}</span>
              <span className="role-text">
                <b>{ROLE_NAME[c.role]}</b>
                <small>{c.hint}</small>
              </span>
              <span className="role-mark" aria-hidden="true">
                {role === c.role && <CheckIcon size={16} />}
              </span>
            </label>
          ))}
        </fieldset>
        <PasswordField
          key={role}
          name="password"
          label={`${ROLE_NAME[role]} password`}
          autoComplete="current-password"
          autoFocus
          show={show}
          onShow={setShow}
        />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary auth-submit" disabled={busy}>
          {busy ? 'Logging in…' : `Log in as ${ROLE_NAME[role]}`}
        </button>
        {role === 'counter' && (
          <p className="muted auth-help">Forgot the staff password? The admin can set a new one in Settings, under Passwords.</p>
        )}
      </form>
    </AuthLayout>
  );
}

function Setup({ onDone }: { onDone: () => void }) {
  const { submit, error, busy } = useSubmit('/auth/setup', onDone);
  const [show, setShow] = useState(false);
  const [admin, setAdmin] = useState('');
  const [staff, setStaff] = useState('');
  return (
    <AuthLayout>
      <form className="auth-form" onSubmit={submit}>
        <header>
          <h1>Set up the dashboard</h1>
          <p className="muted">Create the two logins for the cafe. You do this only once.</p>
        </header>
        <ol className="setup-steps">
          <li>
            <div className="field">
              <label htmlFor="code">Setup code</label>
              <p className="field-hint">
                It is in the terminal where you ran <code>npm run dev</code>: the 8 letters and numbers after “setup code”. A new
                one appears each time the app restarts.
              </p>
              <input
                id="code"
                name="code"
                className="code-input"
                required
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
              />
            </div>
          </li>
          <li>
            <PasswordField
              name="ownerPassword"
              label="Admin password"
              hint="For the owner: menu prices, reports, customers and settings."
              value={admin}
              onChange={(e) => setAdmin(e.target.value)}
              minLength={8}
              autoComplete="new-password"
              show={show}
              onShow={setShow}
            />
            <Checks items={[[admin.length >= 8, 'At least 8 characters']]} />
          </li>
          <li>
            <PasswordField
              name="counterPassword"
              label="Staff password"
              hint="For the counter laptop: live orders and sold-out items."
              value={staff}
              onChange={(e) => setStaff(e.target.value)}
              minLength={8}
              autoComplete="new-password"
              show={show}
              onShow={setShow}
            />
            <Checks
              items={[
                [staff.length >= 8, 'At least 8 characters'],
                [!!staff && staff !== admin, 'Different from the admin password'],
              ]}
            />
          </li>
        </ol>
        <p className="muted">Write both passwords down somewhere safe. The admin can change them later in Settings.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary auth-submit" disabled={busy}>
          {busy ? 'Creating…' : 'Create logins'}
        </button>
      </form>
    </AuthLayout>
  );
}

type PasswordFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  name: string;
  label: string;
  hint?: string;
  show: boolean;
  onShow: (show: boolean) => void;
};

/** Password input with a show/hide button and a Caps Lock warning. */
function PasswordField({ label, hint, show, onShow, ...input }: PasswordFieldProps) {
  const [caps, setCaps] = useState(false);
  const checkCaps = (e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState('CapsLock'));
  return (
    <div className="field">
      <label htmlFor={input.name}>{label}</label>
      {hint && <p className="field-hint">{hint}</p>}
      <div className="password-input">
        <input id={input.name} type={show ? 'text' : 'password'} required onKeyDown={checkCaps} onKeyUp={checkCaps} {...input} />
        <button
          type="button"
          className="icon-button"
          aria-label={show ? 'Hide password' : 'Show password'}
          aria-pressed={show}
          onClick={() => onShow(!show)}
        >
          <EyeIcon off={!show} />
        </button>
      </div>
      {caps && <p className="field-warn">Caps Lock is on</p>}
    </div>
  );
}

const Checks = ({ items }: { items: [boolean, string][] }) => (
  <ul className="checks">
    {items.map(([ok, text]) => (
      <li key={text} className={ok ? 'ok' : undefined}>
        {ok ? <CheckIcon size={16} /> : <span className="check-dot" aria-hidden="true" />}
        {text}
        {ok && <span className="visually-hidden"> (done)</span>}
      </li>
    ))}
  </ul>
);

type ShellProps = { role: Role; testMode: boolean; onLogout: () => void; onSessionEnded: () => void };

function Shell({ role, testMode, onLogout, onSessionEnded }: ShellProps) {
  const { collapsed, setCollapsed, rootRef, navProps } = useSidebar();
  const [newCount, setNewCount] = useState(0);
  const path = usePath();
  // Staff sees only Live Orders and the Menu's sold-out switches; the server checks the role too.
  const items = NAV.filter((p) => role === 'owner' || !p.ownerOnly);
  const page = items.find((p) => p.path === path && p.render);
  // A question still open on Live Orders ("Cancel order?") would block the next screen unseen: leaving it means no.
  const board = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (page) board.current?.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => d.close());
  }, [page]);
  useEffect(() => {
    addEventListener('session-ended', onSessionEnded);
    return () => removeEventListener('session-ended', onSessionEnded);
  }, []);

  // Admin: log out after 15 minutes without touching the dashboard, in any of its tabs. The server enforces it too;
  // a ping while the admin is active keeps the server session alive.
  useEffect(() => {
    if (role !== 'owner') return;
    let timer = 0;
    let lastPing = Date.now();
    let noted = 0;
    const check = () => {
      const left = OWNER_IDLE_MS - (Date.now() - Math.max(noted, load('adminActiveAt', 0)));
      if (left <= 0) return onLogout();
      timer = window.setTimeout(check, left);
    };
    const activity = () => {
      const now = Date.now();
      if (now - noted < 1000) return;
      noted = now;
      save('adminActiveAt', now);
      if (now - lastPing > 60_000) {
        lastPing = now;
        api<Me>('/auth/me').then(
          (me) => me.role || onSessionEnded(),
          () => {},
        );
      }
    };
    const events = ['pointerdown', 'pointermove', 'keydown', 'scroll'];
    events.forEach((e) => addEventListener(e, activity, { passive: true }));
    activity();
    check();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => removeEventListener(e, activity));
    };
  }, [role]);

  return (
    <div ref={rootRef} className={collapsed ? 'admin collapsed' : 'admin'}>
      <nav className="sidebar" aria-label="Dashboard sections" {...navProps}>
        <div className="side-brand">
          <img src="/icon.svg" alt="" width="32" height="32" />
          <span className="side-label">
            <b>Choorma à Chai</b>
            <small>Dashboard</small>
          </span>
          <button
            className="side-toggle"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Show menu labels' : 'Hide menu labels'}
            onClick={() => setCollapsed(!collapsed)}
          >
            <MenuIcon />
          </button>
        </div>
        {GROUPS.filter((g) => items.some((p) => p.group === g)).map((g) => (
          <div key={g} className="side-group">
            <p className="side-group-title side-label">{g}</p>
            {items
              .filter((p) => p.group === g)
              .map((p) => (
                <Link
                  key={p.path}
                  to={p.path}
                  title={p.label}
                  className={(page ? p === page : p.path === '/admin') ? 'side-item active' : 'side-item'}
                  aria-current={(page ? p === page : p.path === '/admin') ? 'page' : undefined}
                >
                  {p.icon}
                  <span className="side-label">{p.label}</span>
                  {p.path === '/admin' && newCount > 0 && (
                    <span className="badge" aria-label={`${newCount} new`}>
                      {newCount}
                    </span>
                  )}
                </Link>
              ))}
          </div>
        ))}
        <div className="side-user">
          <span className="avatar" aria-hidden="true">
            {ROLE_NAME[role][0]}
          </span>
          <span className="side-label">
            <b>{ROLE_NAME[role]}</b>
            <small>{role === 'owner' ? 'Logs out when idle' : 'Counter laptop'}</small>
          </span>
          <button className="side-toggle" aria-label="Log out" title="Log out" onClick={onLogout}>
            <LogoutIcon />
          </button>
        </div>
      </nav>
      <div className="side-scrim" aria-hidden="true" onClick={() => setCollapsed(true)} />
      <div className="admin-main">
        {testMode && <p className="test-bar">Test mode — no real payments.</p>}
        {/* Live Orders stays mounted on other screens so new-order sounds keep working. */}
        <div hidden={!!page} ref={board}>
          <LiveOrders onNewCount={setNewCount} onLoggedOut={onSessionEnded} />
        </div>
        {page?.render?.(role)}
      </div>
    </div>
  );
}

const GROUPS = ['Service', 'Manage', 'Business'];
// Sidebar order. Live Orders has no render: it is always mounted (see Shell).
const NAV: {
  path: string;
  label: string;
  icon: ReactNode;
  group: string;
  ownerOnly?: true;
  render?: (role: Role) => ReactNode;
}[] = [
  { path: '/admin', label: 'Live Orders', icon: <ReceiptIcon />, group: 'Service' },
  {
    path: '/admin/history',
    label: 'Order History',
    icon: <HistoryIcon />,
    group: 'Service',
    ownerOnly: true,
    render: () => <OrderHistory />,
  },
  {
    path: '/admin/menu',
    label: 'Menu',
    icon: <BookIcon />,
    group: 'Manage',
    render: (role) => <MenuManager owner={role === 'owner'} />,
  },
  {
    path: '/admin/offers',
    label: 'Offers & Coupons',
    icon: <TagIcon />,
    group: 'Manage',
    ownerOnly: true,
    render: () => <Offers />,
  },
  {
    path: '/admin/customers',
    label: 'Customers',
    icon: <UsersIcon />,
    group: 'Manage',
    ownerOnly: true,
    render: () => <Customers />,
  },
  {
    path: '/admin/notifications',
    label: 'Notifications',
    icon: <BellIcon />,
    group: 'Manage',
    ownerOnly: true,
    render: () => <Notifications />,
  },
  {
    path: '/admin/reports',
    label: 'Reports',
    icon: <ChartIcon />,
    group: 'Business',
    ownerOnly: true,
    render: () => <Reports />,
  },
  {
    path: '/admin/settings',
    label: 'Settings',
    icon: <GearIcon />,
    group: 'Business',
    ownerOnly: true,
    render: () => <Settings />,
  },
];
