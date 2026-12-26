# SQP Queue — Batching, Adventure Ropes OCR, Ticket Card & Worker Timestamp Plan

## Goal Description
Address all four issues reported after live testing on branch `SQP-Pilot-Staging`, with **zero Prisma schema DDL migrations** and **no edits to the 11 protected `main` baseline files**:

1. **Daily Strict-FIFO Batching (`B{batch}N{seq}`) on SQP Express & Daily Reset on Adventure Ropes**
   - SQP Express resets to `B1N01` every new WIB calendar day (`Asia/Jakarta`).
   - Strict FIFO (zero skipping/line-jumping): Batch 1 fills seats up to `activeBatchCapacity` (`B1N01`, `B1N02`, …). When the next joining group does not fit the remaining seats in the current batch, close that batch and start the next batch at `B{batch+1}N01`.
   - Adventure Ropes keeps simple sequential `KR-001`, `RC-001`, `RG-001` counters, resetting to `001` each new WIB day.
2. **Adventure Ropes Gemini OCR Whitelist & Mixed-Receipt Filtering**
   - Recognize **only** Adventure Ropes ride items from mixed POS receipts (ignoring bubble guns, toys, food/drinks, merch, plain park admission without Roll Glider, promos, and tax):
     - **Tiket Roll Glider** — Weekday `Rp35.000` / Weekend & Peak `Rp50.000`
     - **Bundling Tiket Masuk SQP & Roll Glider** — Weekday `Rp70.000` / Weekend & Peak `Rp130.000`
     - **Tambahan Tiket Rope Course** — Weekday `Rp25.000` / Weekend & Peak `Rp40.000`
   - Combine detected Adventure Ropes items into **1 single QR ticket** with separate `rollGliderCount` and `ropeCourseCount` eligibility (plus `ignoredItems` shown to the worker for transparency).
3. **Visitor In-Queue Ticket Card Refinement (Picture 2)**
   - Match the uploaded reference screenshot closely:
     - Top lime pill (`20 min wait | 20 in queue`) tucked cleanly behind the rounded forest-green ticket body.
     - Centered `Your Position` + large sunshine-yellow queue code (`B2N10`).
     - Left-aligned `Estimated Boarding Time` + bold yellow `HH:MM` (actual calculated clock time in WIB, e.g. `16:10`), followed by `Please arrive 10 minutes before boarding`.
     - Italic bottom metadata row: `{N} Members` (left) and `You joined queue at 15.00` (right).
     - Centered yellow `Redeem this ticket before boarding` above the dashed perforation with crisp semicircular side cutouts.
4. **Worker Joined-Queue & QR Timestamps**
   - Add a **Masuk Antrean** column in `WorkerMonitoringView` showing WIB clock time + elapsed wait (`15:00 WIB · 12 mnt lalu`).
   - Show issued and claimed WIB timestamps on each row in `WorkerQrListView`.

---

## User Review Required

> [!IMPORTANT]
> **How Combined Adventure Ropes Receipts Map to `KR` / `RC` / `RG`:**
> - Receipts with **Roll Glider** (or **Bundling SQP & Roll Glider**) and **0** `Tambahan Tiket Rope Course` create a ticket with `rollGliderCount > 0`, `ropeCourseCount = 0` (`ropesScope = "roll-glider-only"` — only `RG` is unlocked).
> - Receipts with **both** Roll Glider **and** `Tambahan Tiket Rope Course` create **1 combined QR ticket** unlocking `RG` (`rollGliderCount` riders) and `RC` (`ropeCourseCount` riders) independently (and `KR` if `childCount > 0`).
> - Receipts containing **only** non-ride items (e.g. only Bubble Gun) are rejected with `UNREADABLE` so workers cannot accidentally issue a ride QR for merchandise.

---

## Proposed Changes

### 1. Shared Types & Daily Batch Helpers
#### [MODIFY] [dbTypes.ts (API)](file:///home/bondry/.gemini/antigravity/scratch/sqp-queue/apps/api/src/data/dbTypes.ts) & [dbTypes.ts (Web)](file:///home/bondry/.gemini/antigravity/scratch/sqp-queue/apps/web/src/data/dbTypes.ts)
- Extend `WorkerOcrResult` / `WorkerOcrResponse` with optional fields:
  - `rollGliderCount?: number | undefined;`
  - `ropeCourseCount?: number | undefined;`
  - `bundlingDetected?: boolean | undefined;`
  - `ignoredItems?: string[] | undefined;`
- Extend `VisitorTicket` (API + Web `visitorData.ts`) with optional `rollGliderCount?: number | undefined` and `ropeCourseCount?: number | undefined` (and `estimatedBoardingClock?: string | undefined` for the `16:10` clock display).

#### [MODIFY] [workerRules.ts](file:///home/bondry/.gemini/antigravity/scratch/sqp-queue/apps/api/src/lib/workerRules.ts)
- Add `getWibDateKey(now?: Date): string` returning `"YYYY-MM-DD"` in `Asia/Jakarta` (`UTC+7`).
- Add `formatQueueCodeFromBatch(batchNumber: number, ticketSeq: number): string` → `` `B${batchNumber}N${String(ticketSeq).padStart(2, "0")}` `` (e.g., `B1N01`, `B2N10`).
- Add `parseBatchTicketNumber(ticketNumber: string): { batch: number; seq: number } | null` so `parseQueueTicketSeq` and `compareActiveQueueEntries` sort `B1N01 < B1N02 < B2N01 < B2N10` deterministically (and still handle `KR-001`, `RC-001`, `RG-001`, `A-001`!).
- Add `computeEstimatedBoardingClockWib(waitMinutes: number, now?: Date): string` returning `"HH:mm"` (e.g., `16:10`).

---

### 2. Daily Strict-FIFO Batching (`B{batch}N{seq}`) & Daily Reset
#### [MODIFY] [workerQueueService.ts](file:///home/bondry/.gemini/antigravity/scratch/sqp-queue/apps/api/src/lib/workerQueueService.ts)
- Update `compareActiveQueueEntries`: compare `batch` ascending, then `seq` ascending when both entries match `B{batch}N{seq}`; otherwise compare numeric suffix ascending.
- Store daily batch state in `RideOperationalConfig` (`__batch-state__:<stationId>`) as JSON:
  ```ts
  interface DailyStationBatchState {
    dateKey: string;      // "YYYY-MM-DD" in WIB
    currentBatch: number; // starts at 1 every new WIB day
    batchSeatsUsed: number;
    batchSeq: number;     // resets to 0 on new day and new batch (SQP Express)
  }
  ```
- Export `allocateNextQueueTicketNumber(tx, { stationId, partySize, batchCapacity, now })`:
  - **SQP Express (`"sqp-express"`):**
    - Load `DailyStationBatchState` from `RideOperationalConfig` (`__batch-state__:sqp-express`).
    - If missing or `dateKey !== getWibDateKey(now)`, reset to `{ dateKey, currentBatch: 1, batchSeatsUsed: 0, batchSeq: 0 }`.
    - Strict FIFO (no skipping): if `batchSeq > 0 && batchSeatsUsed + partySize > batchCapacity`, advance to `{ currentBatch: state.currentBatch + 1, batchSeatsUsed: 0, batchSeq: 0 }`.
    - Increment `batchSeq += 1` and `batchSeatsUsed += partySize`.
    - Persist updated JSON and return `{ ticketNumber: "B{currentBatch}N{01}", batchCode: "Batch {currentBatch}" }`.
  - **Adventure Ropes (`KR` / `RC` / `RG`) & Wall Climbing (`A`):**
    - Reset `batchSeq` to `0` whenever `dateKey !== getWibDateKey(now)`.
    - Increment `batchSeq += 1` and return `{ ticketNumber: "{prefix}-{001}", batchCode: "Batch 001" }` (or `"Slot 001"` for Wall Climbing).
- Update `getRideQueueSnapshot` fallback `activeBatchCode` to `"B1N01"` for SQP Express and `"{prefix}-001"` for Adventure Ropes.

#### [MODIFY] [prismaDbStore.ts](file:///home/bondry/.gemini/antigravity/scratch/sqp-queue/apps/api/src/lib/prismaDbStore.ts)
- Update `updateAccountTicketAction` (`isJoining`) to call `allocateNextQueueTicketNumber(tx, ...)` inside `prisma.$transaction` using `visitMode.activeBatchCapacity`.
- Update `enrichTicketsWithQueueCallState` to compute `estimatedBoardingTime` dynamically as `computeEstimatedBoardingClockWib(waitMinutes)` for active `in_queue` tickets (while keeping `calledAt` / `"NOW"` display when `CALLED`).
- Support `rollGliderCount` / `ropeCourseCount` metadata stored safely in `WorkerQrTicket.bundlingName` or `includesJson` (no schema change needed) so `getSubCourseDefaults` uses the exact scanned counts when present (`roll-glider` defaults to `rollGliderCount`, `rope-course` defaults to `ropeCourseCount`).

---

### 3. Adventure Ropes Mixed POS Receipt OCR Whitelist
#### [MODIFY] [workerOcrService.ts](file:///home/bondry/.gemini/antigravity/scratch/sqp-queue/apps/api/src/lib/workerOcrService.ts)
- Expand `GEMINI_RECEIPT_RESPONSE_SCHEMA` with:
  - `rollGliderCount: INTEGER (nullable)`
  - `ropeCourseCount: INTEGER (nullable)`
  - `bundlingDetected: BOOLEAN (nullable)`
  - `ignoredItems: ARRAY<STRING> (nullable)`
- Update the Gemini Vision prompt with the exact Adventure Ropes whitelist & pricing table:
  - **Tiket Roll Glider** — Weekday `Rp35.000`, Weekend/Public Holiday/Peak `Rp50.000`
  - **Bundling Tiket Masuk SQP & Roll Glider** — Weekday `Rp70.000`, Weekend/Public Holiday/Peak `Rp130.000`
  - **Tambahan Tiket Rope Course** — Weekday `Rp25.000`, Weekend/Public Holiday/Peak `Rp40.000`
  - Explicitly instruct Gemini:
    - IGNORE bubble guns, toys, souvenirs, drinks, food, snacks, parking, tax, promos, and standalone park entry tickets without Roll Glider. List ignored item names in `ignoredItems`.
    - Do NOT add ignored item quantities to `adultCount`, `childCount`, or `totalQuantity`.
    - Count `rollGliderCount` (Roll Glider + Bundling SQP & Roll Glider) and `ropeCourseCount` (Tambahan Tiket Rope Course) separately, and set `totalQuantity = Math.max(rollGliderCount, ropeCourseCount)` (or sum only unique riders if not an add-on — explicitly instruct that *Tambahan Tiket Rope Course* is an add-on riding course, while storing both `rollGliderCount` and `ropeCourseCount` accurately).
    - If **zero** Adventure Ropes items appear on a receipt scanned in the Adventure Ropes portal (e.g., only Bubble Gun), set `readable = false` with an explicit Indonesian reason.
- Update `parseStrictReceiptText` (Tesseract/PaddleOCR fallback) to recognize the same 3 Adventure Ropes line-item patterns and filter out non-ride lines (e.g. `BUBBLE`, `MINUM`, `SNACK`, `AIR`, `MAKAN`, `MERCH`, `SOUVENIR`).
- Pass `rollGliderCount`, `ropeCourseCount`, `bundlingDetected`, and `ignoredItems` through `validateExtractedReceiptForRide`.

#### [MODIFY] [WorkerScanReceiptView.tsx](file:///home/bondry/.gemini/antigravity/scratch/sqp-queue/apps/web/src/components/worker/WorkerScanReceiptView.tsx) & [worker/page.tsx](file:///home/bondry/.gemini/antigravity/scratch/sqp-queue/apps/web/src/app/worker/page.tsx)
- When OCR succeeds on Adventure Ropes, display a clean summary chip showing:
  - `Roll Glider: {rollGliderCount}` (and `Bundling SQP` badge if detected)
  - `Rope Course: {ropeCourseCount}` (if `> 0`)
  - Muted note listing `Diabaikan (non-wahana): {ignoredItems.join(", ")}` whenever `ignoredItems.length > 0`.
- When loading OCR results into `WorkerCreateQrForm`, automatically set `ropesActivityScope` to `"roll-glider-only"` if `ropeCourseCount === 0`, or `"all-three"` if `ropeCourseCount > 0`.

---

### 4. Visitor Ticket Card Refinement (Picture 2)
#### [MODIFY] [page.tsx](file:///home/bondry/.gemini/antigravity/scratch/sqp-queue/apps/web/src/app/page.tsx)
Refine the `isInQueue` ticket card inside `renderTicketQueueScreen` to match the 2nd uploaded screenshot verbatim:
- **Top lime pill (`#A8C943`)**: rounded-t-[28px], generous top padding (`pt-3 pb-7`), displaying `{liveTicketWait} min wait | {liveInQueue} in queue` (or `Called Now!` / `Paused` / `Closed` when applicable).
- **Green ticket body (`#4D8B45`)**: overlaps upward cleanly (`-mt-4 rounded-t-[28px] px-7 pt-7 pb-5`) so the lime corners curve neatly behind the dark green edges just like Picture 2.
- Inside the body when `isInQueue`:
  1. Centered `Your Position` (`text-[21px] font-semibold text-white`).
  2. Large centered sunshine-yellow queue code (`text-[48px] font-extrabold text-[#F2C94C] tracking-wide leading-tight`, e.g. `B2N10` / `KR-001`).
  3. Left-aligned `Estimated Boarding Time` (`text-[15.5px] font-semibold text-white mt-5`).
  4. Left-aligned bold yellow boarding clock (`text-[28px] font-extrabold text-[#F2C94C] leading-tight mt-0.5`, e.g. `16:10`, or `Now!` when `CALLED`).
  5. Left-aligned `Please arrive 10 minutes before boarding` (`text-[13px] text-white/90 mt-1.5`).
  6. Italic metadata row (`mt-6 flex items-center justify-between gap-2 italic text-[14px] text-white/95`): `{tkt.membersLabel}` on the left, `You joined queue at {tkt.joinedQueueAt}` on the right.
  7. Centered sunshine-yellow `Redeem this ticket before boarding` (`mt-6 text-center text-[#F2C94C] text-[13.5px] font-medium`).
- Keep the crisp dashed perforation row with true transparent semicircular side cutouts and the strict `CALLED`-gated action button underneath.

---

### 5. Worker Joined-Queue & QR Timestamps
#### [MODIFY] [WorkerMonitoringView.tsx](file:///home/bondry/.gemini/antigravity/scratch/sqp-queue/apps/web/src/components/worker/WorkerMonitoringView.tsx)
- Add a **`Masuk Antrean`** column to the queue table showing:
  - WIB clock time formatted `HH:mm WIB` (from `entry.createdAt`)
  - Live elapsed wait label computed cleanly (`< 1 mnt lalu`, `12 mnt lalu`, `1 jam 5 mnt lalu`), updating every time the 4s poll refreshes.
  - Optional `Dipanggil {HH:mm}` subtle sub-label when `entry.calledAt` is set.
#### [MODIFY] [WorkerQrListView.tsx](file:///home/bondry/.gemini/antigravity/scratch/sqp-queue/apps/web/src/components/worker/WorkerQrListView.tsx)
- Show WIB timestamp of when each QR was **issued** (`Dibuat: HH:mm WIB`) and, when `qr.claimedAt` exists, when it was **claimed** (`Diklaim: HH:mm WIB`).

---

## Verification Plan

### Automated Tests
1. Run `npm run typecheck && npm run build` inside `apps/api` and `apps/web` (`next build --webpack`).
2. Run a Node integration test script against live PostgreSQL (cleaning up all test rows and restoring `RideOperationalConfig` in `finally`) asserting:
   - **SQP Express daily FIFO batching:** with capacity `10`, group of `4` → `B1N01`, group of `4` → `B1N02` (8/10 seats used), group of `5` (does not fit remaining `2` seats) → **`B2N01`** (strict FIFO, zero skipping!), next group of `2` → `B2N02`.
   - **Daily WIB rollover:** changing stored `dateKey` to yesterday resets next SQP Express ticket to `B1N01` and Adventure Ropes to `KR-001` / `RC-001` / `RG-001`.
   - **Adventure Ropes OCR parsing:** `parseStrictReceiptText` on a mixed text receipt containing `BUBBLE GUN`, `ROLL GLIDER WEEKEND 2 x Rp 50.000`, and `TAMBAHAN TIKET ROPE COURSE 1 x Rp 40.000` extracts `rollGliderCount: 2`, `ropeCourseCount: 1`, and ignores `BUBBLE GUN`; a `BUBBLE GUN`-only receipt returns `UNREADABLE`.
   - **Live Gemini OCR check** (using `GEMINI_API_KEY` from `apps/api/.env`) on `receipt-adventure-ropes.jpeg` confirming `ok: true`, `rollGliderCount: 2`, `ropeCourseCount: 0`.

### Manual Verification
- Restart `apps/api`, `apps/web`, and Cloudflare tunnel once approved & built so you can visually check Picture 2 ticket card alignment, `B1N01`/`B2N01` batch progression, Adventure Ropes mixed-receipt OCR scan, and the new `Masuk Antrean` timestamp column in `/worker`.
