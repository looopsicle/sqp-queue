# SQP Virtual Queue — POC Handoff & Deployment Readiness Guide

**Updated:** 2026-12-07 (supersedes the 2026-11-10 v0 Visitor-only handoff)  
**Audience:** Engineers, technical leads, and park stakeholders reviewing or taking over the SQP Virtual Queue codebase for team collaboration, pilot testing, or production VPS deployment.  
**Current Scope:** Full-stack working prototype across **Visitor (`/` & `/visitor`)**, **Worker (`/worker`)**, and **Admin (`/admin`)** portals backed by Express 5, Prisma 7, and PostgreSQL 18.

> [!IMPORTANT]
> **Read §3 ("What It Is vs. What It Is NOT") and §4 ("Can This Be Uploaded As-Is to a VPS?") before deploying.**  
> This build is a **live interactive prototype / staging demo**, **NOT** a hardened public production release ready to drop onto a public VPS as-is.

---

## 1. Executive Summary — From v0 POC to Current State

On **2026-11-10**, this repository started as a front-end-only Visitor UI proof of concept (`apps/web/src/app/page.tsx`) with React in-memory state, no database models, and no Worker/Admin portals.

As of **2026-12-07**, the project has evolved into a **full-stack monorepo prototype** running on PostgreSQL 18 with:
- **3 live portals** (`Visitor`, `Worker v2`, `Admin & Supervisor`) sharing one Express 5 + Prisma 7 backend.
- **15/15 Figma 0:1 Visitor screen parity** across mobile and desktop viewports, with **16/16 exported Figma assets** integrated cleanly.
- **Non-destructive team coexistence:** all **11 original `main` core auth & guest backend files** (`auth.routes.ts`, `guest.routes.ts`, `auth.controller.ts`, `guest.controller.ts`, `authenticate.ts`, `authenticate-guest.ts`, `session.service.ts`, `guest-session.service.ts`, `google-oauth.ts`, `prisma.ts`, `express.d.ts`) and original Prisma auth/guest models remain **100% untouched**.

---

## 2. Current Updates & Progress (What Has Been Built)

### 2.1 Visitor Portal (`/` and `/visitor`)
- **Figma 0:1 Parity & Brand Assets:** All 15 Visitor screens (Welcome, Lobby, Attraction Details, Virtual Queue, My Tickets, My History, Profile, Auth) aligned on mobile and desktop. All 16 custom Figma assets (including the official SQP Park logo, unwatermarked Roll Glider hero photo, ride cards, and custom illustrations) are wired in `apps/web/public/assets/visitor/`.
- **Three Attractions Modeled:**
  - **SQP Express (Mini Train):** Paid POS QR + receipt OCR ticket activation, `08:00–17:00 WIB`, live 3-node virtual queue.
  - **Adventure Ropes (3-Activity Hub + Roll Glider):** Roll Glider POS QR ticketing + High Ropes & Canopy Walk info + Rain Safety gate/warning.
  - **Wall Climbing:** 1-Tap Free Virtual Pass for instant queue entry with zero cashier friction.
- **Persistent 48-Hour Guest Sessions & Google Ticket Migration:**
  - Fixed Guest session persistence in PostgreSQL (`48h` TTL) so refreshing or reopening the browser no longer loses tickets or queue slots.
  - **1-Tap Google Ticket Migration:** Guest tickets transfer automatically when a visitor signs in with Google.
  - **Clean Guest Masking:** UI displays `"Guest"` / `"Tamu"` instead of exposing raw token IDs.
  - **Bilingual Switcher:** Instant English (`EN`) / Indonesian (`ID`) toggle across Visitor screens.
- **Recent Visual Polish Fixes:**
  - Connected SVG 3-node dashed queue indicator (`B2N14` • `B2N15` • `YOU`) in [page.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/page.tsx).
  - Optically centered [back-arrow.svg](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/public/assets/visitor/back-arrow.svg).
  - Fixed overlapping ticket cards on **My Tickets** and **My History** with consistent `space-y-3.5` vertical spacing.

### 2.2 Worker Portal v2 (`/worker`)
- **Single-Ride Role Lock:** Each operator login is scoped to its assigned ride (`kevin.sqp` -> SQP Express, `raka.rope` -> Adventure Ropes, `sari.climb` -> Wall Climbing).
- **Hybrid POS Receipt OCR + Manual QR Issuance:** Workers can scan paper POS receipts or issue manual QR passes on the spot, guarded against duplicate receipt redemption.
- **Printable QR Pass Cards:** Instant printable pass view for visitors without smartphones.
- **Live Queue & Ride Status Controls:** One-tap Call Next Visitor, Confirm Boarding, `BUKA` / `JEDA` / `TUTUP` status switching, and direct incident escalation to Admin.
- **Built-In QA Ticket Simulator:** Lets staff and QA test receipt/QR flows end-to-end without live POS hardware.

### 2.3 Admin & Supervisor Portal (`/admin`)
- **6 Core Modules:**
  1. **Dashboard (`/admin`):** Park-wide live queue, active tickets, and ride status KPIs.
  2. **Attractions (`/admin/attractions/[attractionId]`):** Per-ride 5-tab console (Queue, Rules, History, Staff, Status).
  3. **Manual Tickets (`/admin/tickets`):** POS QR issuance and live visitor ticket verification/recovery.
  4. **Queue Board (`/admin/queues`):** Cross-ride live queue monitoring and manual overrides.
  5. **Accounts & Guests (`/admin/accounts`):** Staff account management + 48-hour persistent Guest session audit.
  6. **Reports & Incidents (`/admin/reports`):** Filterable date/ride logs, incident resolution, and UTF-8 CSV export.
- **Strict Session Isolation:** HTTP `403` enforcement separates Visitor, Worker, and Admin API routes.

### 2.4 Live Operational Policy Controls
1. **Time-Based vs. 24-Hour Ticketing Toggle (`__park-settings__`):**
   - By default enforces park operating hours (`08:00–17:00 / 18:00 WIB`).
   - Includes a 24-hour override toggle in PostgreSQL (`parkSettingsService.ts`) for testing and special events.
   - **Production Policy:** Must be restricted **strictly to Superadmin** in production (removed from general ride staff).
2. **Adventure Ropes Rain Safety (`__park-weather__`):**
   - Implements the Indonesian/English safety notice: *"Wahana Adventure Ropes tidak beroperasi saat hujan demi keamanan saat bermain."*
   - Currently enforces HTTP `409` blocking Roll Glider POS QR issuance and queue joins while rain mode is active.
   - **Status — Under SQP Management Review:** Management must finalize whether rain mode remains an **Option A: Active Operational Lock** (blocks QR & queue joins) or switches to **Option B: Advisory Safety Warning Only**.

---

## 3. What This Project IS vs. What It Is NOT

| Dimension | What It **IS** Today | What It Is **NOT** Today |
|---|---|---|
| **Architecture** | A working full-stack 3-portal prototype (`Next.js 16` + `Express 5` + `Prisma 7` + `PostgreSQL 18`). | Not a cloud-hardened, multi-instance production deployment. |
| **Auth & Accounts** | Real PostgreSQL staff/admin/guest sessions + OAuth backend endpoints + demo helpers for fast testing. | Not wired to live production `GOOGLE_CLIENT_ID` credentials; public demo account helpers are still visible. |
| **POS & Receipts** | Client-side Tesseract.js OCR + regex parser + Worker manual QR issuance with duplicate receipt checks in Postgres. | **Not connected to live Scientia Square Park POS / cashier servers.** Receipts cannot be verified against a real cashier source of truth. |
| **OCR / "VLM"** | Canvas downsampling + luminance preset matching + Tesseract.js WASM OCR + regex parsing. | **Not an in-browser VLM.** References to `SmolVLM-256M-Instruct` in legacy UI/helper code are labels only. |
| **Real-Time Queue** | Server-persisted queue state in PostgreSQL queried over HTTP polling. | **Not push-based** (no WebSockets / SSE stream yet). |
| **Operational Toggles** | Persisted in PostgreSQL (`RideOperationalConfig` singleton rows) for live demo/testing. | Not yet locked to a dedicated `SystemSetting` table or Superadmin-only RBAC tier. |

---

## 4. Can This Be Uploaded "As-Is" to a VPS?

### Short Answer
- **For a private staging / friend / stakeholder demo VPS:** **Yes**, once `.env` secrets are configured, `npm run build` is run, and traffic is routed through an HTTPS reverse proxy (or Cloudflare Tunnel).
- **For public park production traffic:** **NO — do NOT upload as-is.**

### Mandatory Pre-VPS Production Hardening Checklist
1. **Disable Demo Auth & Wire Live Google OAuth:**
   - Configure production `GOOGLE_CLIENT_ID` and authorized HTTPS redirect/origin URLs.
   - Remove or feature-flag the public Google Demo Account Chooser on `/` and the collapsible demo credentials panels in [WorkerLoginScreen.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/components/worker/WorkerLoginScreen.tsx) and [admin/login/page.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/admin/login/page.tsx).
2. **Restrict 24-Hour Ticketing Override to Superadmin:**
   - Remove the 24h override control from general Worker/Admin access and enforce a dedicated `SUPERADMIN` role check before production rollout.
3. **Rotate Exposed Default Passwords & Remove Sample Receipts:**
   - Default password `February22*` is committed in `.env.example` and [compose.yaml](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/compose.yaml). Rotate all DB/pgAdmin/staff passwords via server-only `.env` files.
   - Remove or anonymize real customer receipt photos in `apps/web/public/assets/receipts/` before public hosting.
4. **Lock Down CORS, Cookies & Rate Limiting:**
   - In [apps/api/src/app.ts](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/api/src/app.ts), `cors({ origin: process.env.FRONTEND_URL ? [process.env.FRONTEND_URL, true] : true })` currently allows arbitrary origins (`true`) — replace with a strict production origin allowlist.
   - Add API rate limiting (e.g., `express-rate-limit`) on auth, OCR, and ticket endpoints, and ensure session cookies use `Secure`, `HttpOnly`, and appropriate `SameSite` flags over HTTPS.
5. **Run Production Builds Behind TLS Reverse Proxy:**
   - Never run `next dev` (`npm run dev`) on a public VPS. Build with `npm run build` and run `next start` + compiled Express API behind Nginx or Caddy with automatic HTTPS, managed by PM2, systemd, or Docker restart policies.
6. **Strip Silent OCR Fallbacks:**
   - Ensure failed or unreadable receipt scans always surface an explicit retry/manual-entry state rather than falling back to hardcoded preset receipts.
7. **Automate PostgreSQL Migrations & Backups:**
   - Run `prisma migrate deploy` (not `db push`), enable daily `pg_dump` backups, and verify `PORT` / `API_INTERNAL_URL` routing between Next.js and Express.

---

## 5. Current Challenges, Technical Debt & Open Decisions

1. **Monolithic Visitor Component (`page.tsx`):**
   - [apps/web/src/app/page.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/page.tsx) remains a large single-file `"use client"` state machine (`useState<ActiveScreen>`) where browser back/forward navigation and deep links do not work natively. Splitting into Next.js App Router pages and feature components is recommended post-pilot.
2. **Singleton Settings Row Pattern (`parkSettingsService.ts`):**
   - `timeBasedTicketingEnabled` and `adventureRopesRainSuspended` are stored as special rows (`__park-settings__`, `__park-weather__`) inside `RideOperationalConfig` with an in-memory cache (`cachedTimeBasedTicketingEnabled`). This works on a single API process, but should move to a dedicated `SystemSetting` table (and shared cache/DB read) before horizontal scaling.
3. **Dual Prisma Data Layer Coexistence:**
   - To preserve 100% compatibility with the original `main` auth/guest tables, extended Worker/Admin/Ticket models live alongside them. Long-term, the team should unify or document clear ownership boundaries between both sets of tables.
4. **Client-Side OCR Limitations & Trust Model:**
   - Thermal receipt scanning depends on phone camera lighting and downloads Tesseract.js worker/WASM/language assets from a CDN at runtime by default (self-host those assets for park Wi-Fi reliability and strict CSP). Without live POS API integration, receipt validity ultimately relies on staff oversight or duplicate-receipt checks.
5. **HTTP Polling vs. Real-Time Push:**
   - Queue status updates rely on polling; under peak weekend park traffic, migrating live queue updates to Server-Sent Events (SSE) or WebSockets will reduce unnecessary API load.
6. **Unoptimized Asset Sizes:**
   - Several PNG assets under `apps/web/public/assets/` are multi-megabyte exports; converting them to optimized WebP/SVG or using `next/image` optimization will speed up mobile loads on cellular networks.
7. **Pending SQP Management Policy Decisions:**
   - **Adventure Ropes Rain Safety:** Active Operational Lock (Option A) vs. Advisory Warning Only (Option B).
   - **Superadmin Governance:** Confirming who holds Superadmin authority for the 24-hour ticketing override.

---

## 6. Repository Layout & Tech Stack

```text
sqp-project-production/
├── compose.yaml                                # Postgres 18 + pgAdmin
├── package.json                                # npm workspaces (dev, dev:web, dev:api, build, typecheck)
├── docs/
│   ├── POC_HANDOFF_GUIDE.md                    # This document
│   ├── BRANCH_CHANGES_Visitor_POC_0.md
│   ├── WORKER_AND_DB_DOCUMENTATION.md
│   └── WORKER_PORTAL_V2_RULES_AND_ARCHITECTURE_SPEC.md
└── apps/
    ├── api/                                    # Express 5 + TypeScript + Prisma 7 (port 4000)
    │   ├── prisma/schema.prisma                # Full auth, guest, attraction, ticket, queue, worker & admin schema
    │   └── src/
    │       ├── app.ts                          # Mounts /api/auth, /api/guest, /api/db, /api/worker, /api/admin, /api/health
    │       ├── routes/                         # Core (untouched) + db + worker + admin routes
    │       └── lib/                            # parkSettingsService, workerQueueService, workerOcrService, dbStore, etc.
    └── web/                                    # Next.js 16.4.5 (Turbopack) + React 19.3 + Tailwind v4 (port 3000)
        ├── next.config.ts                      # Rewrites /api/:path* -> localhost:4000/api/:path*; allowedDevOrigins
        ├── public/assets/{visitor,worker,receipts}/
        └── src/
            ├── app/
            │   ├── page.tsx & visitor/         # Visitor Portal
            │   ├── worker/                     # Worker Portal v2
            │   └── admin/                      # Admin & Supervisor Portal (Dashboard, Attractions, Tickets, Queues, Accounts, Reports)
            ├── components/{visitor,worker}/
            ├── data/visitorData.ts
            └── utils/{receiptVlmScanner.ts,receiptOcrPreprocess.ts,qrTicketCodec.ts}
```

---

## 7. Running Locally & Sharing Live Demos

```powershell
# 1. Start PostgreSQL 18
docker compose up -d postgres

# 2. Start both Web (port 3000) and API (port 4000)
npm run dev

# 3. Verify API + DB connectivity
# Open http://localhost:3000/api/health -> {"success":true,"database":"connected"}

# 4. Expose securely over HTTPS for mobile/friend testing (requires cloudflared)
cloudflared tunnel --url http://localhost:3000
```

> **Note:** On mobile devices, camera/OCR features require a **secure context (HTTPS)** — use a Cloudflare Tunnel URL rather than plain `http://<LAN-IP>:3000` when testing on iOS/Android phones.

### Demo Credentials (Testing Only — Remove Before Public Launch)
- **Visitor (`/`):** Continue as **Guest** (persists 48 hours) or test account `Kevcak` / `JamesW` (`sqp12345`).
- **Worker (`/worker`):** `kevin.sqp` (SQP Express), `raka.rope` (Adventure Ropes), `sari.climb` (Wall Climbing) — Password: `sqpstaff123`.
- **Admin (`/admin`):** `admin.sqp` — Password: `sqpadmin123`.

---

## 8. Preserved Technical Notes (Figma & Platform Quirks)

- **Figma Source (`VIRTUAL QUEUE (Copy)`):** Key `rUTtuPm7POuMInXJVxPl9t` (original `ckstn8mVOFNHWAU2rXqT1I`). Core nodes: Home `28:3584`, Attraction Details `93:32996` / `443:6687` / `453:6801`, Queue `38:2105` / `435:3469`, Use-Ticket Modal `288:7137`, My Tickets `392:103086`, My History `424:528`, Design Foundations `429:520`.
- **iOS Chrome Hydration Attribute:** Chrome for iOS injects `__gcrremoteframetoken` on `<html>` before React hydrates; `suppressHydrationWarning` on `<html>` and `<body>` in `layout.tsx` prevents false hydration warnings.
- **Windows SWC Binary Corruption:** If `next dev` throws `next-swc.win32-x64-msvc.node is not a valid Win32 application`, delete `node_modules/@next/swc-win32-x64-msvc` and reinstall `@next/swc-win32-x64-msvc@16.4.5`.
- **Google Fonts:** Loaded via `<link>` in `layout.tsx` rather than `next/font/google` so offline/sandboxed builds succeed cleanly.
