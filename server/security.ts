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
      'Cross-Origin-Opener-Policy': 'same-origin',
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

// ponytail: in-memory per-IP counters, fine for the single Render instance; move to SQLite if we ever run two.
export function rateLimit(max: number, windowMs: number): RequestHandler {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 10_000) for (const [k, h] of hits) if (h.reset < now) hits.delete(k);
    const key = req.ip ?? '';
    let h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, (h = { n: 0, reset: now + windowMs }));
    if (++h.n > max) {
      res.set('Retry-After', String(Math.ceil((h.reset - now) / 1000)));
      return void res.status(429).json({ error: 'Too many tries. Please wait a few minutes and try again.' });
    }
    next();
  };
}
