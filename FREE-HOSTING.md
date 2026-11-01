# Choorma à Chai — free hosting guide (₹0/month)

This app is **one service**. The public website (`/`), customer menu (`/menu`), admin (`/admin`),
counter token screen (`/screen`) and the API all come from the same Express server and the same SQLite
database. You do **not** need three different hosts.

Two things make normal “free static hosting” (Vercel, Netlify, Cloudflare Pages) unsuitable:

1. The server must stay running 24×7 (live orders, SSE, web-push, Razorpay webhook).
2. SQLite and uploaded menu photos need a **persistent disk**. A free Render service has neither a
   persistent disk nor an always-on process — it sleeps after 15 minutes and wipes local files, so
   real orders would disappear. Use Render free only for a throwaway demo.

The two genuinely free options below keep the data and stay awake. Pick **one**.

---

## Option 1 — Oracle Cloud Always Free (recommended for a real cafe)

**What you get, free forever:** an ARM VM with up to 2 OCPU / 12 GB RAM (2026 Always Free limit),
up to 200 GB disk and 10 TB/month outgoing traffic. A small Node + SQLite app uses a fraction of this.
A card is required only to verify the account; Always Free resources are not charged.

### 1. Create the VM

1. Sign up at <https://www.oracle.com/in/cloud/free/>. Choose home region **India West (Mumbai)** or
   **India South (Hyderabad)** — it cannot be changed later.
2. Console → **Compute → Instances → Create instance**.
3. Image: **Ubuntu 24.04**. Shape: **Ampere → VM.Standard.A1.Flex**, **2 OCPU / 12 GB**.
   If you see “out of capacity”, try **1 OCPU / 6 GB**, another availability domain, or retry later.
   The AMD **VM.Standard.E2.1.Micro** (1 GB) also works for this app but is slower; add 2 GB swap.
4. Boot volume: **50 GB** (free allowance is up to 200 GB total).
5. Networking: create/select a VCN with a **public subnet** and **assign a public IPv4**.
6. Add your SSH public key (on Windows: `ssh-keygen -t ed25519`, then paste
   `C:\Users\Atul\.ssh\id_ed25519.pub`).
7. Create it and note the **public IP**.

### 2. Open ports 80 and 443

Oracle has two firewalls. Open both.

**a) VCN Security List:** Networking → Virtual Cloud Networks → your VCN → Security Lists →
Default Security List → **Add Ingress Rules** (twice):

| Stateless | Source | IP protocol | Destination port |
|---|---|---|---|
| No | `0.0.0.0/0` | TCP | `80` |
| No | `0.0.0.0/0` | TCP | `443` |

**b) Ubuntu firewall** (SSH in first: `ssh ubuntu@YOUR_IP`):

```bash
sudo iptables -I INPUT 1 -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 1 -p tcp --dport 443 -j ACCEPT
sudo apt-get update
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent
sudo netfilter-persistent save
```

### 3. Install Docker

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
# Log out and SSH back in once, so the docker group applies.
sudo apt-get install -y sqlite3 git
docker --version && docker compose version
```

### 4. Get a free HTTPS address (DuckDNS)

A stable address is needed for QR codes, push notifications and the Razorpay webhook.

1. Go to <https://www.duckdns.org>, sign in with Google/GitHub.
2. Create a subdomain, e.g. `choormaachai` → your address becomes
   `choormaachai.duckdns.org`.
3. Copy the **token** shown on the page.
4. Point it at the VM:

```bash
curl "https://www.duckdns.org/update?domains=choormaachai&token=YOUR_TOKEN&ip=YOUR_VM_IP"
```

Check with `nslookup choormaachai.duckdns.org` (it should show your VM IP). Keep the IP updated if
Oracle ever changes it — add this to `crontab -e` (your user, not root):

```cron
*/5 * * * * curl -fsS "https://www.duckdns.org/update?domains=choormaachai&token=YOUR_TOKEN&ip=" >/dev/null 2>&1
```

> Prefer a real domain? Buy `choormaachai.in` (about ₹500–900/year) and point an **A record** to the
> same VM IP. Do this **before printing table QR codes** — changing the address later breaks every
> printed QR code and every saved push subscription.

### 5. Put the code on the VM

The GitHub repo is private, so use a read-only deploy key (safer than a password/token):

```bash
ssh-keygen -t ed25519 -C "choorma-server" -f ~/.ssh/choorma_deploy -N ""
cat ~/.ssh/choorma_deploy.pub
```

GitHub → your repo → **Settings → Deploy keys → Add deploy key** → paste the public key →
leave “Allow write access” **off**. Then:

```bash
GIT_SSH_COMMAND="ssh -i ~/.ssh/choorma_deploy -o IdentitiesOnly=yes" \
  git clone git@github.com:AtulSharmx/choorma-a-chai.git
cd choorma-a-chai
```

### 6. Fill the environment file

```bash
cp .env.production.example .env
nano .env
```

Set:

```dotenv
PUBLIC_URL=https://choormaachai.duckdns.org
SITE_ADDRESS=choormaachai.duckdns.org
```

Then copy the three **VAPID** values from your laptop’s `.env` (`Get-Content .env` in PowerShell).
They must stay the same forever; changing them silently stops notifications on every phone.

Leave the Razorpay values empty if online payment is off. The owner can turn it on later in
Admin → Settings.

### 7. Start it

```bash
docker compose up -d --build
docker compose logs -f caddy     # wait for “certificate obtained successfully”; Ctrl+C to exit
```

The first ARM build takes a few minutes. Then find the first-time setup code:

```bash
docker compose logs app | grep "FIRST-TIME SETUP"
```

Open `https://choormaachai.duckdns.org/admin`, enter that code, and set **real** Owner and Counter
passwords. The live database starts empty (your laptop’s test orders are not copied). Fix the menu,
hours, delivery settings and photos in the admin.

### 8. Backups (do this on day one)

```bash
chmod +x deploy/backup.sh
sudo ./deploy/backup.sh
ls -lh backups/
```

Add a daily root cron job (`sudo crontab -e`):

```cron
15 3 * * * /home/ubuntu/choorma-a-chai/deploy/backup.sh >> /var/log/choorma-backup.log 2>&1
```

Keep a copy off the VM too: once a week, download the latest `.db` file to your laptop or Google
Drive. A backup that only exists on the same disk is not a backup.

### 9. Updates

```bash
cd ~/choorma-a-chai
GIT_SSH_COMMAND="ssh -i ~/.ssh/choorma_deploy -o IdentitiesOnly=yes" git pull
docker compose up -d --build
```

Deploy outside cafe hours if possible. The app is offline for a few seconds while the container
restarts.

### Two Oracle gotchas

- **ARM capacity:** “Out of capacity” is common. Try 1 OCPU / 6 GB, another availability domain, or
  the AMD micro shape.
- **Idle reclaim:** Oracle may reclaim an Always Free VM if, for 7 days, CPU < 20%, network < 20% and
  memory < 20%. A cafe with daily orders is usually fine. If Oracle warns you, resize the VM or
  upgrade the account to Pay As You Go — Always Free resources remain free within the limits.

---

## Option 2 — Northflank Free Sandbox (easiest, no server admin)

Northflank’s free **Sandbox** gives **2 services, 2 jobs, 1 database, up to $20/month of resources,
always on (no sleeping)**, and free HTTPS. A card may be requested for identity verification only.

**Sizing that fits inside $20/month:**

- Plan `nf-compute-50`: 0.5 vCPU / 1 GB RAM ≈ $12/month
- 5 GB persistent volume ≈ $0.60/month
- One instance, no autoscaling

Total ≈ $13/month, inside the $20 free allowance.

### Steps

1. Sign up at <https://app.northflank.com/signup> and choose the **Developer Sandbox** plan.
2. **Create project** → choose the region closest to Gurugram (Singapore / Mumbai if offered).
3. **Create service → Deployment** → connect your GitHub repo → build with **Dockerfile**.
4. Plan: `nf-compute-50` (0.5 vCPU, 1 GB); instances: **1**.
5. Port: `3000`; HTTP health check path: `/api/status`.
6. **Add volume:** 5 GB, mount path `/data`.
7. Environment variables (same values as `.env.production.example`, but use the URL Northflank gives
   you for `PUBLIC_URL`; `SITE_ADDRESS` is not needed — Northflank terminates HTTPS):
   - `NODE_ENV=production`
   - `PORT=3000`
   - `DB_PATH=/data/app.db`
   - `PUBLIC_URL=https://...` (the service URL)
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
   - Razorpay keys only if you use online payment.
8. Deploy. Open the logs and find `FIRST-TIME SETUP`; then open `/admin` on the service URL.

If the Sandbox UI does not offer a volume, or the $20 cap is hit, move to Oracle (Option 1). The free
plan is officially “not for production”, so keep backups and be ready to migrate.

---

## Option 3 — Render free (demo only — do not use for real orders)

Render free has **no persistent disk** and **spins down after 15 minutes**. Local files (SQLite
database, uploaded photos) are wiped on every restart/spin-down. That means orders, customers,
stamps and menu photos disappear. The free Postgres also expires after 30 days.

It is fine for showing the app to someone for an hour. It is not fine for a live cafe. If you need a
free public demo, deploy the Dockerfile on Render free and accept that all data resets.

---

## Option 4 — Your own always-on PC + Cloudflare Tunnel (only the domain costs money)

If the cafe already has a counter PC that stays on, you can keep the database local and expose it
through a free Cloudflare Tunnel. No port forwarding, works behind CGNAT. You need a domain on
Cloudflare (about ₹500–900/year); everything else is free.

1. Buy/point a domain to Cloudflare (free plan).
2. On the PC: `winget install --id Cloudflare.cloudflared`.
3. `cloudflared tunnel login` → choose the domain.
4. `cloudflared tunnel create choorma`
5. `cloudflared tunnel route dns choorma order.yourdomain.in`
6. Create `%USERPROFILE%\.cloudflared\config.yml`:

```yaml
tunnel: YOUR_TUNNEL_ID
credentials-file: C:\Users\Atul\.cloudflared\YOUR_TUNNEL_ID.json
ingress:
  - hostname: order.yourdomain.in
    service: http://localhost:3000
  - service: http_status:404
```

7. Run the app in production mode and keep it running as a Windows service (Task Scheduler or NSSM):

```powershell
$env:NODE_ENV="production"
$env:DB_PATH="D:\choorma-data\app.db"
npm start
```

8. `cloudflared tunnel run choorma` (also as a service).
9. Open `https://order.yourdomain.in`.

Risks: power cut, Windows update reboot, internet down, or the PC sleeping takes the ordering page
down. Use a UPS and disable sleep. Tailscale Funnel is **not** a good choice here: the free Personal
plan is for non-commercial use, and a cafe is commercial.

---

## Domain, QR codes and the three portals

All of these are the same deployment:

| Page | Address |
|---|---|
| Public website / main portal | `https://YOUR-DOMAIN/` |
| Customer ordering | `https://YOUR-DOMAIN/menu` |
| Admin (owner + counter) | `https://YOUR-DOMAIN/admin` |
| Counter token screen | `https://YOUR-DOMAIN/screen` |

**Decide the final address before printing table QR codes or NFC tags.** A DuckDNS address is free
and works, but a real domain looks better and is cheap. If you switch later, old QR codes and
installed PWAs break, and every push subscription is tied to the old origin.

After choosing the address:

- Admin → **Settings → printable QR page** → enter the real address → print for every table.
- Write the same address on NFC tags.
- Change the counter Chrome shortcut to `https://YOUR-DOMAIN/admin`.
- Razorpay webhook: `https://YOUR-DOMAIN/api/payments/webhook`.
- PWA “Add to Home Screen” and web-push need HTTPS — all options above provide it.

## Cost summary

| Option | Monthly cost | Always on | Data survives restart | Effort |
|---|---|---|---|---|
| Oracle Cloud Always Free | ₹0 | Yes | Yes | Medium |
| Northflank Sandbox | ₹0 (within $20) | Yes | Yes (volume) | Easy |
| Render Free | ₹0 | No (sleeps) | **No** | Easy, but unsafe |
| Own PC + Cloudflare Tunnel | ₹0 + domain ~₹700/year | If PC stays on | Yes | Medium |
| GCP e2-micro | ~₹300 (external IPv4) | Yes | Yes | Medium |

## If something breaks

- **Caddy cannot get a certificate:** DNS not propagated, port 80 blocked, or `SITE_ADDRESS` does not
  match the domain. Check `curl -I http://YOUR-DOMAIN` and `docker compose logs caddy`.
- **502 Bad Gateway:** the app container crashed. `docker compose logs app`.
- **`invalid ELF header` / native module error:** never copy `node_modules` from Windows. Build inside
  Docker on the server.
- **Database permission error:** the container runs as root; `sudo chown -R root:root data` and
  restart. Do not delete `data/` unless you intend to lose everything.
- **Push notifications stopped:** VAPID keys changed or are missing. Restore the original three
  values and redeploy.
- **Razorpay webhook fails:** the URL must be the final HTTPS address and the webhook secret must
  match `RAZORPAY_WEBHOOK_SECRET`.

## What I would do

For a real cafe: **Oracle Cloud Always Free** with DuckDNS (or a cheap `.in` domain). It is the only
option here that is genuinely free, always on, persistent, and under your control. If Oracle signup
or ARM capacity frustrates you, use **Northflank Sandbox** as the easy path, keep daily backups, and
move to Oracle later. Do not launch real orders on Render free.
