import { BlockList, isIP, isIPv6 } from 'node:net';
import type { Request, RequestHandler } from 'express';

export const readCookie = (req: Request, name: string) =>
  req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`))?.[1];

export const securityHeaders =
  (prod: boolean): RequestHandler =>
  (_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups', // Razorpay opens the bank / UPI page in its own window
    });
    // Not in dev: Vite's hot reload needs inline scripts. Razorpay Checkout is the only outside script (online payment).
    if (prod)
      res.set({
        'Content-Security-Policy':
          "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; " +
          "script-src 'self' https://checkout.razorpay.com https://cdn.razorpay.com; frame-src https://api.razorpay.com https://checkout.razorpay.com; " +
          "connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com",
        'Strict-Transport-Security': 'max-age=15552000',
      });
    next();
  };

// Cloudflare's own addresses (cloudflare.com/ips). Render puts Cloudflare in front of every site.
const CLOUDFLARE = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];
// The host's own proxies: this machine and private networks (Render, Railway).
const PRIVATE = ['127.0.0.0/8', '::1/128', '169.254.0.0/16', 'fe80::/10', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7', '100.64.0.0/10'];

const inList = (ranges: string[]) => {
  const list = new BlockList();
  for (const r of ranges) {
    const [net, bits] = r.split('/');
    list.addSubnet(net, Number(bits), isIPv6(net) ? 'ipv6' : 'ipv4');
  }
  return (address = '') => isIP(address) > 0 && list.check(address, isIPv6(address) ? 'ipv6' : 'ipv4');
};

/**
 * Express's 'trust proxy': walks X-Forwarded-For from our side (hop 0) and stops at the customer's own address.
 * Behind the private proxies we trust one Cloudflare address, and only on Render. Whatever is in front of that is the
 * customer, even if it is Cloudflare's too (a Worker): otherwise they could make up an address for every try.
 */
export function trustProxy() {
  const isPrivate = inList(PRIVATE);
  const isEdge = process.env.RENDER ? inList(CLOUDFLARE) : () => false;
  let edgePassed = false;
  // No address: the customer hung up before we got to it.
  return (address: string | undefined, hop: number) => {
    if (hop === 0) edgePassed = false; // a new request
    if (edgePassed) return false;
    if (isPrivate(address)) return true;
    return (edgePassed = isEdge(address));
  };
}

// ponytail: in-memory per-IP counters, fine for the single Render instance; move to SQLite if we ever run two.
/** failedOnly: only refused tries count, so a cafe full of people on one Wi-Fi can all log in. */
export function rateLimit(max: number, windowMs: number, { failedOnly = false } = {}): RequestHandler {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, h] of hits) if (h.reset < now) hits.delete(k);
    const key = req.ip ?? '';
    let h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, (h = { n: 0, reset: now + windowMs }));
    const mine = h;
    if (++h.n > max) {
      res.set('Retry-After', String(Math.ceil((h.reset - now) / 1000)));
      return void res.status(429).json({ error: 'Too many tries. Please wait a few minutes and try again.' });
    }
    if (failedOnly) res.on('finish', () => res.statusCode < 400 && mine.n--);
    next();
  };
}
