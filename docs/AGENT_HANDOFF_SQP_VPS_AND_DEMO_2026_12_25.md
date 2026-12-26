# Agent Handoff & Changelog — SQP Virtual Queue (`SQP-STAGING-FIXES` + Live VPS)

**Date:** 2026-12-25 (for upcoming **Tuesday demo**)  
**Branch:** `SQP-STAGING-FIXES` (base `d94bb76`, uncommitted locally per `AGENTS.md` §6)  
**Git identity (repo-local):** `Onggggggo <roquenttt@gmail.com>`  
**Live site:** `https://sqp.pradita.site`  
**Previous handoff:** [AGENT_HANDOFF_SQP_STAGING_FIXES.md](./AGENT_HANDOFF_SQP_STAGING_FIXES.md)

> **Security notice:** Never commit or print secrets (`OPENROUTER_API_KEY`, `GEMINI_API_KEY`, DB password, aaPanel password, or private SSH keys). All secrets live solely on the VPS.

---

## 1. Hard Guardrails (from `AGENTS.md`)
- **Never touch `main` / `origin/main`**, the **11 protected baseline files** (`AGENTS.md` §1), or **`apps/api/prisma/schema.prisma`** (no DDL migrations).
  - Verified clean (`git diff --name-only`): `PROTECTED_FILES_CLEAN=true`.
- **Do not run `git commit` or `git push`** unless explicitly requested by the user.
- **Do not start `cloudflared`** unless requested.
- Keep `apps/api` on **`typescript: ^5.9.3`**, `apps/web` on **`next: 16.5.2`** (built with `next build --webpack`), and `@app/web` on `typescript: ^5` (`eslint-config-next@16.5.2` requires `<6.1.0`).
- **Windows PowerShell 5.1:** No `&&` / `||` chaining — use `;` and check `$LASTEXITCODE`. Use `npm.cmd` / `npx.cmd` if execution policy blocks `.ps1`.
- **Local Windows Git SSL:** Use `-c http.sslBackend=openssl` if `schannel` hits `SEC_E_UNTRUSTED_ROOT` (never disable TLS verification).
- **Linux `@tailwindcss/oxide`:** On the VPS, `apps/web` uses `@tailwindcss/oxide-linux-x64-gnu` (installed with `--no-save --no-package-lock`).

---

## 2. Live VPS Infrastructure & Access

| Item | Value |
| :--- | :--- |
| **Provider / Region** | SumoPod (Tencent Cloud Jakarta, ASN `AS132203`) |
| **OS / Specs** | Ubuntu `24.04.4 LTS` (`6.8.0-138-generic`), 2 vCPU, `1935 MB` RAM (`872 MB` used / `1062 MB` avail), `4035 MB` swap (`214 MB` used), `40 GB` SSD (`13G` used / `25G` free, `34%`) |
| **IP / Domain** | `43.173.27.40` / **`https://sqp.pradita.site`** (`A` record verified on `8.8.8.8` & `1.1.1.1`) |
| **SSH Access** | `ssh -i ~/.ssh/id_ed25519 ubuntu@43.173.27.40` (passwordless sudo) |
| **App Path** | `/var/www/sqp-queue` *(Note: aaPanel Files opens at `/www`, NOT `/var/www`)* |
| **Control Panel** | **aaPanel** on port **`32924`** (credentials rotated privately to `/root/aapanel-credentials.txt`) |
| **Web Server** | aaPanel-managed **Nginx 1.24** (`/www/server/panel/vhost/nginx/sqp.pradita.site.conf`) |
| **Runtime** | Node.js **`v22.24.0`**, PM2 **`7.1.4`** (run as **`ubuntu`**, NOT `root`!) |
| **PM2 Processes** | `sqp-api` (`127.0.0.1:4000`, restarts=8), `sqp-web` (Next.js standalone `127.0.0.1:3000`, restarts=12) |
| **Database** | PostgreSQL **`16.16`** (`127.0.0.1:5432`, db `sqp_queue`, owner `sqp_prod`, password in `/home/ubuntu/.sqp_db_pw`) |
| **PG Tuning (2 GB RAM)** | `listen_addresses='127.0.0.1'`, `max_connections=40`, `shared_buffers=128MB`, `work_mem=4MB`, `maintenance_work_mem=64MB`, `effective_cache_size=512MB` |
| **SSL / TLS** | Let's Encrypt certs at `/www/server/panel/vhost/cert/sqp.pradita.site/` + deploy reload hook `/etc/letsencrypt/renewal-hooks/deploy/reload-aapanel-nginx.sh` |
| **Firewall (UFW)** | Open: `22`, `80`, `443`, `32924`. Closed: `3000`, `4000`, `5432` |
| **Daily DB Backups** | Cron `0 19 * * *` (02:00 WIB) → `/var/backups/sqp-db/sqp-YYYY-MM-DD.sql.gz` (14-day retention, verified `sqp-2026-12-25.sql.gz`) |
| **Nginx Cache Fix** | aaPanel's global `proxy_cache cache_one` caused stale HTML pointing to deleted JS chunks. **`proxy_cache off;`** is explicitly set in `sqp.pradita.site.conf`. |
| **Repo Deploy Configs** | `deploy/ecosystem.config.cjs`, `deploy/nginx-sqp.pradita.site.conf`, `deploy/vps-bootstrap.sh` (untracked) |

### Environment Keys in `/var/www/sqp-queue/apps/api/.env` (Names Only)
```
COOKIE_SECURE, DATABASE_URL, FRONTEND_URL, GEMINI_API_KEY,
GEMINI_OCR_FALLBACK_MODEL, GEMINI_OCR_MODEL, HOST, NODE_ENV,
OCR_FALLBACK_PROVIDER, OPENROUTER_API_KEY, OPENROUTER_OCR_MODEL, PORT
```

Non-secret OCR config currently active:
```env
OPENROUTER_OCR_MODEL="qwen/qwen3.7-flash"
GEMINI_OCR_MODEL="gemini-3.5-flash-lite"
GEMINI_OCR_FALLBACK_MODEL="gemini-3-flash-preview"
OCR_FALLBACK_PROVIDER="tesseract"
```

---

## 3. Complete Changelog (Local + Deployed & Verified Live on VPS)

All **25 modified files** below are **deployed, built, restarted, and verified live** on `https://sqp.pradita.site` (uncommitted locally).

### A. Batching, OCR Whitelist & WIB Timestamps (`PENDING_PLAN_BATCHING_OCR_TICKET_TIMESTAMP.md`)
- **`apps/api/src/data/dbTypes.ts`**, **`apps/web/src/data/dbTypes.ts`**, **`apps/web/src/data/visitorData.ts`**: Added `rollGliderCount`, `ropeCourseCount`, `bundlingDetected`, `ignoredItems`, `estimatedBoardingClock`.
- **`apps/api/src/lib/workerRules.ts`**: Added `getWibDateKey`, `formatQueueCodeFromBatch`, `parseBatchTicketNumber`, `computeEstimatedBoardingClockWib`.
- **`apps/api/src/lib/workerQueueService.ts`**: Updated `compareActiveQueueEntries` for `B{batch}N{seq}` ordering; added `allocateNextQueueTicketNumber` storing daily state in `RideOperationalConfig` (`__batch-state__:<stationId>`); fallback `activeBatchCode` set to `B1N01` / `{prefix}-001`.
- **`apps/api/src/lib/prismaDbStore.ts`**: Wired `allocateNextQueueTicketNumber` into `updateAccountTicketAction` using `resolveEffectiveRideVisitMode`; enriched active `in_queue` tickets with live `estimatedBoardingClock` (`"Now!"` when `CALLED`).
- **`apps/api/src/lib/workerOcrService.ts`**: Expanded Gemini schema/prompt and `parseStrictReceiptText` with the Adventure Ropes 3-item whitelist (*Tiket Roll Glider*, *Bundling Tiket Masuk SQP & Roll Glider*, *Tambahan Tiket Rope Course*) and non-ride `ignoredItems` filtering.
- **`apps/web/src/components/worker/WorkerScanReceiptView.tsx`**, **`apps/web/src/app/worker/page.tsx`**: Displays `Roll Glider` / `Bundling SQP` / `Rope Course` / `Diabaikan (non-wahana)` chips; auto-sets `ropesActivityScope` (`"roll-glider-only"` if `ropeCourseCount === 0`, else `"all-three"`).
- **`apps/web/src/components/worker/WorkerMonitoringView.tsx`**, **`apps/web/src/components/worker/WorkerQrListView.tsx`**: Added `Masuk Antrean` column (`HH:mm WIB` + elapsed wait + `Dipanggil HH:mm`) with accessible table markup, and `Dibuat`/`Diklaim` WIB timestamps on QR list rows.

### B. OpenRouter Vision OCR (Fixes Tencent IP Regional Block)
- **Why:** Direct calls from `43.173.27.40` (Tencent `AS132203`) to `generativelanguage.googleapis.com` fail with `HTTP 400 FAILED_PRECONDITION: "User location is not supported for the API use."` even with a valid Google AI Studio key.
- **Solution (`apps/api/src/lib/workerOcrService.ts` + `apps/api/src/routes/worker/index.ts`):**
  - Added `buildReceiptOcrPrompt()`, `parseJsonObjectFromLlmText()`, `resolveOpenRouterOcrModel()`, and `callOpenRouterVisionReceiptOcr()` (`POST https://openrouter.ai/api/v1/chat/completions`).
  - Priority chain: **OpenRouter Vision → Gemini Vision → backup (`paddleocr` | `tesseract` | `none`)**.
  - Updated `geminiAvailable` in `apps/api/src/routes/worker/index.ts` to check `OPENROUTER_API_KEY || GEMINI_API_KEY`.
  - Automatically passes `reasoning: { enabled: false }` for `qwen/` models (override via `OPENROUTER_DISABLE_REASONING`), cutting latency from `14.2s` → `2.1–3.2s` and cost by ~4.4x.
- **User topped up `$5` credit on OpenRouter.** Live benchmark on `receipt-adventure-ropes.jpeg`:

| Model | Latency | Cost / Receipt | Est. Scans / $5 | Accuracy |
| :--- | :--- | :--- | :--- | :--- |
| **`qwen/qwen3.7-flash` (`reasoning: false`)** *(LIVE)* | **2.1–3.2s** | **`$0.00008`** | **~62,000** | Exact (`confidence: 1`) |
| `google/gemini-3.5-flash-lite` | 1.4–1.9s | `$0.00075` | ~6,680 | Exact (`confidence: 1`) |
| `google/gemini-2.5-flash-lite` | 5.0s | `$0.00008` | ~59,000 | Exact |
| `google/gemma-3-4b-it` | 1.3s | `$0.00002` | ~230,000 | Misread `orderNumber` & item name |
| `qwen/qwen2.5-vl-72b-instruct` | 6.1s | `$0.00218` | ~2,290 | Exact |
| `openai/gpt-4o-mini` | 3.8s | `$0.00390` | ~1,280 | Exact |

  *(OpenRouter free vision models were probed first and were congested: `429`/`503`/`504`/25s timeout.)*
- **Live End-to-End Verification (`analyzeWorkerReceiptOcr` on VPS):**
  - `ok: true`, `3231ms`, `confidence: 1`, `detectedAttractionId: "adventure-ropes"`, `orderNumber: "SQP261101102913"`, `orderRef: "SQP-261101161624942IF"`, `timestamp: "01/11/2026 16:16:24"`, `rollGliderCount: 2`, `ropeCourseCount: 0`, `totalQuantity: 2`, `totalAmount: "Rp 100.000"`.

### C. HTTP 429 Claim Ticket Rate Limit Fix
- **`apps/api/src/app.ts`**: Previously `visitorMutationRateLimiter` (`80 / 5 min`) also counted `GET` polls (`page.tsx` polls every `2.5s` = `120 req / 5 min` per phone!). Split into:
  - `visitorReadRateLimiter`: `2500 / 5 min` (`GET` / `HEAD` / `OPTIONS`)
  - `visitorMutationRateLimiter`: `250 / 5 min` (mutations)
- **Verified live:** 100 rapid `GET /api/db/accounts` → `0` HTTP 429s; unauth `POST /api/db/tickets` → `401`.

### D. Feature Flags (`apps/web/src/lib/featureFlags.ts`)
- `HIDE_WALL_CLIMBING = true` (existing)
- `HIDE_ACCOUNT_DATA = true` (existing)
- `HIDE_NAVBAR_SCAN_QR = true` — hides yellow `Scan QR` button in desktop navbar (green empty-state/mobile/tickets buttons kept).
- `HIDE_REGISTERED_ACCOUNTS = true` — hides `Akun Terdaftar` tab in Admin (`/admin/accounts`).
- `HIDE_MOBILE_NAVBAR = true` — hides floating mobile bottom pill navbar (`Home / Tickets / Profile`) non-destructively in `apps/web/src/app/page.tsx` (1-line flip back to `false`). Added a mobile-only `← Home` pill on Tickets so guests can always navigate back.

### E. Admin & Worker Portal Updates
- **`apps/api/src/lib/parkSettingsService.ts`**, **`apps/web/src/app/admin/accounts/page.tsx`**: Removed worker idle timeout logic (`idleDeadlineMs`) and `Batas Idle (menit)` field while **preserving** `SHIFT_CUTOFF` and `PARK_CLOSE` automatic clock-out.
- **`apps/web/src/app/admin/tickets/page.tsx`**, **`apps/web/src/lib/adminApi.ts`**: Removed `*` asterisks from labels, added custom spaced SVG chevrons to all 3 selects, replaced `Jumlah peserta` native spinner with `−`/`+` stepper buttons, added `year: "numeric"` to `formatTimeWib`, overlaid `Hari / Bulan / Tahun` on empty `<input type="date" lang="id-ID">`.
- **`apps/web/src/app/admin/attractions/[attractionId]/page.tsx`**: Added custom spaced SVG chevrons to `Jenis kendala` and `Alasan Perubahan` (shared by SQP Express & Adventure Ropes).
- **`apps/web/src/components/worker/WorkerSidebar.tsx`**, **`WorkerTopBar.tsx`**, **`apps/web/src/app/worker/page.tsx`**: Redesigned mobile worker UI — replaced cramped `68px` left side-rail on `< md` with full-width layout, sticky top header + `40×40px` hamburger (`<dialog>` drawer), spacious fixed bottom nav bar (`min-h-[52px]`, safe-area inset), lifted toast (`bottom-24 md:bottom-5`), dropped dead `"IDLE"` banner branch. Desktop sidebar untouched.

### F. Visitor Mobile UI & Ticket Polish
- **`apps/web/src/components/visitor/VisitorWelcomeScreen.tsx`**, **`VisitorOnboardingScreens.tsx`**: Mobile outer wrapper switched to `fixed inset-0 z-40 overflow-hidden overscroll-none` (escaping `body { padding-bottom: env(safe-area-inset-bottom) }` in `globals.css`) so first-time guest entry has zero scroll on phones.
- **`apps/web/src/app/page.tsx`** (Claim Ticket box): Changed flex row to `flex-col sm:flex-row`, added `w-full min-w-0 sm:flex-1` on `#visitor-qr-claim-input` and `w-full sm:w-auto min-h-[44px]` on the yellow `Claim Ticket` button so nothing overflows on mobile.
- **`apps/web/src/app/page.tsx`** (In-queue ticket card): Removed translucent stacked `bg-[#4D8B45]/95 backdrop-blur-sm` and `-mt-4` overlap that caused muddy green bleed and horizontal break-up seams on mobile. Replaced with:
  - Flush `#A8C943` top stub (`rounded-t-[28px]`)
  - Notched die-cut transition strip (`-my-[1px]`, crisp two-tone gradient, small side notches)
  - Solid opaque `#4D8B45` body & lower stub
  - Adjacent-element masked perforation strip (`-my-[1px]`, unmasked text, transparent semicircular cutouts — zero hairline seams)
- **`apps/web/src/app/page.tsx`** (Wait/Queue badges): Enlarged `min wait | in queue` readout to `15.5–16.5px` bold on the ticket stub and `16.5–18px` bold on the attraction detail lime banner with `tabular-nums` and thicker dividers.
- **`apps/web/src/components/visitor/HomeTicketCarousel.tsx`**: Added `-mt-[1px]` on `ticket-scallop.svg` to eliminate the fractional-DPR seam below carousel cards.

---

## 4. Standard Deploy Workflow to VPS (Avoids CRLF / PowerShell Quoting Bugs)

Always run `pm2` as **`ubuntu`** (never `root`) and redirect stdin/stdout/stderr on `pm2 restart` so SSH does not hang:

1. **Pack modified files locally (PowerShell):**
   ```powershell
   $tarPath = Join-Path $env:TEMP "sqp-patch.tar"
   tar.exe -cf $tarPath "path/to/file1" "path/to/file2"
   scp.exe -i "$HOME\.ssh\id_ed25519" -o BatchMode=yes $tarPath "ubuntu@43.173.27.40:/tmp/sqp-patch.tar"
   ```
2. **Write an LF bash deploy script, `scp`, and run via SSH:**
   - Extract into `/var/www/sqp-queue` and remove `/tmp/sqp-patch.tar`.
   - **If API changed:**
     ```bash
     cd /var/www/sqp-queue/apps/api && npm run typecheck && npm run build
     pm2 restart sqp-api --update-env </dev/null >/tmp/pm2-api-restart.log 2>&1
     ```
   - **If Web changed:**
     ```bash
     cd /var/www/sqp-queue/apps/web && npm run typecheck
     rm -rf .next && NODE_OPTIONS="--max-old-space-size=1536" npm run build
     STANDALONE_DIR="/var/www/sqp-queue/apps/web/.next/standalone/apps/web"
     mkdir -p "$STANDALONE_DIR/.next"
     rm -rf "$STANDALONE_DIR/public" "$STANDALONE_DIR/.next/static"
     ln -sfn /var/www/sqp-queue/apps/web/public "$STANDALONE_DIR/public"
     ln -sfn /var/www/sqp-queue/apps/web/.next/static "$STANDALONE_DIR/.next/static"
     chmod -R a+rX /var/www/sqp-queue/apps/web/.next/static /var/www/sqp-queue/apps/web/public
     pm2 restart sqp-web </dev/null >/tmp/pm2-web-restart.log 2>&1
     ```
   - **Verify:** Check `https://sqp.pradita.site/` returns `200`, all `/_next/static/*.(js|css)` chunks return `200`, and `https://sqp.pradita.site/api/health` returns `database: connected`.

---

## 5. Known Open / Optional Next Steps (Before & After Tuesday Demo)

1. **Verify mobile navbar preference:** `HIDE_MOBILE_NAVBAR = true` currently hides the floating green bottom pill navbar (`Home / Tickets / Profile`) on mobile (`< md`), with a `← Home` pill added on Tickets. Confirm on a real phone whether that matches the user's intent; flip to `false` in `apps/web/src/lib/featureFlags.ts` if they want the bottom pill back.
2. **Verify new ticket card visually on real mobile devices** (iOS Safari + Android Chrome) for both `in_queue` and pre-queue states, plus enlarged `min wait | in queue` badges.
3. **Optional pre-demo DB cleanup:** Clear test QR/ticket/queue rows if desired before Tuesday's demo (previous snapshot showed `3 qrs / 7 tickets / 9 queueEntries`; `4 staff`).
4. **Admin EN/ID language toggle:** Mentioned earlier by the user — **not yet implemented**. Ask if still wanted.
5. **Security before public launch (after Tuesday demo):**
   - Rotate seeded demo passwords (`admin.sqp`, `kevin.sqp`, `raka.rope`, `sari.climb`).
   - Optionally remove unused `GEMINI_API_KEY` from VPS `.env` if staying solely on OpenRouter, or leave it as secondary fallback.
   - Monitor OpenRouter credit balance (`$5` topped up; ~62,000 receipt scans on `qwen/qwen3.7-flash`).
6. **Git commit/push:** All 25 modified files + `deploy/` + this handoff doc are currently **uncommitted locally** per `AGENTS.md` §6. Commit/push to `SQP-STAGING-FIXES` **only** when the user explicitly requests it.
