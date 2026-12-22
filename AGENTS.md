# SQP Park Virtual Queue — Project Guardrails

## 1. Protected `main` Baseline Files
- Never modify these 11 core backend baseline files unless explicitly instructed to refactor `main` core routes:
  - `apps/api/src/routes/auth.routes.ts`
  - `apps/api/src/routes/guest.routes.ts`
  - `apps/api/src/routes/attraction.routes.ts`
  - `apps/api/src/routes/staff.routes.ts`
  - `apps/api/src/routes/shift.routes.ts`
  - `apps/api/src/routes/queue-session.routes.ts`
  - `apps/api/src/routes/external-ticket.routes.ts`
  - `apps/api/src/routes/queue-pass.routes.ts`
  - `apps/api/src/routes/queue-entry.routes.ts`
  - `apps/api/src/lib/google-oauth.ts`
  - `apps/api/src/middleware/requireUser.ts`

## 2. Visitor Portal Rules
- **No Google OAuth in Visitor UI:** Per SQP IT Lead direction, do not add Google OAuth sign-in to Visitor UI; use 48-hour temporary random Guest accounts with animal-based display names/usernames (e.g. `Happy Capybara #482`, generated via `generateAnimalGuestIdentity` in `apps/api/src/lib/prismaDbStore.ts`) with direct `?claim=` QR onboarding and immediate Notifications + Camera permission prompts.
- **Hide Account Data & No Guest Logout UI:** Keep `Data Akun` (and its `account-data`, `edit-profile`, `change-password` sub-views) hidden non-destructively via `HIDE_ACCOUNT_DATA = true` in `apps/web/src/lib/featureFlags.ts`, and keep `Akhiri Sesi Tamu` / guest logout UI removed from `apps/web/src/app/page.tsx`.
- **Terminology & History:** Always use **`Redeemed`** (never `"Confirmed"` / `"Terkonfirmasi"`) on visitor tickets. Keep `My History` cards clickable to reopen full `Redeemed` ticket metadata (`usedAt`, `calledAt`, `joinedQueueAt`, `bundlingName`, and completed sub-activities).
- **Live Queue, Exact Position Strip, Strict CALLED Gate & Two-Way Sync:** Always serve live PostgreSQL queue counts and batch-based wait time estimates (`BUKA` live estimate, `JEDA` on hold, `TUTUP` closed). `queueNodes` (`buildLiveQueueWindow`) must show a real sliding window of up to 3 active queue entries ordered **Left = Back (Newest) → Right = Front (Calling / Gate)** with `"YOU"` at the visitor's exact position and its real queue number shown underneath (never fabricate predecessor ticket numbers). Pre-queue tickets use `queuePosition: "-"` and `queueNodes: ["YOU"]`; `updateAccountTicketAction` atomically assigns sequential `B-XXX` / `KR-XXX` / `RC-XXX` / `RG-XXX` / `A-XXX` numbers via `RideOperationalConfig.nextBatchSeq` inside `prisma.$transaction`, and active FIFO order is shared via `compareActiveQueueEntries` (`CALLED` before `QUEUED`, `calledAt` ASC, `createdAt` ASC, numeric ticket suffix ASC, `id` ASC). Visitor `Use Ticket` / `complete_sub_activity` enforces a strict `CALLED` gate (`409` while `QUEUED`); Worker `COMPLETE` automatically marks the linked `VisitorTicket` (or Adventure Ropes sub-course) as `Redeemed`; leaving queue (`leave_queue`) deletes active queue rows to avoid orphans. Re-joining a queue after `CALLED -> MISSED` must update `VisitorTicket.queuePosition` to the newly assigned queue number.
- **PWA Notifications, iOS 16.4+ Guide, Wake Lock & Android Back-Swipe Guard:** Use Service Worker Web Push (`apps/web/public/sw.js`, `manifest.webmanifest`, `apps/api/src/lib/webPushService.ts` auto-generating VAPID keys in `RideOperationalConfig`) for background turn-called alerts on Android Chrome and iOS 16.4+ Home-Screen PWAs. Keep camera permission decoupled from the Turn Alerts modal, show the guided iOS Home-Screen modal on regular iOS Safari tabs (never a fake success toast), acquire Screen Wake Lock while waiting in queue, and keep `overscroll-behavior-x: none` + `popstate` history guard so accidental Android left-swipes step back in-app or require double-swipe exit.
- **Refresh Navigation Persistence:** Authenticated visitor screen state (`activeScreen`, `selectedAttractionId`, `selectedTicketId`, `ticketsTab`, `selectedRopesSubActivity`, etc.) persists in `sessionStorage` + URL query (`?view=`, `?ticket=`, `?attraction=`, `?tab=`) so refreshing keeps visitors on their current view without interfering with `?claim=` / `?qr=` deep links.

## 3. Attractions & Feature Flags
- **Hide Wall Climbing Non-Destructively:** Keep `wall-climbing` hidden across Visitor, Worker, and Super Admin UI/lists via `HIDE_WALL_CLIMBING = true` / `isAttractionVisible(...)` (`apps/api/src/lib/featureFlags.ts` and `apps/web/src/lib/featureFlags.ts`); do not delete Wall Climbing records or schema support.
- **Adventure Ropes 3-Station Independent Queues & Adult/Child Split:** `Kiddy Rope` (`adventure-ropes:kiddy-rope`, `KR-XXX`), `Rope Course` (`adventure-ropes:rope-course`, `RC-XXX`), and `Roll Glider` (`adventure-ropes:roll-glider`, `RG-XXX`) run completely independent queues allowing simultaneous sub-queueing on one phone. `Kiddy Rope` defaults to `childCount` (marked unavailable when `childCount === 0 && adultCount > 0`), `Rope Course` defaults to `adultCount > 0 ? adultCount : totalParticipants`, and `Roll Glider` defaults to `totalParticipants` with a rider-count stepper on join. Workers can issue either `"Adventure Ropes"` (all 3 courses) or `"Roll Glider Only"` QR tickets, and completing `>= 1` course lets guests finish early.

## 4. Worker & Super Admin Anti-Fraud & Operations
- **Manual-Only Bundling & Sync:** Bundling tickets accept manual text input only (`Tanpa OCR`, blank POS receipt auto-generates `BNDL-XXXX`) and sync to Super Admin (`/admin/tickets`, `/admin/activities`, CSV exports).
- **Anti-Cheat Input Source Tracking:** Enforce server-side `creationSource` (`POS_OCR`, `POS_MANUAL`, `BUNDLING_MANUAL`, `ADMIN_MANUAL`) via one-time OCR verification in `apps/api/src/routes/worker/index.ts` and display it in Super Admin so manually typed receipts cannot spoof OCR scans.
- **Hardened Gemini VLM OCR + Pluggable Backup:** `apps/api/src/lib/workerOcrService.ts` uses Gemini Vision as primary (`GEMINI_API_KEY` sent via `x-goog-api-key` header, primary model via `GEMINI_OCR_MODEL` defaulting to `gemini-3.5-flash-lite`, secondary Gemini fallback via `GEMINI_OCR_FALLBACK_MODEL` defaulting to `gemini-3-flash-preview`) with 5 MB / MIME validation and `/api/worker/ocr` rate limiting (`40 req / 5 min`). Keep `OCR_FALLBACK_PROVIDER` (`tesseract` | `paddleocr` | `none`) and `PADDLE_OCR_ENDPOINT` pluggable.
- **Staff Password Policy:** Newly created staff (`POST /api/admin/staff`) default to `mustChangePassword: true` and must change their password on first Worker login; keep seeded demo accounts at `mustChangePassword: false`.
- **Multi-Ride Worker Switching, Mobile Side-Rail & Configurable Auto Clock-Out:** Workers can select their active ride at login (`selectedAttractionId`) and switch mid-shift via `POST /api/worker/auth/switch-ride` (logged as `UNREAD` `STAFF_LOGIN` / `STAFF_RIDE_SWITCH` alerts in Super Admin). Super Admin configures idle timeout minutes, WIB shift cutoff hours, and park-close enforcement via `/api/admin/settings/shift-policy`; `resolveStaffSessionDetailed` atomically revokes expired/idle sessions and emits `STAFF_AUTO_CLOCKOUT` `UNREAD` alerts (`POST /api/worker/auth/heartbeat` tracks real human interaction, never background GET polling). On mobile (`< md`), `WorkerSidebar` renders a compact sticky `68px` vertical left side-rail plus a slide-over drawer.
- **Worker Sign-Out & Auto-Reset:** Worker sign-out requires selecting a reason and emits an unread `STAFF_SIGNOUT` alert to Super Admin. Active `AVAILABLE` QR screens auto-confirm with a checkmark and return to new-ticket creation when `AVAILABLE -> CLAIMED` is detected.

## 5. API Security & Headers
- **`/api/db/*` Auth & Caller Scoping:** `apps/api/src/routes/db/accounts.routes.ts` and `tickets.routes.ts` must enforce `requireVisitorAuth` (`apps/api/src/middleware/requireVisitorAuth.ts`) and scope reads/mutations strictly to `req.visitorAccountId` (never return `listAccounts()`, never honor foreign `accountId` query/body parameters, keep `action === "switch"` disabled at `403`, and force `bypassPassword: false`). `worker-qr.routes.ts` must enforce `requireStaffAuth` (`GET` scoped to `req.staff.assignedAttractionId`) and `requireQrCapableStaff` (`POST`).
- **Atomic Claim & Redemption:** Keep `claimWorkerQrToAccount` and `updateAccountTicketAction` (`use_ticket`) in `apps/api/src/lib/prismaDbStore.ts` using conditional `updateMany` inside `prisma.$transaction` so concurrent requests cannot double-claim or double-redeem.
- **Security Headers & Cache Isolation:** Preserve `poweredByHeader: false`, security headers (`Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy` with dev-only `'unsafe-eval'`), and `Cache-Control: private, no-store, no-cache, must-revalidate` across `apps/web/next.config.mjs`, `apps/web/src/app/api/[...path]/route.ts`, and `apps/api/src/app.ts`.

## 6. Git, Shell & Local Environment
- Keep changes local; **do not** run `git commit` or `git push` unless the user explicitly verifies and requests it.
- Do not start Cloudflare Tunnel (`cloudflared`) unless the user asks for it.
- On Linux, if `package-lock.json` was generated on Windows and Turbopack hangs on `@tailwindcss/oxide-wasm32-wasi`, install `@tailwindcss/oxide-linux-x64-gnu` with `--no-save --no-package-lock`.
- Note Windows PowerShell 5.1 does not support `&&` / `||` chaining — use `;` and check `$LASTEXITCODE`.

## 7. Agent Handoff
- New agents: read `docs/AGENT_HANDOFF_SQP_STAGING_FIXES.md` first (setup, completed work, pending plan in `docs/PENDING_PLAN_BATCHING_OCR_TICKET_TIMESTAMP.md`).
