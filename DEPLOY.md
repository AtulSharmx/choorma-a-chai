# Going live on Render

> Looking for a **₹0/month** host? See **[FREE-HOSTING.md](FREE-HOSTING.md)**. Render's free plan
> cannot keep a SQLite database (it has no persistent disk and sleeps), so this guide is for the paid
> Render plan.

The app runs as **one** Render web service with a **persistent disk** for the database and menu photos.
Everything (customer site, admin, token screen, API) is the same service.

> **Only deploy between 02:00 and 08:00**, when the cafe is closed. A service with a disk restarts
> during a deploy, so it is offline for a minute or two.

---

## 1. Put the code on GitHub (once)

1. Make a free account on **github.com** and create a **private** repository, e.g. `choorma-a-chai`.
2. In the VS Code terminal, in the project folder:

   ```bash
   git init
   git add .
   git commit -m "Choorma a Chai ordering app"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/choorma-a-chai.git
   git push -u origin main
   ```

   `.env`, `data/` (your test database), `node_modules/` and `dist/` are **not** uploaded — `.gitignore` keeps them out.
   Never upload `.env`: it holds secret keys.

## 2. Create the service on Render

1. Make an account on **render.com** → **New** → **Web Service** → connect GitHub → pick the repository.
2. Fill in:

   | Field | Value |
   |---|---|
   | Region | Singapore (closest to India) |
   | Branch | `main` |
   | Runtime | Node |
   | Build Command | `npm ci --include=dev --ignore-scripts && npm run build` |
   | Start Command | `npm start` |
   | Instance type | a paid one (**Starter** or higher) — a disk needs a paid instance |

3. **Advanced** → **Add Disk**:

   | Field | Value |
   |---|---|
   | Name | `data` |
   | Mount Path | `/var/data` |
   | Size | 1 GB (plenty; can grow later) |

4. **Advanced** → **Health Check Path**: `/api/status`
5. **Advanced** → **Auto-Deploy**: **No** (so a deploy never happens while the cafe is open; you press
   "Manual Deploy" between 02:00 and 08:00).
6. Keep it at **1 instance**. Never turn on scaling: the app keeps live orders in one place.

## 3. Environment variables

In the service → **Environment** → add:

| Key | Value |
|---|---|
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `24` |
| `DB_PATH` | `/var/data/app.db` |
| `VAPID_PUBLIC_KEY` | copy from your laptop's `.env` |
| `VAPID_PRIVATE_KEY` | copy from your laptop's `.env` |
| `VAPID_SUBJECT` | `mailto:` + the cafe's email, e.g. `mailto:choormaachai@gmail.com` |
| `RAZORPAY_KEY_ID` | optional, see step 6 |
| `RAZORPAY_KEY_SECRET` | optional, see step 6 |
| `RAZORPAY_WEBHOOK_SECRET` | optional, see step 6 |

- The three **VAPID** values must be the same ones every time. If they change, every phone that allowed
  notifications stops getting them.
- Menu photos are saved next to the database: `/var/data/uploads`.

Press **Create Web Service**. The first build takes a few minutes.

## 4. First-time setup on the live site

1. When it says **Live**, open the **Logs** tab. Find the line
   `FIRST-TIME SETUP: … enter setup code XXXXXXXX`.
2. Open `https://YOUR-SERVICE.onrender.com/admin` (the address Render shows at the top), enter that code,
   and set the **real** Owner and Counter passwords — with the owner, long and private.
3. Log in as Owner and go through **Settings** (cafe info, hours, delivery) and **Menu** (fix the two
   "to confirm" items, add photos).

The live site starts with an empty database: test orders and passwords from your laptop are not copied.

## 5. Your own web address (when you buy a domain)

1. Render service → **Settings** → **Custom Domains** → add e.g. `order.choormaachai.in`.
2. Render shows a DNS record. Add it at the company where you bought the domain. HTTPS turns on by itself.
3. Then:
   - Admin → **Settings** → **Open the printable QR page** → put the real address → **Print**, for every table.
   - Write the same address on the NFC tags.
   - Change the counter Chrome shortcut to `https://YOUR-DOMAIN/admin` (see `PRINTER_SETUP.md`).
   - Razorpay webhook address (step 6) uses this domain too.

Phone location checks and order notifications need HTTPS, so they fully work only on the live site.

## 6. Online payment with Razorpay (optional, OFF by default)

**Test mode first (no real money):**
1. Make a Razorpay account → switch to **Test Mode** (top of the dashboard).
2. **Account & Settings → API Keys → Generate Key**. Copy the Key Id (`rzp_test_…`) and Key Secret.
3. Put them in Render's Environment as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
   (On the laptop: put them in `.env` and restart `npm run dev`.)
4. **Account & Settings → Payment capture**: make sure it is **Automatic**.
5. **Webhooks → Add New Webhook**:
   URL `https://YOUR-DOMAIN/api/payments/webhook`, a secret of your choice, events **payment.captured** and
   **order.paid**. Put the same secret in `RAZORPAY_WEBHOOK_SECRET`.
   (The webhook is a safety net: it places the order even if the customer closes the page right after paying.)
6. Restart / deploy, then Admin → **Settings → Online payment: ON**.
   A yellow **"Test mode — no real payments"** bar shows in the admin while test keys are used.

**Going live with real money:** after Razorpay approves the account (KYC), generate **Live** keys
(`rzp_live_…`), replace the two key values (and the webhook secret, from a live-mode webhook) in Render, and
deploy between 02:00 and 08:00. No code changes. The yellow bar disappears.

Refunds for cancelled online orders are done from the Razorpay dashboard.

## 7. Updating the app later

1. Push the new code to GitHub (`git add .`, `git commit -m "…"`, `git push`).
2. Between **02:00 and 08:00**: Render → the service → **Manual Deploy** → **Deploy latest commit**.
3. After it says Live: open the customer page and `/admin`, check Live Orders loads.

## 8. Backups

- Render keeps automatic **daily snapshots** of the disk; you can restore one from the service's **Disks** page.
- Everything important (orders, customers, stamps, settings, menu, photos) is inside `/var/data`.

## Quick check after going live

- [ ] `https://YOUR-SITE` shows the logo and "Open now".
- [ ] A test pickup order shows up in **Live Orders** with a sound; **Accept** prints the KOT.
- [ ] **Mark ready** → the order page on the phone turns green; `/screen` shows the token.
- [ ] Phone: "Check my location" works for delivery (HTTPS).
- [ ] Phone (Android Chrome): "Notify me" → a notification arrives on Ready.
- [ ] Owner logs out after 15 minutes without use; Counter stays logged in.
