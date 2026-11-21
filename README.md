# Choorma à Chai

The ordering and counter system for Choorma à Chai, a café in Sector 69, Gurugram. A
customer scans the QR code on the table, orders from their own phone, and the counter sees
it appear on the dashboard. It handles the payment, the token number, the loyalty card and
the receipt that comes out of the thermal printer.

This branch (`table-demo`) is the dine-in version used as a demo for other cafés: every
table has its own QR code and there is no pickup or delivery. The `main` branch is the
Choorma version with counter pickup and home delivery.

This is client work. It runs the café's actual orders, so the thing that mattered most
while building it was that nothing can get stuck in a state the staff cannot clear from
the counter during a rush.

## The three surfaces

All three are served by one Node process, so the café runs one thing, not four.

| Surface | Address | Runs on |
|---|---|---|
| Customer app | `/menu` | The customer's own phone, opened from the table QR |
| Dashboard | `/admin` | The counter laptop. Separate Admin and Staff logins |
| Website | `/` | The café's public page, for Google and Instagram |

## How an order moves

The customer picks items, pays by UPI through Razorpay or chooses to pay at the counter,
and gets an order number. The order lands on the dashboard with its table number and a
sound, the staff move it through preparing and ready to served, and the customer's phone
says when it is on its way to the table. A kitchen slip with the table number prints at the
counter when the order is accepted.

Loyalty is the Kulhad Club card: the customer's phone number is the identity, so there is
nothing to carry and nothing to install.

## Running it locally

Needs Node 22.18 or newer.

```bash
npm install
npm run dev        # serves all four surfaces
npm run demo       # seeds the menu and some orders to click through
```

Razorpay runs in test mode until real keys are set. `PRINTER_SETUP.md` covers the thermal
printer, which is the one part that needs hardware to try properly.

## Tests

```bash
npm test
```

That runs `tsc --noEmit` first, then 85 tests under `node --test`. They cover the customer
order flow end to end, auth, admin actions, table checks, loyalty, opening hours
and the order state machine.

The state machine is the one I care about most, because a wrong transition there means a
customer at a table told their order is on its way when nobody has made it. The opening-hours ones are there because of a bug I hit in testing: the weekly off
day has to follow the business day, not the calendar day, or a shop open past midnight
closes itself on the wrong night.

## Built with

TypeScript on Node with Express 5, SQLite through better-sqlite3, and a Vite-built
frontend with no framework. Razorpay for payments, bcryptjs for the staff logins, and
`qrcode` for the table codes.

SQLite because the whole thing runs on one counter laptop with one café's worth of orders.
A separate database server would be another thing to go wrong on a Tuesday night.

## The rest of the documentation

- `FINAL.md` is the go-live document: hosting, the domain, what changes when the café says
  go, and the launch-day checklist.
- `UI_GUIDE.md` describes every screen and how they flow, including the colours.
- `DEPLOY.md` and `FREE-HOSTING.md` cover putting it on a server.
- `PRINTER_SETUP.md` is the thermal printer.
- `PHOTO_CREDITS.md` lists where the images came from.
