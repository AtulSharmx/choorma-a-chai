import { createRoot } from 'react-dom/client';
import '@fontsource/hind/400.css';
import '@fontsource/hind/600.css';
import '@fontsource/barlow-condensed/600.css';
import './styles.css';
import { Admin } from './admin/Admin.tsx';
import { Customer } from './customer/Customer.tsx';

// Back to a page the browser kept: its live updates were closed when it was left (see liveEvents), so load it fresh.
addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});

// /screen (counter token display) is a separate plain page served by the server.
createRoot(document.getElementById('root')!).render(/^\/admin(\/|$)/.test(location.pathname) ? <Admin /> : <Customer />);
