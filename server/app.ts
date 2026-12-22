import express, { type ErrorRequestHandler } from 'express';
import { adminRouter } from './admin.ts';
import { authRouter } from './auth.ts';
import { meRouter } from './customers.ts';
import { menuItems, type DB } from './db.ts';
import { menuAdminRouter } from './menuAdmin.ts';
import { notificationsRouter, pushRouter } from './notify.ts';
import { offersRouter } from './offers.ts';
import { confirmOnlinePayment, ordersRouter } from './orders.ts';
import { ownerRouter } from './owner.ts';
import { onlinePaymentOn, validWebhook } from './payments.ts';
import { rewardChai } from './pricing.ts';
import { securityHeaders, trustProxy } from './security.ts';
import { getSettings, settingsRouter } from './settings.ts';
import { siteRouter } from './site.ts';
import { businessDay, nextOpening, orderingClosedReason } from './time.ts';

/** uploadsDir: menu photos the owner uploads (next to the database file). */
export function createApp(db: DB, setupCode: string | null, uploadsDir: string) {
  const prod = process.env.NODE_ENV === 'production';
  const app = express();
  app.disable('x-powered-by');
  if (prod) app.set('trust proxy', trustProxy()); // the customer's own address, for the rate limits
  app.use(securityHeaders(prod));

  // Razorpay webhook (optional; needs the public address). Before the JSON parser: the signature is over the raw body.
  app.post('/api/payments/webhook', express.raw({ type: '*/*', limit: '200kb' }), (req, res) => {
    if (!Buffer.isBuffer(req.body) || !validWebhook(req.body, req.get('x-razorpay-signature')))
      return void res.status(400).json({ error: 'Bad signature.' });
    const event = JSON.parse(req.body.toString());
    const payment = event.payload?.payment?.entity;
    if ((event.event === 'payment.captured' || event.event === 'order.paid') && payment?.order_id)
      confirmOnlinePayment(db, payment.order_id, payment.id);
    res.json({ ok: true });
  });

  app.use(express.json({ limit: '20kb' }));
  // File names are random and never reused, so phones may cache them for a year.
  app.use('/uploads', express.static(uploadsDir, { maxAge: '365d', immutable: true, fallthrough: false }));

  app.use('/api/auth', authRouter(db, setupCode));
  app.use('/api/orders', ordersRouter(db));
  app.get('/api/menu', (_req, res) => {
    res.json(menuItems(db));
  });
  app.get('/api/status', (_req, res) => {
    const s = getSettings(db);
    const now = Date.now();
    const closedReason = orderingClosedReason(now, s);
    // Why ordering is closed, in the same order orderingClosedReason checks: switch, weekly off day, hours.
    const chai = rewardChai(new Map(menuItems(db).map((i) => [i.id, i])), s);
    const closed = !closedReason
      ? null
      : !s.acceptingOrders
        ? 'paused'
        : new Date(businessDay(now)).getUTCDay() === s.weeklyOffDay
          ? 'off_day'
          : 'hours';
    res.json({
      closedReason,
      closed,
      opens: nextOpening(now, s),
      openTime: s.openTime,
      closeTime: s.closeTime,
      lastOrderTime: s.lastOrderTime,
      offerBanner: s.offerBanner,
      onlinePayment: onlinePaymentOn(),
      tableCount: s.tableCount,
      cafe: { name: s.cafeName, phone: s.cafePhone, address: s.cafeAddress },
      // Kulhad Club: what the card promises ("FREE Large Elaichi Chai, worth ₹40"). null = every chai sold out.
      rewardChai: chai && { name: chai.name, price: chai.price_l },
    });
  });
  app.use('/api/me', meRouter(db));
  app.use('/api/push', pushRouter(db));
  app.use('/api/admin/offers', offersRouter(db));
  app.use('/api/admin/notifications', notificationsRouter(db));
  app.use('/api/admin/settings', settingsRouter(db));
  app.use('/api/admin/menu', menuAdminRouter(db, uploadsDir));
  app.use('/api/admin', ownerRouter(db));
  app.use('/api/admin', adminRouter(db));

  app.use(siteRouter(db)); // the public website: /, /contact, /terms, /privacy, /refund

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = Number(err.status) || 500; // body parser sets 400 / 413
    if (status >= 500) console.error(err);
    const error =
      status >= 500 ? 'Something went wrong. Please try again.' : status === 413 ? 'That file is too big. The limit is 12 MB.' : 'Bad request.';
    res.status(status).json({ error });
  };
  app.use(onError);
  return app;
}
