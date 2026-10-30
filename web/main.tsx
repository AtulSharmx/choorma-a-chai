import { createRoot } from 'react-dom/client';
import '@fontsource/hind/400.css';
import '@fontsource/hind/600.css';
import '@fontsource/barlow-condensed/600.css';
import './styles.css';
import { Admin } from './admin/Admin.tsx';
import { Customer } from './customer/Customer.tsx';

// /screen (counter token display) is a separate plain page served by the server.
createRoot(document.getElementById('root')!).render(location.pathname.startsWith('/admin') ? <Admin /> : <Customer />);
