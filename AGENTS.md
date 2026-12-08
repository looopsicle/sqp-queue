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
- **No Google OAuth in Visitor UI:** Per SQP IT Lead direction, do not add Google OAuth sign-in to Visitor UI; use 48-hour temporary random Guest accounts (`Tamu #XXXX`, editable in Profile) with direct `?claim=` QR onboarding and immediate Notifications + Camera permission prompts.
- **Terminology & History:** Always use **`Redeemed`** (never `"Confirmed"` / `"Terkonfirmasi"`) on visitor tickets. Keep `My History` cards clickable to reopen full `Redeemed` ticket metadata (`usedAt`, `calledAt`, `joinedQueueAt`, `bundlingName`, and completed sub-activities).
- **Live Queue & Wait Estimates:** Always serve live PostgreSQL queue counts and batch-based wait time estimates (`BUKA` live estimate, `JEDA` on hold, `TUTUP` closed). Re-joining a queue after `CALLED -> MISSED` must update `VisitorTicket.queuePosition` to the newly assigned queue number.

## 3. Attractions & Feature Flags
- **Hide Wall Climbing Non-Destructively:** Keep `wall-climbing` hidden across Visitor, Worker, and Super Admin UI/lists via `HIDE_WALL_CLIMBING = true` / `isAttractionVisible(...)` (`apps/api/src/lib/featureFlags.ts` and `apps/web/src/lib/featureFlags.ts`); do not delete Wall Climbing records or schema support.
- **Adventure Ropes 3-Course Independence:** `Kiddy Rope`, `Rope Course`, and `Roll Glider` track completion independently (`completedSubActivitiesJson`); completing any course must not disable the others, and guests who complete `>= 1` course can finish early without completing `Roll Glider`.

## 4. Worker & Super Admin Anti-Fraud & Operations
- **Manual-Only Bundling & Sync:** Bundling tickets accept manual text input only (`Tanpa OCR`, blank POS receipt auto-generates `BNDL-XXXX`) and sync to Super Admin (`/admin/tickets`, `/admin/activities`, CSV exports).
- **Anti-Cheat Input Source Tracking:** Enforce server-side `creationSource` (`POS_OCR`, `POS_MANUAL`, `BUNDLING_MANUAL`, `ADMIN_MANUAL`) via one-time OCR verification in `apps/api/src/routes/worker/index.ts` and display it in Super Admin so manually typed receipts cannot spoof OCR scans.
- **Staff Password Policy:** Newly created staff (`POST /api/admin/staff`) default to `mustChangePassword: true` and must change their password on first Worker login; keep seeded demo accounts at `mustChangePassword: false`.
- **Worker Sign-Out & Auto-Reset:** Worker sign-out requires selecting a reason and emits an unread `STAFF_SIGNOUT` alert to Super Admin. Active `AVAILABLE` QR screens auto-confirm with a checkmark and return to new-ticket creation when `AVAILABLE -> CLAIMED` is detected.

## 5. Git, Shell & Local Environment
- Keep changes local; **do not** run `git commit` or `git push` unless the user explicitly verifies and requests it.
- Do not start Cloudflare Tunnel (`cloudflared`) unless the user asks for it.
- Note Windows PowerShell 5.1 does not support `&&` / `||` chaining — use `;` and check `$LASTEXITCODE`.
