# SQP Virtual Queue — Security Audit Remediation, Gemini VLM OCR Upgrade & Visitor UI Notes

**Branch:** `SQP-Pilot-Staging`  
**Date:** 2026-12-17  
**Scope:** Backend API (`@app/api`), Frontend (`@app/web`), and Hostinger deployment readiness.

---

## 1. Hardened Gemini VLM OCR + Pluggable Backup Provider

Upgraded the Worker POS receipt OCR pipeline (`POST /api/worker/ocr`) for reliability, configurable model selection, and backup OCR extensibility:

- **Configurable Gemini Vision Primary (`apps/api/src/lib/workerOcrService.ts`):**
  - Model is configurable via `GEMINI_OCR_MODEL` (defaults to `gemini-3.5-flash-lite`), with optional secondary Gemini fallback via `GEMINI_OCR_FALLBACK_MODEL` (defaults to `gemini-3-flash-preview`; set to `none` to disable).
  - Sends `GEMINI_API_KEY` via the `x-goog-api-key` HTTP header instead of a URL query parameter.
  - Enforces a strict `responseSchema` (`GEMINI_RECEIPT_RESPONSE_SCHEMA`) and updated prompt for Indonesian and English SQP thermal POS receipts (`Order Number` / `No. Struk`, `Order Ref`, `Dewasa`/`Anak` split, multi-line quantity summation, ignoring promo/tax lines).
  - Validates uploaded receipt data URLs via `validateReceiptImageDataUrl` (allowed MIME types: `image/jpeg`, `image/png`, `image/webp`, `image/heic`, `image/heif`; max decoded payload size: **5 MB**).
- **Pluggable Backup Provider (`OCR_FALLBACK_PROVIDER`):**
  - Supports `"tesseract"` (default), `"paddleocr"`, or `"none"`.
  - When set to `"paddleocr"`, `callPaddleOcrBackup` forwards the validated receipt image to `PADDLE_OCR_ENDPOINT` (with optional Bearer auth via `PADDLE_OCR_API_KEY`) and validates extracted text through `parseStrictReceiptText` + `validateExtractedReceiptForRide` (`engine: "paddle-ocr"`).
  - Shared `validateParsedReceiptTextForRide` unifies strict validation for both `paddle-ocr` and `tesseract-local`.
- **Rate Limiting & UI Feedback:**
  - Added `workerOcrRateLimiter` (**40 requests / 5 minutes**) on `/api/worker/ocr` in `apps/api/src/app.ts`.
  - Updated `apps/api/src/data/dbTypes.ts`, `apps/web/src/data/dbTypes.ts`, and `apps/web/src/components/worker/WorkerScanReceiptView.tsx` to support `"paddle-ocr"`, display the active OCR engine label (`Gemini Vision`, `PaddleOCR`, or `Tesseract Lokal`), and surface HTTP error messages cleanly.
- **Environment Template (`apps/api/.env.example`):**
  ```env
  GEMINI_API_KEY=""
  GEMINI_OCR_MODEL="gemini-3.5-flash-lite"
  GEMINI_OCR_FALLBACK_MODEL="gemini-3-flash-preview"
  OCR_FALLBACK_PROVIDER="tesseract" # options: tesseract | paddleocr | none
  PADDLE_OCR_ENDPOINT=""            # e.g. http://127.0.0.1:8866/ocr
  PADDLE_OCR_API_KEY=""
  ```

---

## 2. Security Audit Remediation (`/api/db/*` Auth, IDOR, Atomicity & Headers)

Addressed the findings from the `sqp.pradita.site` security audits:

### 2.1 Visitor & Staff Auth Guards on `/api/db/*`
- **New Middleware (`apps/api/src/middleware/requireVisitorAuth.ts`):**
  - `resolveVisitorSessionFromRequest` and `requireVisitorAuth` validate `sqp_visitor_user_session` (`UserSession`) and `sqp_guest_session` (`GuestSession`) HTTP-only cookies against PostgreSQL and return `401` when missing, expired, or revoked.
- **`apps/api/src/routes/db/accounts.routes.ts`:**
  - `GET /` and `PATCH /` require `requireVisitorAuth` and scope strictly to `req.visitorAccountId` (ignoring any client-supplied `accountId`).
  - Removed `listAccounts()` from all responses so callers only receive their own account.
  - Disabled `action === "switch"` (`403`) and forced `bypassPassword: false` on `action === "login"`.
- **`apps/api/src/routes/db/tickets.routes.ts`:**
  - Mounted `requireVisitorAuth` across all routes (`GET`, `POST`, `PATCH`), removed the hardcoded `"acc-kevcak"` fallback and client `accountId` override, and removed `listAccounts()` / `listWorkerQrTicketsWithPng()` from responses.
- **`apps/api/src/routes/db/visitor-session.routes.ts`:**
  - Removed `listNonGuestAccounts()` from all responses, removed the unauthenticated `GET ?accountId=` fallback, and removed the passwordless `POST /google` `accountId` bypass (`403` unless a valid Google OAuth `idToken` is verified).
- **`apps/api/src/routes/db/worker-qr.routes.ts`:**
  - Mounted `requireStaffAuth` across all routes (`GET` filtered to `req.staff.assignedAttractionId`) and `requireQrCapableStaff` on `POST /` with cross-ride rejection (`403`).

### 2.2 Atomic Ticket Claim & Redemption (`NV-01`)
- **`apps/api/src/lib/prismaDbStore.ts`:**
  - `claimWorkerQrToAccount` uses conditional `tx.workerQrTicket.updateMany({ where: { id: qr.id, status: "AVAILABLE" }, ... })` inside `prisma.$transaction`, returning `409` if `count !== 1`.
  - `updateAccountTicketAction` (`use_ticket`) transitions `visitorTicket` (`queueStatus: "in_queue"` → `"used"`) and completes `workerQueueEntry` atomically inside `prisma.$transaction`, returning `409` if already redeemed or no longer queued.

### 2.3 Security Headers, Cache Isolation & Rate Limiting (`EXT-01`–`EXT-06`, `NV-03`)
- **`apps/web/next.config.mjs`:**
  - Set `poweredByHeader: false` (removes `X-Powered-By: Next.js`).
  - Added security headers on `/(.*)`: `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), geolocation=(), microphone=(), payment=()`, and `Content-Security-Policy` (including `'frame-ancestors 'none'`, `'wasm-unsafe-eval'` for Tesseract WASM, and dev-only `'unsafe-eval'` when `NODE_ENV !== "production"`).
  - Added `Cache-Control: private, no-store, no-cache, must-revalidate` on `/api/(.*)`.
- **`apps/api/src/app.ts` & `apps/web/src/app/api/[...path]/route.ts`:**
  - Set `contentSecurityPolicy: false` in Helmet on Express so CSP is not duplicated on API JSON responses.
  - Enforced `Cache-Control: private, no-store, no-cache, must-revalidate` on `/api` responses and in the Next.js API catch-all proxy.
  - Added `visitorMutationRateLimiter` to `/api/db/accounts`.
- **External DNS Note (`EXT-05`):** Configure `CAA`, `SPF`, and `DMARC` DNS records in your Hostinger/domain DNS panel outside the repository.

---

## 3. Visitor Portal UI Simplification

- **`apps/web/src/lib/featureFlags.ts`:** Added `export const HIDE_ACCOUNT_DATA = true;` to hide **Data Akun** and its sub-views (`account-data`, `edit-profile`, `change-password`) non-destructively.
- **`apps/web/src/app/page.tsx`:**
  - Guarded the **Data Akun** menu card and sub-views with `!HIDE_ACCOUNT_DATA`.
  - Removed the **Akhiri Sesi Tamu** / **Keluar Akun** buttons, `showLogoutModal` state, `handleLogoutConfirm` handler, and Logout Confirmation modal; updated the desktop header guest pill to open the Profile view.

---

## 4. Hostinger Deployment & Verification Checklist

1. **Required `.env` Configuration on Hostinger KVM VPS:**
   - Root `.env`: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`
   - `apps/api/.env`:
     - `NODE_ENV=production`
     - `COOKIE_SECURE=true`
     - `FRONTEND_URL="https://yourdomain.com"`
     - `DATABASE_URL="postgresql://postgres:<STRONG_PASSWORD>@localhost:5432/sqp_queue?schema=public"`
     - `GEMINI_API_KEY="<YOUR_GEMINI_KEY>"`
     - `GEMINI_OCR_MODEL="gemini-3.5-flash-lite"`
     - `GEMINI_OCR_FALLBACK_MODEL="gemini-3-flash-preview"`
     - `OCR_FALLBACK_PROVIDER="tesseract"` (or `"paddleocr"` with `PADDLE_OCR_ENDPOINT`)
2. **Linux Native Tailwind Oxide Binary:**
   - Because `package-lock.json` was originally generated on Windows, installing on Linux may fall back to `@tailwindcss/oxide-wasm32-wasi` and cause Turbopack builds to hang. If that occurs on Ubuntu/Linux, install the native binary:
     ```bash
     npm install --no-save --no-package-lock --prefix apps/web @tailwindcss/oxide-linux-x64-gnu@4.3.4
     ```
3. **Database & Build Commands:**
   ```bash
   npm install
   cd apps/api && npx prisma generate --config prisma7.config.ts && npx prisma migrate deploy --config prisma7.config.ts && npm run build
   cd ../web && npm run typecheck && npm run build
   ```
4. **Verification:**
   - `@app/api` `npm run typecheck` and `npm run build` passed.
   - `@app/web` `npm run typecheck` passed.
   - Unauthenticated `GET /api/db/accounts`, `GET /api/db/tickets`, `GET /api/db/worker-qr`, `POST /api/db/tickets`, and `POST /api/db/worker-qr` return `401`; `POST /api/db/accounts` (`action: "switch"`) returns `403`.
   - Creating a guest session (`POST /api/db/visitor-session/guest` -> `201`) scopes `GET /api/db/accounts` strictly to the caller's single guest account with `Cache-Control: private, no-store, no-cache, must-revalidate`.
