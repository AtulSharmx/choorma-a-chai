# Choorma à Chai: the final go-live document

> **Branch `table-demo`: this whole document is Choorma-only.** It is the go-live plan for the Choorma app on `main` (pickup + home delivery). The table demo has no delivery, cash on delivery, GPS check, rider slip, Delivery switch, "Online payment" switch or token screen (`/screen`). So these parts don't apply to it: step 11's TV (section 2); the file and line references in section 4, which point at `main`'s code; the delivery, location-pin and last-delivery-order rows (section 5); "Online payment: ON" and cash on delivery (section 7); the token screen and the one QR for everything (section 8; the demo prints one QR card per table); the TV, Collected and delivery checks (section 9); the TV screen (section 10); `/screen` (section 11).

Written 30 October 2026, after a line-by-line read of every code file, test and document in this project and a walkthrough of the customer app, the dashboard and the token screen.

**Where things stand:** the whole app is built and all 77 tests pass. It runs only on the laptop, with test data and Razorpay **test** keys. Nothing is online yet: no domain and no hosting have been bought.

This document has everything for going live in one place:

1. [Right now: the Choorma photos](#1-right-now-the-choorma-photos)
2. [The go-live path, step by step](#2-the-go-live-path-step-by-step)
3. [Hosting and domain: cost](#3-hosting-and-domain-cost)
4. [The lock: what I change when you say "done"](#4-the-lock-what-i-change-when-you-say-done)
5. [Dummy and placeholder data you replace](#5-dummy-and-placeholder-data-you-replace)
6. [Settings for the live server (environment variables)](#6-settings-for-the-live-server-environment-variables)
7. [Razorpay: from test to real money](#7-razorpay-from-test-to-real-money)
8. [Counter laptop, TV, QR code and NFC tags](#8-counter-laptop-tv-qr-code-and-nfc-tags)
9. [Launch-day checklist](#9-launch-day-checklist)
10. [After launch](#10-after-launch)
11. [The website: one domain for everything](#11-the-website-one-domain-for-everything)

---

## 1. Right now: the Choorma photos

The Desi Ghee Choorma and Dry Fruit Choorma photos are already in the code. On a fresh copy of the app they show. They are missing on your laptop for one reason: your app was started at 13:57, and the change that adds the two photos was saved at 14:05. A running app does not pick up changes like this until it starts again.

Fix (one time):

1. Open the VS Code terminal where the app is running and press **Ctrl + C**.
2. Start it again:

   ```bash
   npm run dev
   ```

3. Refresh the menu on your phone. Both Choorma items now have photos.

---

## 2. The go-live path, step by step

We go through these in order. At each step I tell you exactly what to click. You tell me when it is done, and we move to the next one.

| Step | What | Who | Time |
|---|---|---|---|
| 1 | ✅ Hosting chosen on 30 Oct 2026: **Railway** (section 3). | You | done |
| 2 | Buy **`choormaachai.com`** at Cloudflare (section 3). | You | 15 min |
| 3 | Collect the real data: prices, the two unclear item names, the exact cafe location pin, the cafe email, and photos if ready (section 5). | Owner | as long as needed |
| 3b | ✅ Website and new addresses built and checked on the laptop, 30 Oct 2026 (section 11). Still to come: the owner's photos and text, and approval of the policy pages. | Me, then the owner | done |
| 4 | You say **"done"**. I apply the lock and the cleanup (section 4), run all tests, and show you the result on the laptop. | Me | 1 session |
| 5 | Put the code on GitHub as a **private** repository. The project is not in git yet; I give you the exact commands. | You + me | 15 min |
| 6 | Create the Railway service with its volume and the settings from section 6 (section 3, "Setting up Railway"). | You + me | 30 min |
| 7 | First-time setup on the live site: the setup code is in Railway's **Deploy Logs**. Set the real Admin and Staff passwords. | You | 5 min |
| 8 | Connect the domain (DNS). HTTPS switches on by itself. | You + me | 15 min, then up to a few hours to spread |
| 9 | Enter the real data in the **live** admin: Settings, Menu, photos, food types, offer, coupons (section 5). | Owner | 1–2 hours |
| 10 | Razorpay: test keys on the live site, one test payment, then live keys after KYC (section 7). | You + me | KYC takes Razorpay a few days |
| 11 | Counter laptop: printer, Chrome shortcut to `https://YOUR-DOMAIN/admin`. TV: `https://YOUR-DOMAIN/screen` (section 8). | You | 30 min |
| 12 | Print the QR card for every table; write the address on the NFC tags (section 8). | You | 30 min |
| 13 | Launch-day checklist (section 9). | You + me | 30 min |
| 14 | Open to customers. | 🎉 | |

Deploys (steps 6 and later) happen only **between 02:00 and 08:00**, when the cafe is closed. A deploy restarts the app for a minute or two.

---

## 3. Hosting and domain: cost

Prices were checked on 30 October 2026. Rupee figures use **about ₹96 to the dollar**. That is the latest rate I could find (₹95–96.5, July 2026), so check it on the day. Railway and Cloudflare both bill in US dollars, so you need a debit or credit card with international payments switched on, and your bank adds a small conversion fee.

### Chosen: Railway, Hobby plan (decided 30 October 2026)

| | |
|---|---|
| Price | **$5 a month, about ₹480.** With the bank's fee, and GST if Railway adds it, plan for **₹500–590**. This includes $5 of use, and this app needs about $2–3 of it: little memory, a 1 GB volume at $0.15 a month. |
| Fits ₹500–600? | Yes. |
| Automatic backups | **No.** Railway's backups need the $20 Pro plan. So before launch I add a **"Download backup"** button in Admin → Settings (section 4G), and the owner presses it **once a week**. |
| Region | Southeast Asia (Singapore), the closest to India. |

For the record, the other options were:
- **Render:** about ₹700–830 a month, with daily automatic backups. It was the brief's original plan and is still the easy upgrade if backups by hand become a bother.
- **Free plans:** not suitable. The app sleeps, and the database is lost on every restart.
- **A cheap VPS:** not suitable. Someone has to run and secure a Linux server.

### The domain: `choormaachai.com`

**Where:** Cloudflare (dash.cloudflare.com), **$10.46 a year**. GoDaddy asked ₹1,100–1,900 for the first year, and its `.com` renewals are reported at about ₹1,600–1,850 a year plus GST.

| | About |
|---|---|
| $10.46 at ₹96 | ₹1,005 |
| With 18% GST (likely: Cloudflare has been registered for GST in India since October 2023) | ₹1,185 |
| With your bank's conversion fee as well | up to ₹1,230 |
| **Plan for** | **₹1,250** |

The checkout shows the final total before you pay, so go by that.

- **Why Cloudflare is also the easy choice:** Railway can serve the plain name (`choormaachai.com`, without `www.`) only if the DNS supports "CNAME flattening". Cloudflare does, and a domain bought there is already on its DNS, so there is nothing to move.
- **If your card is declined:** Cloudflare's forum has reports of Indian cards failing there, though many of those threads are old. Try the card, then PayPal. If both fail, buy the name at Namecheap or GoDaddy and point it to a free Cloudflare account: the rest of the plan stays the same.
- **Renewal:** keep auto-renew on, **and** set a phone reminder one month before it expires, because India's rules on automatic card payments can make auto-renew fail. If the domain expires, every printed QR code stops working.
- **No refunds:** read the spelling twice before paying: c-h-o-o-r-m-a-a-c-h-a-i.
- **Whose name:** the owner's name in the domain's contact details, with an email the cafe can always open, decides who controls the domain. Settle this before paying.

### Setting up Railway (step 6, I guide you on the day)

1. Make an account on **railway.com** with GitHub and choose the **Hobby** plan. It needs the card.
2. **New Project → Deploy from GitHub repo** → pick the private repository.
3. In the service:
   - **Settings → Regions:** Southeast Asia (Singapore).
   - **Settings → Source:** **disable automatic deploys**, so a deploy never happens while the cafe is open. We deploy by hand between 02:00 and 08:00 (Ctrl + K → "Deploy Latest Commit").
   - **Settings → Deploy:**
     - Start command: `npm start`
     - Healthcheck path: `/api/status`
     - Replicas: **1** (never more: the app keeps live orders in one place)
4. **Add a volume:** right-click the service → **Attach volume** → mount path `/var/data`.
5. **Variables:** add the ones in section 6.
6. **Settings → Networking:** first **Generate Domain**, which gives a `….up.railway.app` address for testing. Later, at step 8, add **Custom Domain** with your domain. Railway shows a CNAME record and a TXT record; add both in Cloudflare.
7. **Deploy Logs:** the first time, the line `FIRST-TIME SETUP: … setup code XXXXXXXX` appears here (step 7).
8. **Workspace → Usage:** set an email alert at $6, so a surprise bill can't happen.

After the first deploy I check one technical thing myself: that the app sees each phone's own internet address. The order and login limits depend on it.

**Total, first year (about):** Railway ₹5,760–7,080 + domain ₹1,185–1,250 ≈ **₹7,000–8,300**. Cloudflare DNS is free. Razorpay charges a fee per online payment, but only if online payment is switched on.

---

## 4. The lock: what I change when you say "done"

Nothing in this section has been changed yet. When you say "done", I do all of it in one go, run the tests, and show you.

### 4A. QR code locked to the domain

Today the QR page has an editable "Cafe address" box and a Wi-Fi testing note. After the lock, the QR code can only point at the real domain, and nobody can change it from any screen.

| Where | Today | After the lock |
|---|---|---|
| New setting `PUBLIC_URL` (section 6) | — | The real address, `https://choormaachai.com`, set only in the hosting settings. The server gives it to the QR page, and the QR code opens `https://choormaachai.com/menu` (section 11). |
| One address only (`server/app.ts`) | The app answers on any address that reaches it | On the live server, any other address (like the `….up.railway.app` one) is sent to `PUBLIC_URL`. The target is fixed, so it can't send anyone elsewhere. Railway's health check stays exempt. |
| `web/admin/Settings.tsx:240-293` (QR page) | Address taken from the browser; on the laptop it asks for the Wi-Fi address | The address comes only from the server's `PUBLIC_URL`. If it is not set, the page says "Address not set" instead of printing a wrong QR code. |
| `web/admin/Settings.tsx:263-266` | Editable **"Cafe address"** box | **Removed.** The address is shown as plain text. |
| `web/admin/Settings.tsx:270-274` | "This is the laptop's Wi-Fi address… Print the final QR code after going live" | **Removed.** |
| `server/settings.ts:105-109` | `GET /api/admin/settings/lan` (laptop Wi-Fi address, for testing) | **Removed.** |
| `server/index.ts:63-65` | Start-up message prints `localhost` and "Phone (same Wi-Fi)" addresses | On the live server it prints the real address and no Wi-Fi lines. `server/lan.ts` stays for laptop testing only. |

### 4B. Test-phase leftovers removed

| Where | What it is | Change |
|---|---|---|
| `server/admin.ts:129-141` | Old "Paid — Cash / Paid — UPI" endpoint. No screen uses it since slips show paid / not paid by themselves. | Remove. Also update the tests that use it: `server/admin.test.ts:69`, `server/manage.test.ts:198`, `server/payments.test.ts:92-95`. |
| `web/admin/LiveOrders.tsx:327`, `web/admin/OrderHistory.tsx:36`, `web/admin/Reports.tsx:21-22` | "Paid by cash / UPI (marked by hand)" labels. Only old test orders have them. | Remove together with the endpoint above. |
| `web/customer/Cart.tsx:182`, `web/customer/cart.ts:35` | Saves `lastOrder` on the phone, but nothing reads it any more | Remove. |
| `web/customer/Cart.tsx:144-145`, `web/customer/flow.ts:49-50` and `:72` | Two checkout fields (`payingOnline`, `paymentReady`) that are always "no", so the "Getting UPI ready…" line never shows | Remove. Also update `web/customer/flow.test.ts:45-46` and `:68-69`. |
| Out-of-date code comments: `server/db.ts:40`, `server/settings.ts:27`, `web/customer/location.ts:59`, `web/customer/Menu.tsx:28` and `:197`, `web/customer/Cart.tsx:23`, `web/styles.css:327`, `web/admin/admin.css:1479`, and the stray blank line in `web/customer/Order.tsx:33` | They describe older versions of the screens | Correct them. |
| `.claude/launch.json` | My laptop preview settings (test database paths) | Keep out of GitHub: add `.claude/` to `.gitignore`. |
| `scripts/demo.mjs`, `npm run demo` | Temporary https link for showing the owner (Cloudflare quick tunnel, its own `data/demo.db`) | Remove. The live site doesn't need it. |

### 4C. Wording fixes (customers and staff see these)

| Where | Today | After the lock |
|---|---|---|
| `server/orders.ts:201` | "…only with the mobile number on your **stamp card**." | "…on your **Kulhad Club card**." (and update `server/loyalty.test.ts:84-85`) |
| `server/customers.ts:161` | "Your **stamp card** shows up here…" | "Your **Kulhad Club card** shows up here…" |
| `web/admin/Admin.tsx:110` and `:222` | Staff: "Live orders, **payments** and sold-out items" | "Live orders and sold-out items" (staff no longer record payments) |
| `web/admin/Admin.tsx:198`, `server/auth.ts:74` | Setup code is "in the terminal where you ran `npm run dev`" | "In the hosting dashboard, under **Logs**" |
| `web/admin/Settings.tsx:197` | Razorpay keys go "in the .env file" | "In the hosting **Environment** settings" |
| `web/customer/Cart.tsx:515` | Heading **"Choose payment method"** even when there is nothing to choose (online payment OFF) | "Payment" when there is one way to pay; "Choose payment method" only when there are two. |
| `server/index.ts:27`, `server/notify.ts:21`, `.env.example:16` | Dummy email `mailto:owner@example.com` for notifications | No dummy fallback: the real cafe email comes from `VAPID_SUBJECT` (section 6). |

### 4D. Forgotten admin password: a safe way back

Today, if the **admin** password is forgotten, there is no way back in. (A forgotten staff password can already be reset by the admin in Settings.) I add a one-time reset:

1. Add a hosting setting `ALLOW_SETUP=1` and restart.
2. A new setup code appears in the **Logs**. Open `/admin` and set new passwords.
3. Remove `ALLOW_SETUP` again.

I also write these steps into DEPLOY.md.

### 4E. Documents brought up to date

- `DEPLOY.md`:
  - Owner / Counter → Admin / Staff (`:82`, `:139`).
  - The QR step now uses `PUBLIC_URL` (`:93`).
  - The button is "Use my current location", not "Check my location" (`:137`).
  - Make **new** notification keys for the live site instead of copying the laptop's (`:64-65`).
  - Add `PUBLIC_URL`, the password reset, and the weekly backup.
  - Rewrite it for **Railway** (section 3). Render stays only as the upgrade path.
- `PRINTER_SETUP.md`: remove the localhost testing line (`:46`); "log in as Counter" → Staff (`:52`).
- `UI_GUIDE.md`:
  - The Choorma items now have photos (`:43`).
  - Staff no longer record payments (`:195`).

### 4F. One decision for you before the lock

`server/orders.ts:150`: a phone can place **20 orders in 10 minutes**, counted per internet connection. That is fine if customers use their own mobile data. If the cafe gives customers its **own Wi-Fi**, they all share one connection, so a busy rush could hit the limit. In that case I raise it to 60. Tell me which applies.

### 4G. Because we chose Railway

| What | Change |
|---|---|
| **"Download backup" button** (Admin → Settings, Admin only) | Downloads one file with everything in the database: orders, customers, Kulhad Club cards, coupons, settings, the menu. The owner presses it **once a week** and keeps the file on the laptop or in Google Drive. If anything ever goes wrong, I put the file back. The cafe's own photos are files of their own and are not in the backup, so keep the originals on the phone. |
| Node version | Pin it to **24** (`package.json` engines and a Railway variable) so Railway doesn't pick a different Node version on its own. |
| Comments that mention Render: `server/app.ts:23`, `server/security.ts:27` | Say "the hosting proxy" / "the single instance" instead. |
| `CLAUDE.md` section 3 | Already updated: Railway is the hosting target, with the weekly backup. |

### Kept on purpose (these are not test clutter)

- **Test print** button and the "TEST PRINT" slip: you need them to check the printer.
- Yellow bar **"Test mode — no real payments."**: it disappears by itself once live Razorpay keys are set.
- The **"to confirm"** banner in Menu: it disappears once the two unclear items are checked and saved.
- **"Photos are for reference only."** under the menu: keep it while stock photos are used. It can go once every photo is the cafe's own.
- The **first-time setup** screen: it works only once, on an empty server.
- Razorpay test-key note in Settings: it changes by itself to "Live keys are set: real money".

---

## 5. Dummy and placeholder data you replace

The live site starts with an **empty database**: just the menu from the printed card and the default settings. Nothing from the laptop moves over:
- test orders and test customers;
- Kulhad Club cards;
- the test Admin and Staff passwords;
- photos uploaded on the laptop.

Do all of the following in the **live** admin (step 9).

| What | Now | Where it is set | What to do |
|---|---|---|---|
| Menu prices | Typed from the printed menu | Admin → Menu | Owner checks every price once. |
| "Mint Mojito" (₹89) | Name partly unreadable on the menu, marked **To confirm** | Admin → Menu → Edit | Correct the name, untick "to confirm", Save. |
| "Pops Fries" (₹89) | Name unclear, marked **To confirm** | Admin → Menu → Edit | Same as above. |
| Item photos (55) | Free stock photos: 53 from Unsplash, 2 from Pexels (list in PHOTO_CREDITS.md) | Admin → Menu → Edit → Replace photo | Replace with the cafe's own photos when ready, Choorma first. A phone photo is fine; the app makes it small. |
| Food type (veg / egg / non-veg) | Empty for every item (we never guess) | Admin → Menu → Edit → Food type | Owner fills it in. |
| Item descriptions | Empty | Admin → Menu → Edit | Optional. |
| Cafe location pin | ✅ 28.395836, 77.041351, the exact Google Maps pin (30 Oct 2026). **The 500 m delivery check measures from this point.** | Already in the code, so the live site starts with it | Nothing to do. It can still be changed in Admin → Settings → Cafe info. |
| Cafe phone and address | +91 8221868590, Plot No. 22… (from the brief) | Admin → Settings → Cafe info | Confirm. |
| Hours | Opens 08:00, closes 02:00, last order 01:45, last delivery order 01:45, no off day | Admin → Settings → Hours | Confirm. |
| Delivery | Within 500 m, minimum ₹79, free from ₹149, ₹20 fee below that | Admin → Settings → Delivery | Confirm. |
| Birthday offer | ₹50 off orders of ₹149 or more | Admin → Settings → Birthday offer | Confirm. |
| Kulhad Club reward | Elaichi Chai Large (the default) | Admin → Settings → Kulhad Club reward | Choose the chai. |
| Offer banner | Empty | Admin → Offers & Coupons | Write one, or leave it empty. |
| Coupons | None | Admin → Offers & Coupons | Create real ones when wanted. |
| Email for notifications | `mailto:owner@example.com` (dummy) | Hosting setting `VAPID_SUBJECT` | The cafe's real email. |
| Website text and photos | None yet: the website uses the logo and the menu photos | Tell me; I add them | Cafe photos and a few lines about the cafe. The Instagram link is already in the footer. |
| Business name and email on `/contact` | Only the cafe name, phone and address | Tell me; I add them | The legal business name and an email. Razorpay's review compares them. |
| Policy pages (`/terms`, `/privacy`, `/refund`) | My draft, written from what the app really does. Not legal advice | Read them on the site | Owner reads and approves, or tells me what to change. |
| Razorpay keys | **Test** keys (`rzp_test_…`) in the laptop's `.env` | Hosting settings | Live keys only on the server, never in GitHub (section 7). |

---

## 6. Settings for the live server (environment variables)

These go in Railway → the service → **Variables**. Never in GitHub, never in the code.

| Name | Value | Notes |
|---|---|---|
| `NODE_ENV` | `production` | Required. Switches on HTTPS-only cookies and security headers, and serves the built app. |
| `RAILPACK_NODE_VERSION` | `24` | Keeps Railway on Node 24. |
| `DB_PATH` | `/var/data/app.db` | On the volume, so the database survives restarts and deploys. Uploaded photos go next to it. |
| `PUBLIC_URL` | `https://choormaachai.com` | Added by the lock. The QR code uses this and nothing else. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | New keys made once for the live site | I generate them with you at step 6. **Never change them afterwards**: every phone that allowed notifications would stop getting them. |
| `VAPID_SUBJECT` | `mailto:` + the cafe's email | |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Test keys first, live keys after KYC (section 7) | |
| `RAZORPAY_WEBHOOK_SECRET` | The secret you type when creating the webhook (section 7) | |

**Build:** Railway installs the packages, including the build tools, and runs `npm run build` by itself. The database and photo libraries come ready-made for Linux, so nothing has to be compiled.

**Start command:** `npm start`. **Healthcheck path:** `/api/status`. **Replicas:** exactly **1**; never more.

---

## 7. Razorpay: from test to real money

Online payment is **OFF** by default. Pay at the counter and cash on delivery always work.

1. **Test on the live site first.** Put the Razorpay **test** keys in the hosting settings. Create a webhook:
   - URL: `https://YOUR-DOMAIN/api/payments/webhook`
   - Events: **payment.captured** and **order.paid**
   - A secret of your choice, which goes in `RAZORPAY_WEBHOOK_SECRET`

   In Razorpay → Payment capture, set it to **Automatic**. Then Admin → Settings → **Online payment: ON**. Place one test UPI order. The yellow test bar shows during this.
2. **KYC (account activation).** Razorpay asks for business details (PAN, bank account) and the **website address**.
   - Razorpay's review usually checks that the website shows **Contact, Terms, Privacy and Refund/Cancellation** pages.
   - The app has none of these today, because the brief didn't include them.
   - They are planned as simple pages on the new website (section 11).
3. **Live keys.** After approval, switch Razorpay to Live mode and generate keys (`rzp_live_…`). Create a **live-mode** webhook the same way. Replace the three Razorpay values in the hosting settings and deploy between 02:00 and 08:00. **No code changes.** The yellow bar disappears.
4. **Refunds** for cancelled online orders are done in the Razorpay dashboard. The slip reminds staff of this when they cancel a paid order.

---

## 8. Counter laptop, TV, QR code and NFC tags

- **Printer and silent printing:** follow PRINTER_SETUP.md. The Chrome shortcut opens `https://YOUR-DOMAIN/admin`. Log in as **Staff** there; the session stays logged in all day.
- **Token screen:** on the TV, tablet or old phone, open `https://YOUR-DOMAIN/screen` and tap the screen once so the ding can play. No login is needed. It shows token numbers only.
- **QR code:** Admin → Settings → **Open the printable QR page** → **Print**, one card for every table and for posters. After the lock it always shows the real domain.
- **NFC tags:** write the same address, `https://choormaachai.com/menu`.
- **Old test QR codes:** throw away any QR code printed during testing (it points at the laptop's Wi-Fi address).

---

## 9. Launch-day checklist

Customer phone (use mobile data, not the cafe Wi-Fi):
- [ ] `https://choormaachai.com` opens the website; **Order now** opens the menu.
- [ ] `http://choormaachai.com`, `www.choormaachai.com` and the `….up.railway.app` address all land on `https://choormaachai.com`.
- [ ] `https://choormaachai.com/menu` opens the menu with the logo and **"Open · orders till 1:45 AM"**, with photos (both Choorma items too).
- [ ] Scan a printed QR code: it opens the same menu directly, not the website.
- [ ] Place a **pickup** order. The big token number shows, and a sound plays on the counter laptop.
- [ ] Laptop: **Accept & print** → the kitchen slip prints with no print window and no prices.
- [ ] **Mark ready** → the phone shows the full-screen "Your order is ready!" with sound and vibration; the TV shows the token.
- [ ] Android Chrome: allow "Notify me" → a notification arrives on Ready.
- [ ] **Collected** → the slip shows Paid; the order appears in Order History and Reports.
- [ ] Delivery from inside 500 m: **"Use my current location"** says you are inside the area. The rider slip prints with the address and "COLLECT ₹… (COD)".
- [ ] Delivery from outside 500 m: the app refuses it politely.
- [ ] With online payment ON: pay with UPI → the order reaches the counter already paid.

Dashboard:
- [ ] Admin logs out after 15 minutes without use; Staff stays logged in.
- [ ] Staff cannot see Reports, Customers, Settings or prices.
- [ ] Settings shows the real cafe info; the QR page shows the real domain and has no address box.
- [ ] No yellow test bar (once live keys are in).
- [ ] Menu shows no "to confirm" banner.
- [ ] Settings → **Download backup** gives a file.

Security:
- [ ] I run the URL-tampering check from section 11 again on the live site.

Then cancel or complete the test orders. They count in Reports for that day.

---

## 10. After launch

- **Updates:** I change the code on the laptop and the tests run. You push to GitHub. Then, between **02:00 and 08:00**, deploy in Railway: Ctrl + K → "Deploy Latest Commit".
- **Backups:** every week, Admin → Settings → **Download backup**. Keep the last few files (laptop or Google Drive). This is the only copy if Railway ever loses the volume.
- **Every month:** glance at Reports and the hosting bill.
- **Every year:** renew the domain (auto-renew on) and update the photos when the menu changes.
- **Push on iPhone:** works only after the customer adds the site to the Home Screen. That is how iPhones work; the on-page alarm and the TV screen cover everyone else.

---

## 11. The website: one domain for everything

Built on 30 October 2026 and checked on the laptop. **It is not online yet.** It replaced the brief's "No landing page" rule (CLAUDE.md section 6 is updated).

### The addresses

Everything lives on one domain, as different paths of one app.

| Address | What opens | For whom |
|---|---|---|
| `choormaachai.com` | **The website** (new): logo, tagline, photos, hours, address and map, phone, a big **Order now** button | Everyone, Google, Instagram |
| `choormaachai.com/menu` | The menu and ordering. **The QR code and NFC tags come straight here** | Customers |
| `/cart`, `/me`, `/order/<long random id>` | Checkout, My account, order tracking (as today) | Customers |
| `/admin` | Dashboard login | Admin and Staff. **Not linked from the website** |
| `/screen` | Token screen (numbers only) | TV at the counter |
| `/contact`, `/terms`, `/privacy`, `/refund` | Simple policy pages (new), linked in the website's footer | Everyone, Razorpay's review |

- **Why the QR skips the website:** someone at a table wants to order, not read about the cafe.
- **Why paths and not `admin.choormaachai.com`:** one app, one HTTPS certificate, one place to keep safe. A separate sub-address adds work and no real protection, because the server checks every login and role anyway (see the check below).

### What was built

| Where | What |
|---|---|
| `server/site.ts`, `public/site.css` | The website at `/` and the four policy pages. Plain pages made by the server, with no scripts, so they load quickly and Google can read them. Prices, hours, phone and rules come from Settings and the menu. |
| `web/customer/Customer.tsx` | The menu moved from `/` to `/menu`. Unknown addresses show "This page doesn't exist", with **See the menu** and **Go to the website**. |
| `Cart.tsx`, `Me.tsx`, `Order.tsx` | "Back to the menu" links go to `/menu`. |
| `web/customer/Menu.tsx` | Quiet links under the menu: About the cafe, Contact, Terms, Privacy, Refunds. It also reads links from the website: `/menu?item=12` opens that item's sheet, `/menu?category=Mojito` jumps to that section. |
| `server/index.ts` | The menu photos live in a folder also called `/menu/`, so I switched off the automatic redirect to `/menu/`. Photo addresses stay the same. |
| `public/manifest.webmanifest`, `public/sw.js`, `server/notify.ts` | The Home Screen icon and offer notifications open `/menu`. |
| `web/admin/Settings.tsx` | The QR code opens the address + `/menu`. The lock (section 4A) fixes that address to `PUBLIC_URL`. |
| `web/main.tsx` | Only `/admin` and `/admin/…` open the dashboard. |
| `public/robots.txt`, `public/og.jpg`, `public/fonts/` | Tells Google to skip the dashboard and order pages; the picture shown when the link is shared on WhatsApp; self-hosted Hind. |
| `server/site.test.ts` | 5 new tests, including: anything the owner types is shown as text and never run as code. |

### The URL-tampering check (30 October 2026)

I ran the app in live mode as a separate copy with its own empty database, then tried to get in by changing addresses. I ran it before building the website and again after. **176 checks: no real hole found.**

| What I tried | Result |
|---|---|
| Opening or changing dashboard data without logging in (21 addresses) | Refused |
| Disguised addresses: capital letters, extra slashes, `..`, encoded characters (13) | No data |
| Fake identity: forged login cookies, `role=owner`, fake headers (7) | Refused |
| Reaching private files: `.env`, the database, server code, `package.json`, using `../` tricks (35) | Nothing came out |
| Being sent to another website: `//evil.com` and similar (21) | Never redirected outside |
| Guessing someone's order: token numbers, short ids, one wrong letter, database tricks (13) | Not found |
| Finding other customers' phone numbers or names through public addresses (17) | Nothing |
| Staff trying Admin things: reports, settings, prices, passwords, running setup again (18) | Refused |
| Another website acting through a logged-in browser (6) | Blocked |
| Security headers on pages and API (15) | All present |
| The real secret values from `.env` inside the files every visitor downloads, plus private words and source maps (10) | None |

One check is flagged, and it is a false alarm: a help line in Settings mentions the **name** of the setting `RAZORPAY_KEY_SECRET`, not its value. The wording fix in section 4C removes it.

**Open on purpose:**
- the `/admin` login page itself (protected by the password, and only 10 tries in 15 minutes);
- `/screen` (token numbers only);
- an order link, which shows the name, items and status to whoever holds it. It has 24 random characters and never shows the phone number.

**What this check does not cover:** it is not a full security audit, and it ran on the laptop. So I run it again on the live site (section 9). On the first deploy I also check that the login and order limits see each phone's own internet address.

---

Sources for the prices in section 3:
- [Exchange rate, July 2026](https://pluang.com/en/tools/currency-converter/usd-inr)
- [Cloudflare and GST in India](https://developers.cloudflare.com/billing/sales-tax/)
- [Indian cards at Cloudflare, forum report](https://community.cloudflare.com/t/unable-to-make-payments-for-domains-using-indian-credit-cards-and-paypal/746785)
- [GoDaddy renewal prices](https://zoutons.com/news/godaddy-domain-pricing-2026-renewal-explained)
- [Render pricing](https://render.com/pricing)
- [Railway pricing plans](https://docs.railway.com/pricing/plans)
- [Railway volume backups](https://docs.railway.com/volumes/backups)
- [Railway custom domains (plain name needs CNAME flattening)](https://docs.railway.com/networking/domains/working-with-domains)
- [Railway: turning off automatic deploys](https://docs.railway.com/deployments/github-autodeploys)
- [Railpack Node version](https://railpack.com/languages/node)