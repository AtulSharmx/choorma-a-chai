// `npm run demo`: the app on a free temporary https link, for showing it to someone.
// https makes notifications work on any phone, on any network. It uses its own database (data/table-demo.db),
// so the laptop's test orders and Choorma's databases (whose migrations differ) stay out of it. Ctrl + C stops everything, and the link stops working.
// The link changes on every start, so never print a QR code from it to keep.
import { execSync, spawn } from 'node:child_process';

const PORT = '3400';
const stop = (message) => {
  console.error(`\n${message}\n`);
  process.exit(1);
};

console.log('\nGetting the app ready...');
try {
  execSync('npm run build', { stdio: 'ignore' });
} catch {
  stop('The build failed. Run "npm run build" to see why.');
}

const app = spawn(process.execPath, ['--env-file-if-exists=.env', 'server/index.ts'], {
  env: { ...process.env, NODE_ENV: 'production', PORT, DB_PATH: process.env.DB_PATH || 'data/table-demo.db' },
});
let setupCode = '';
const onApp = (d) => {
  const text = String(d);
  setupCode ||= text.match(/setup code ([A-Z0-9]+)/)?.[1] ?? '';
  if (text.includes('EADDRINUSE')) stop('The demo is already running in another window.');
};
app.stdout.on('data', onApp);
app.stderr.on('data', onApp);

const tunnel = spawn('cloudflared', ['tunnel', '--url', `http://localhost:${PORT}`]);
tunnel.on('error', () => stop('cloudflared is not installed. Install it with: winget install Cloudflare.cloudflared'));
let shown = false;
tunnel.stderr.on('data', (d) => {
  const url = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
  if (!url || shown) return;
  shown = true;
  announce(url);
});

// A new link takes up to a minute or two to work everywhere. Opening it too early makes phones remember "not found", so wait.
async function announce(url) {
  console.log('Link made. Waiting until it opens (up to 2 minutes)...');
  for (let i = 0; i < 60; i++) {
    const open = await fetch(`${url}/api/status`, { signal: AbortSignal.timeout(4000) }).then((r) => r.ok, () => false);
    if (open) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  await new Promise((r) => setTimeout(r, 20_000)); // a little longer, for other networks
  console.log(`
  ===========================================================
   Website      ${url}
   Menu         ${url}/menu
${[1, 2, 3, 4].map((n) => `   Table ${n}      ${url}/menu?table=${n}`).join('\n')}
   Dashboard    ${url}/admin
  ===========================================================
${setupCode ? `\n   First time only. Open the Dashboard and enter setup code: ${setupCode}\n` : ''}
   Keep this window open and the laptop awake and online.
   Ctrl + C stops the demo.
`);
}

const quit = () => {
  tunnel.kill();
  app.kill();
  process.exit(0);
};
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
tunnel.on('exit', (code) => {
  if (!shown) stop(`The link could not start (code ${code}). Check the internet and try again.`);
  console.error('\nThe link has stopped. Run "npm run demo" again; the address will be new.\n');
  app.kill();
  process.exit(1);
});
