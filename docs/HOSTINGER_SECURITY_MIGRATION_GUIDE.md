# SQP Park Virtual Queue — Cybersecurity Audit & Hostinger VPS Migration Guide

> **Target Architecture:** Next.js 16 Frontend (`@app/web`, port `3000`) + Express/TypeScript API (`@app/api`, port `4000`) + PostgreSQL 18 (`5432`) behind Nginx Reverse Proxy + Let's Encrypt HTTPS.

---

## Part 1: Cybersecurity Check & Implemented Controls

### 1. Authentication & Session Security
- **Visitor Auth (Google OAuth Removed as Requested):** Visitors never deal with third-party OAuth redirects or passwords. Scanning a worker QR code (`?claim=...`) automatically creates a cryptographically random 48-hour PostgreSQL `GuestSession` and HTTP-only session cookie (`sqp_visitor_session`), assigns a temporary random display name (`Tamu #XXXX`), and claims the ticket directly.
- **Staff & Super Admin Password Security:**
  - Passwords are hashed using Node's `crypto.scryptSync` with per-account random salt.
  - Sessions are stored in PostgreSQL (`StaffSession` / `AdminSession`) with HTTP-only, `SameSite=Lax` cookies (`COOKIE_SECURE=true` in HTTPS production).
  - **First-Login Forced Password Change:** Newly created worker accounts via Super Admin (`POST /api/admin/staff`) default to `mustChangePassword = true`. They are blocked from entering Worker Queue operations until setting a personal password (`POST /api/worker/auth/change-password`). Super Admin can also force a reset anytime from **Akun Petugas**.
- **Worker Sign-Out Accountability:** Staff sign-outs require a reason (`Menggantikan karyawan`, `Istirahat / Break`, `Selesai shift operasional`, etc.), creating an immediate unread alert for Super Admin + permanent audit log entry (`STAFF_SIGNOUT`).

### 2. API & Transport Hardening (`apps/api/src/app.ts`)
- **`trust proxy`:** `app.set("trust proxy", 1)` ensures accurate client IP detection and secure cookies behind Nginx / Cloudflare / Hostinger proxies.
- **Security Headers (`helmet`):** Configured with `crossOriginResourcePolicy: { policy: "same-site" }` so the Next.js frontend and `/qr` images load cleanly across subdomains/proxies without opening cross-origin leaks.
- **Production CORS Allowlist:** When `NODE_ENV=production`, `cors()` strictly allows only origins listed in `FRONTEND_URL` (comma-separated, e.g. `https://queue.sqppark.com`) plus same-origin/server requests without an `Origin` header. Wildcard CORS (`origin: true`) is restricted to local development only.
- **Sliding-Window Rate Limiting (`apps/api/src/middleware/rateLimit.ts`):**
  - `/api/worker/auth/login` & `/api/admin/auth/login`: max **15 requests per 15 minutes** per IP (`429` + `Retry-After`) to prevent brute-force credential stuffing.
  - `/api/db/visitor-session/guest` & `/api/db/tickets`: max **80 requests per 5 minutes** per IP — high enough not to block families sharing Park Wi-Fi NAT, strict enough to blunt abuse/flooding.
- **Parameterized Queries:** All database operations go through Prisma ORM (`@prisma/client`), preventing classic SQL injection.
- **CSV Formula & Format Hygiene:** Admin CSV exports (`GET /api/admin/reports/export` & `downloadCsvFile`) use UTF-8 BOM (`\uFEFF`) and RFC-4180 quote escaping.

### 3. Mandatory Pre-Go-Live Security Actions (Before Public Visitors Use It)
1. **Rotate Seeded Passwords Immediately:** Before opening to guests on Hostinger, log into Super Admin and change passwords for:
   - Super Admin (`admin` / seeded credentials)
   - Any active Worker accounts (`kevin.sqp`, `raka.rope`, `sari.climb`, or create real staff accounts and deactivate demo accounts).
2. **Use Strong Secrets:** Set unique `DATABASE_URL` password, `NODE_ENV=production`, `COOKIE_SECURE=true`, and exact `FRONTEND_URL=https://yourdomain.com`.
3. **Never Expose Postgres Port `5432` to the Internet:** Bind PostgreSQL only to `127.0.0.1:5432` (or Docker internal bridge network), never `0.0.0.0:5432`.
4. **Keep Feature Flag Ready:** `wall-climbing` is currently hidden via `HIDE_WALL_CLIMBING = true` in both `apps/api/src/lib/featureFlags.ts` and `apps/web/src/lib/featureFlags.ts` without dropping historical data.
5. **Disable/Guard Dev Reset Endpoints (Operational Check):** Verify no unauthenticated test/seed endpoint is exposed publicly; run seeding scripts only via SSH/CLI.

---

## Part 2: Hostinger Migration Guide (Shared Hosting vs KVM VPS)

### Why You MUST Use Hostinger KVM VPS (Not Shared Web Hosting)
Hostinger **Shared/Business Web Hosting** (hPanel PHP hosting) cannot cleanly host a persistent Express + Next.js App Router + PostgreSQL 18 architecture with sub-3-second live polling and local QR file generation.
Use **Hostinger KVM VPS** (recommended minimum: **KVM 2 — 2 vCPU, 8 GB RAM, Ubuntu 24.04 LTS**).

---

### Step 1: Provision VPS & Harden Firewall
SSH into your Hostinger KVM VPS as a sudo user:
```bash
sudo apt update && sudo apt upgrade -y
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```
*(Do NOT open ports `3000`, `4000`, or `5432` in `ufw` — Nginx on `80/443` proxies internal localhost ports safely.)*

---

### Step 2: Install Node.js 22, PostgreSQL 18 (or 16+), Nginx, Certbot & PM2
```bash
# Node.js 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs git nginx certbot python3-certbot-nginx

# Process manager
sudo npm install -g pm2

# PostgreSQL (ensure listening only on localhost)
sudo apt install -y postgresql postgresql-contrib
```

Create production database and strong dedicated user:
```bash
sudo -u postgres psql
```
Inside `psql`:
```sql
CREATE USER sqp_prod WITH PASSWORD 'REPLACE_WITH_STRONG_32_CHAR_PASSWORD';
CREATE DATABASE sqp_queue OWNER sqp_prod;
\q
```

---

### Step 3: Deploy Code & Configure Production Environment
Clone or upload the repository to `/var/www/sqp-queue`:
```bash
sudo mkdir -p /var/www/sqp-queue
sudo chown -R $USER:$USER /var/www/sqp-queue
cd /var/www/sqp-queue
git clone <YOUR_REPO_URL> .
npm ci
```

Create `apps/api/.env` (never commit `.env` files to Git):
```env
NODE_ENV=production
PORT=4000
DATABASE_URL="postgresql://sqp_prod:REPLACE_WITH_STRONG_32_CHAR_PASSWORD@127.0.0.1:5432/sqp_queue"
FRONTEND_URL="https://queue.yourdomain.com"
COOKIE_SECURE=true
```

*(If Next.js rewrites `/api/*` and `/qr/*` to `http://127.0.0.1:4000`, configure `API_INTERNAL_URL=http://127.0.0.1:4000` or `NEXT_PUBLIC_API_URL` matching your `next.config.ts`.)*

Run Prisma generate, database migrations, and build both workspaces:
```bash
npx --workspace @app/api prisma generate
npx --workspace @app/api prisma migrate deploy
npm run build
```

---

### Step 4: Start API & Web Services with PM2
Start both apps bound only to `127.0.0.1`:
```bash
pm2 start npm --name sqp-api -- run start --workspace=@app/api
pm2 start npm --name sqp-web -- run start --workspace=@app/web
pm2 save
pm2 startup
```
Verify locally on VPS before exposing Nginx:
```bash
curl -s http://127.0.0.1:4000/api/health
```
Expected: `{"success":true,"message":"SQP Queue API is running","database":"connected"}`.

---

### Step 5: Configure Nginx Reverse Proxy + HTTPS (Required for Camera QR & Notifications)
> **Important:** Browser `Notification` and `getUserMedia` (Camera QR scanner) **require HTTPS** on non-localhost domains.

In Hostinger DNS Zone / hPanel DNS, point an `A` record (e.g., `queue.yourdomain.com`) to your VPS IPv4 address.

Create `/etc/nginx/sites-available/sqp-queue`:
```nginx
server {
    listen 80;
    server_name queue.yourdomain.com;

    client_max_body_size 10M;

    # Proxy API and generated QR PNGs directly to Express API
    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /qr/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Proxy everything else to Next.js frontend
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable the site & issue free Let's Encrypt SSL:
```bash
sudo ln -s /etc/nginx/sites-available/sqp-queue /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d queue.yourdomain.com
```

---

### Step 6: Daily Automated PostgreSQL Backup (`cron`)
```bash
mkdir -p /var/backups/sqp-db
crontab -e
```
Add daily 02:00 WIB (`19:00 UTC`) compressed backup keeping 14 days:
```cron
0 19 * * * pg_dump -U sqp_prod -h 127.0.0.1 sqp_queue | gzip > /var/backups/sqp-db/sqp-$(date +\%F).sql.gz && find /var/backups/sqp-db -type f -mtime +14 -delete
```

---

### Step 7: Pre-Simulation Production Smoke Test Checklist
1. Open `https://queue.yourdomain.com` on a mobile phone (4G & Park Wi-Fi):
   - Confirm SSL padlock (`https://`) — required for Camera & Notifications.
   - Scan a worker QR (`?claim=...`) -> verifies automatic Guest creation (`Tamu #XXXX`) and instant Notification + Camera permission prompt.
2. Open `/worker` -> test login with a newly created worker account -> verifies mandatory first-login password change gate.
3. On `/worker` -> create a manual **Bundling** ticket (`Tanpa OCR`) -> verify QR appears and syncs to `/admin/tickets` and `/admin/activities`.
4. Call a visitor queue turn -> verify live queue position & wait time update on the mobile visitor screen; mark Missed and re-join -> verify new queue number is shown.
5. Sign out from `/worker` with a reason -> verify live unread alert banner appears in `/admin`.
6. Export CSV from `/admin/reports`, `/admin/activities`, `/admin/tickets`, and `/admin/accounts` -> confirm clean UTF-8 display in Excel.
