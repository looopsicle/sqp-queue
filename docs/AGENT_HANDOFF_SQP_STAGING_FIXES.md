# Agent Handoff — Branch `SQP-STAGING-FIXES`

> **Latest Handoff & Changelog (2026-12-25):** See [AGENT_HANDOFF_SQP_VPS_AND_DEMO_2026_12_25.md](./AGENT_HANDOFF_SQP_VPS_AND_DEMO_2026_12_25.md) for the live SumoPod VPS (`https://sqp.pradita.site`), OpenRouter `qwen/qwen3.7-flash` OCR setup, rate-limit fix, mobile UI polish, and Tuesday demo checklist.

Written 2026-12-22 for the next Antigravity agent (user is moving to a new machine). Read this file, then `AGENTS.md` (project guardrails), then `docs/PENDING_PLAN_BATCHING_OCR_TICKET_TIMESTAMP.md`.

## 1. Hard Rules (from `AGENTS.md` + user)
- **Never touch `main` / `origin/main`.** Work only on `SQP-STAGING-FIXES` (branched from `SQP-Pilot-Staging`).
- Never modify the 11 protected baseline files listed in `AGENTS.md` §1, and never edit `apps/api/prisma/schema.prisma` (Hostinger runs `prisma generate && tsc`, **no migrations**). Persist new state in existing tables (e.g. `RideOperationalConfig` singleton rows keyed `__something__`).
- Do not `git commit`/`git push` unless the user asks. Do not start `cloudflared` unless asked.
- Never print `GEMINI_API_KEY`. `apps/api/.env` is git-ignored; recreate it on the new machine (see §3).
- Git identity must be `Onggggggo <roquenttt@gmail.com>` (repo-local config). GitHub account `Onggggggo` has write access to `looopsicle/sqp-queue`.
- `apps/api/tsconfig.json` uses `exactOptionalPropertyTypes` + `noUncheckedIndexedAccess`: optional props need `| undefined`.
- Frontend builds with `next build --webpack` (Hostinger lacks GLIBC_2.29 for SWC native). Run `npm run typecheck` inside `apps/api` and `apps/web` separately (not from the root).
- UI language is Indonesian for worker/admin, bilingual (ID/EN) for visitor.

## 2. Stack
Monorepo: `apps/api` (Express 5 + Prisma 7 + PostgreSQL), `apps/web` (Next.js 16.5.2, React 19, Tailwind 4). Visitor portal = `/`, Worker = `/worker`, Super Admin = `/admin`. The web app proxies `/api/*` to the API via `apps/web/src/app/api/[...path]/route.ts` (`API_INTERNAL_URL`).

## 3. Local Setup on a New Machine
1. `git clone https://github.com/looopsicle/sqp-queue.git && git checkout SQP-STAGING-FIXES`; set repo-local `user.name=Onggggggo`, `user.email=roquenttt@gmail.com`; `gh auth login` as `Onggggggo`.
2. `npm install` at the root. If Turbopack hangs on Linux (Windows-generated lockfile): `npm install --no-save --no-package-lock --prefix apps/web @tailwindcss/oxide-linux-x64-gnu@4.3.4`.
3. Postgres: `docker compose up -d` (service `sqp-queue-postgres`, `postgres:18-alpine`). Ports 5432/5433 were taken on the old host, so `.env` used `POSTGRES_PORT=5434`; pick a free port.
4. `apps/api/.env` (not committed): `DATABASE_URL`, `GEMINI_API_KEY` (ask the user), `GEMINI_OCR_MODEL="gemini-3.5-flash-lite"`, `GEMINI_OCR_FALLBACK_MODEL="gemini-3-flash-preview"`, `OCR_FALLBACK_PROVIDER="tesseract"`. VAPID keys are auto-generated into the DB; optionally set `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT`.
5. `cd apps/api && npx prisma migrate deploy --config prisma7.config.ts && npm run db:seed` (seeds `kevin.sqp`, `raka.rope` / `sqpstaff123`, `admin.sqp` / `sqpadmin123`).
6. Run: `cd apps/api && PORT=4000 npm run dev`; `cd apps/web && API_INTERNAL_URL=http://localhost:4000 PORT=3001 npm run dev` (3000 was used by grafana). `next dev` auto-rewrites `apps/web/AGENTS.md`; run `git checkout -- apps/web/AGENTS.md` before committing.
7. Verify: `cd apps/api && npm run typecheck && npm run build`; `cd apps/web && npm run typecheck && npm run build`.
8. Hostinger zips (excluded: `node_modules`, `.next`, `dist`, `src/generated`, `.env*` except `.env.example`, `public/qr_codes`, `*.tsbuildinfo`, `*.log`): `sqp-frontend-hostinger.zip` from `apps/web`, `sqp-backend-hostinger.zip` from `apps/api`.

## 4. What This Branch Contains (done & verified)
Build + typecheck pass for both apps; a live-Postgres integration run printed `ALL_6_PART_INTEGRATION_TESTS_PASSED`.
1. **Queue numbering/order**: atomic `nextBatchSeq` numbering inside `prisma.$transaction`; shared FIFO comparator `compareActiveQueueEntries`; strip order Left=Back(newest) → Right=Front(gate) via `buildLiveQueueWindow`; pre-queue `queuePosition` is `"-"`.
2. **Worker multi-ride + shifts**: ride chosen at login, `POST /api/worker/auth/switch-ride`, `POST /api/worker/auth/heartbeat` (real interactions only, never poll GETs), Super Admin-configurable idle timeout / WIB shift cutoffs / park-close (`/api/admin/settings/shift-policy`, row `__park-shift-policy__`), auto clock-out emitting `STAFF_AUTO_CLOCKOUT`; admin alerts for `STAFF_LOGIN`, `STAFF_RIDE_SWITCH`, `STAFF_SIGNOUT`, `STAFF_AUTO_CLOCKOUT`.
3. **Notifications**: `apps/api/src/lib/webPushService.ts` (VAPID auto-generated in `__vapid-keys__`, subscriptions in `__push-sub__:<accountId>`), `apps/web/public/sw.js` + `manifest.webmanifest`, `visitorCallAlert.ts` (platform detection, SW `showNotification`, Wake Lock), iOS 16.4+ Add-to-Home-Screen guide modal, camera permission only requested in the QR scanner.
4. **Strict gates**: visitor `use_ticket`/`complete_sub_activity` return 409 unless the queue entry is `CALLED`; worker `COMPLETE` auto-marks the visitor ticket Redeemed; `leave_queue` deletes active rows.
5. **Adventure Ropes**: 3 independent stations `adventure-ropes:kiddy-rope|rope-course|roll-glider` (`KR/RC/RG-xxx`), simultaneous sub-queues, adult/child defaults + rider stepper, worker QR scope `all-three` vs `roll-glider-only` (`activityName: "Adventure Ropes"` vs `"Roll Glider Only"`), 3-tab station switcher in worker monitoring.
6. **Worker mobile**: 68px left side-rail + native `<dialog>` drawer (`WorkerSidebar.tsx`).
7. **Visitor Android back-swipe guard** (popstate history stack, double-swipe-to-exit toast, `overscroll-behavior-x: none`).

## 5. NOT DONE — Next Work (approved after a /grill-me session)
Full spec: `docs/PENDING_PLAN_BATCHING_OCR_TICKET_TIMESTAMP.md` (the plan was approved in principle; user must say proceed before coding). Decisions made in the interview:
- **SQP Express numbering `B{batch}N{seq}`** (e.g. `B2N10`): resets to `B1N01` every WIB day; strict FIFO — if a group doesn't fit remaining seats in the current batch, open next batch at `B{n+1}N01` (no skipping/line-jumping). Batch capacity = `resolveEffectiveRideVisitMode(...).activeBatchCapacity`. Keep `compareActiveQueueEntries` / `parseQueueTicketSeq` correct for the new format.
- **Adventure Ropes numbering stays simple** `KR-001`/`RC-001`/`RG-001`, reset daily (WIB). Not `B{n}N{n}`.
- **Gemini OCR must recognize only Adventure Ropes rides** on mixed POS receipts (ignore bubble guns, toys, food, merch). Whitelist: *Tiket Roll Glider* (weekday Rp35.000 / weekend-holiday-peak Rp50.000), *Bundling Tiket Masuk SQP & Roll Glider* (Rp70.000 / Rp130.000), *Tambahan Tiket Rope Course* (Rp25.000 / Rp40.000). Sum detected items into **one combined QR** with separate `rollGliderCount` / `ropeCourseCount`; list `ignoredItems`; reject receipts with zero ride items. Touch `workerOcrService.ts` (Gemini prompt + schema + text fallback parser) and `WorkerScanReceiptView.tsx`. Sample receipts: `apps/web/public/assets/receipts/*.jpeg`.
- **Visitor in-queue ticket card** must match the user's reference ("Picture 2"): lime top pill `20 min wait | 20 in queue` tucked behind a rounded green body; centered `Your Position` + big yellow code; left-aligned `Estimated Boarding Time` + yellow `HH:MM` clock; `Please arrive 10 minutes before boarding`; italic row `N Members` / `You joined queue at HH.mm`; yellow `Redeem this ticket before boarding`; dashed perforation with side cutouts. Code: `renderTicketQueueScreen` in `apps/web/src/app/page.tsx`.
- **Worker timestamps**: add a `Masuk Antrean` column in `WorkerMonitoringView.tsx` (WIB `HH:mm` + elapsed e.g. `12 mnt lalu`, from `entry.createdAt`); show issued/claimed times in `WorkerQrListView.tsx`.
- Also pending from earlier: user paused "hide the extra Scan QR UI" — ask which elements before changing anything.

## 6. Verification Checklist for New Work
Typecheck + build both apps; write a DB integration script (create account/QR/tickets, assert numbering `B1N01`→`B2N01` rollover, daily reset by faking the stored `dateKey`, OCR parser unit cases, then clean up rows in `finally` and restore touched `RideOperationalConfig` rows); rebuild and audit both Hostinger zips; confirm no protected files or `schema.prisma` changed (`git status`).
