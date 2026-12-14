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

All three are served by one Node process, so the café runs one thing, not three.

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

## Live demo proof — 14 December 2026

The table-demo flow was checked with the live Render app. These videos and screenshots
show the full customer-to-counter journey.

### Dashboard walkthrough

The dashboard recording shows the Admin login and the live order being handled on the
counter laptop.

<video src="https://raw.githubusercontent.com/AtulSharmx/choorma-a-chai/table-demo/docs/demo/dashboard.mp4" controls width="100%"></video>

[Open the dashboard walkthrough video](docs/demo/dashboard.mp4)

### Table 1 order from a phone

The phone recording shows a customer scanning the Table 1 QR code, opening the menu,
choosing items and placing the order.

<video src="https://raw.githubusercontent.com/AtulSharmx/choorma-a-chai/table-demo/docs/demo/table-order.mp4" controls width="100%"></video>

[Open the Table 1 order walkthrough video](docs/demo/table-order.mp4)

### Screenshots from the live test

| Chrome ready notification | Kulhad Club reward | Completed order |
|---|---|---|
| ![Chrome notification showing #1 is ready for Table 1](docs/demo/ready-notification.jpeg) | ![Plus one Kulhad earned popup](docs/demo/kulhad-earned.jpeg) | ![Served order page showing the complete order](docs/demo/served-order.jpeg) |

The screenshots show:

- Chrome notification: `#1 is ready — it's coming to Table 1`.
- Kulhad Club popup: `+1 Kulhad earned` and `1 of 7 collected`.
- Completed order: `Served. Enjoy!`, the full item list, note and ₹180 total.

### What was tested

1. A phone scanned the Table 1 QR code and opened `/menu?table=1`.
2. The customer ordered Desi Ghee Choorma, Dry Fruit Choorma and Caramel Coffee,
   added the note "Less sugar in Coffee", and chose to pay at the counter.
3. The order appeared in the Admin dashboard as **TABLE 1** with token **#1**.
4. The staff accepted it, moved it through Preparing and Ready, and the customer's
   Chrome notification showed `#1 is ready — it's coming to Table 1`.
5. The customer received the **+1 Kulhad earned** popup, showing **1 of 7** kulhads.
6. The staff marked the order **Served**. The customer's order page changed to
   **Served. Enjoy!** and showed the complete item list, note and ₹180 total.

This check covered the QR-to-table link, customer checkout, dashboard login and live
orders, the ready notification, the Kulhad Club reward popup, and the final Served
state.

## Table QR codes

The demo has two tables, and each has its own QR code. The table number is inside the code, so the customer
just scans and orders: nobody picks a table by hand. An order placed from Table 2's code
shows up on the dashboard and on the kitchen slip as TABLE 2. Opened without a table's
code, for example from the website, the menu can be browsed but not ordered from.

| Table | QR code (print it and stick it on that table) | Opens |
|---|---|---|
| Table 1 | [`qr/table-1.png`](qr/table-1.png) | https://choorma-a-chai.onrender.com/menu?table=1 |
| Table 2 | [`qr/table-2.png`](qr/table-2.png) | https://choorma-a-chai.onrender.com/menu?table=2 |

<p>
  <img src="qr/table-1.png" alt="Table 1 QR code" width="180">
  <img src="qr/table-2.png" alt="Table 2 QR code" width="180">
</p>

The site's address is printed inside each code. If the address changes (a custom domain,
for example), make new ones with `node scripts/table-qr.mjs https://new-address 2` and
reprint them. The dashboard's Settings → QR codes page prints the same cards for whatever
address the dashboard is open on.

## Running it locally

Needs Node 22.18 or newer.

```bash
npm install
npm run dev        # serves all three surfaces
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
