# Worker Portal v2 — Finalized Rules & Architecture Specification

**Status:** Draft for User Review (Pre-Implementation)  
**Target Branch:** `Visitor_Worker_QR`  
**Design Source of Truth:** Figma `VIRTUAL-QUEUE--Copy-` (`zkUDq6hh3T4U8Re1eptifH`), Page `4:3` (`Staff/Petugas`)

---

## 1. Document Overview & Design Source of Truth

This specification defines the complete upgrade of the `/worker` Staff Portal from the current POC QR generator into the full, role-locked **Staff/Petugas** portal aligned with Figma page `4:3` (`Staff/Petugas`), backed by **Docker PostgreSQL + Prisma ORM** instead of the local JSON store (`apps/api/src/lib/dbStore.ts`).

### Summary of Scope

- **Full Figma `4:3` Staff Portal Parity** across all 3 SQP rides (`SQP Express`, `Adventure Rope / Roll Glider`, `Wall Climbing`).
- **Role-Locked Ride Access** enforced both on the frontend and server-side (`401` / `403`).
- **Docker PostgreSQL + Prisma Migration** using the existing `compose.yaml` (`postgres:18-alpine` on port `5432`, `pgadmin4` on port `5050`) with idempotent database seeding while keeping `apps/web` and `apps/api` running locally via `npm run dev` for fast hot-reload.
- **Strict Operational & Integrity Rules**:
  - Same-day QR expiry at park close (`17:00 WIB` Mon–Fri, `18:00 WIB` Sat–Sun, zero evening grace period).
  - Configurable max participant cap per POS receipt supporting both Option 1 (`per-ride`: `10` SQP Express / `6` Roll Glider) and Option 4 (`flat-group`: `20` across both rides) via shared backend config.
  - Unbiased Hybrid **Scan Struk (OCR)** pipeline (Gemini Flash Vision with automatic strict local Tesseract.js fallback) that genuinely triggers `Hasil scan Gagal` on unreadable, cross-ride, or duplicate receipts.
  - Live `BUKA` / `JEDA` / `TUTUP` queue synchronization between `/worker` and the Visitor portal (`/`), mandatory `Alasan Edit` audit logging, visual-only `Pemeriksaan`, and `PENDING_SUPERVISOR` `Catat Kendala` reporting.

### Complete Figma `4:3` (`Staff/Petugas`) Node Mapping

| Module / Domain | Ride / Context | Figma Frame / Screen Name | Node ID |
| :--- | :--- | :--- | :--- |
| **Authentication** | All Rides | `LOGIN` | `193:2` |
| **Authentication** | All Rides | `Popup / Keluar dari Staff Portal?` | `193:4881` |
| **Beranda** | SQP Express | `Beranda/Homepage/Kereta` | `193:2793` |
| **Beranda** | Adventure Rope | `Beranda/Homepage/Adventyre` | `193:2858` |
| **Beranda** | Wall Climbing | `Beranda/Homepage/WallClimbing` | `193:2923` |
| **Scan Struk OCR** | SQP Express | `Buat QR SCAN Ticket Kereta` | `649:324` |
| **Scan Struk OCR** | SQP Express | `Hasil scan` (Success) | `649:519` |
| **Scan Struk OCR** | SQP Express | `Hasil scan Gagal` (Failure) | `649:729` |
| **Scan Struk OCR** | Adventure Rope | `Buat QR SCAN adventure` | `649:951` |
| **Scan Struk OCR** | Adventure Rope | `Hasil scan` (Success) | `649:1066` |
| **Scan Struk OCR** | Adventure Rope | `Hasil scan Gagal` (Failure) | `649:1170` |
| **Buat Tiket & QR** | SQP Express | `Buat Ticket Kereta` | `193:2988` |
| **Buat Tiket & QR** | Adventure Rope | `Buat Ticket adventure rope` | `193:3050` |
| **Buat Tiket & QR** | SQP Express | `QRCODE TICKET KERETA` | `193:3170` |
| **Buat Tiket & QR** | Adventure Rope | `QRCODE ADVENTURE ROPES` | `193:3568` |
| **Buat Tiket & QR** | SQP Express | `Popup / Cetak QR SQP Express` | `193:4931` |
| **Buat Tiket & QR** | Adventure Rope | `Popup / Cetak QR Adventure Rope` | `193:5277` |
| **Cari & Edit Tiket** | SQP Express | `Cari & Edit Tiket pengjung kereta` | `193:4769` |
| **Cari & Edit Tiket** | Adventure Rope | `Cari & Edit Tiket Visitor adventure rpe` | `193:4825` |
| **Cari & Edit Tiket** | Both QR Rides | `Pop Up Alasan Edit` | `193:6011` |
| **Cari & Edit Tiket** | Both QR Rides | `Popup / Perubahan disimpan` | `193:4924` |
| **Monitoring Antrean** | SQP Express | `Monitoring Antrian Kereta` | `193:3974` |
| **Monitoring Antrean** | Adventure Rope | `Monitoring Antrean Adventure rope` | `193:4239` |
| **Monitoring Antrean** | Wall Climbing | `Monitoring Antrean Wall Climbing` | `193:4504` |
| **Monitoring Controls** | All Rides | `Popup / Buka antrean?` | `193:4890` |
| **Monitoring Controls** | All Rides | `Popup / Jeda antrean?` | `193:4899` / `649:35` |
| **Monitoring Controls** | All Rides | `Popup / Tutup antrean?` | `193:4908` |
| **Pemeriksaan** | SQP Express | `Pemeriksaan visitor Kereta` | `193:4054` |
| **Pemeriksaan** | Adventure Rope | `Pemeriksaan Pengunjung Advenutr rope` | `193:4319` |
| **Pemeriksaan** | Wall Climbing | `Pemeriksaan Pengunjung wall clibming` | `193:4584` |
| **Catat Kendala** | SQP Express | `Catat Kendala Tiket Kereta` | `193:4116` |
| **Catat Kendala** | Adventure Rope | `Catat Kendala Tiket Adventure rope` | `193:4381` |
| **Catat Kendala** | Wall Climbing | `Catat Kendala Tiket wall` | `193:4646` |
| **Catat Kendala** | All Rides | `Popup / Kendala dicatat` | `193:4917` |
| **Riwayat & Laporan** | SQP Express | `Riwayat & Laporan Kereta` | `193:4175` |
| **Riwayat & Laporan** | Adventure Rope | `Riwayat & Laporan aventure rope` | `193:4440` |
| **Riwayat & Laporan** | Wall Climbing | `Riwayat & Laporan Wall climbing` | `193:4705` |

---

## 2. Finalized Worker Business & Security Rules

### Rule 1 — Strict Role-Locked Ride Access

1. Every staff account is bound to **exactly one** ride (`sqp-express`, `adventure-ropes`, or `wall-climbing`). There is no ride switcher in `WorkerSidebar` and no client override parameter is trusted by the backend.
2. When logged in as an `sqp-express` handler, the worker can only view, create, edit, monitor, inspect, or log incidents for **SQP Express** — and likewise for `adventure-ropes` and `wall-climbing`.
3. Server-side authorization is mandatory on every `/api/worker/*` route:
   - Missing, invalid, expired, or revoked staff session cookie returns **`401 Unauthorized`**.
   - Any attempt to supply or mutate a different `attractionId`, receipt, QR ticket, or queue session outside the authenticated staff member's assigned ride returns **`403 Forbidden`**.

### Rule 2 — Ride-Specific Navigation & Activity Scope

| Assigned Ride | `attractionId` | Visible Sidebar Menu Tabs | POS QR Issuance / Scan Struk / Edit Scope |
| :--- | :--- | :--- | :--- |
| **SQP Express** | `sqp-express` | `Beranda`, `Buat Tiket`, `Monitoring`, `Pemeriksaan`, `Riwayat` (5 tabs) | Strictly **SQP Express** only |
| **Adventure Rope** | `adventure-ropes` | `Beranda`, `Buat Tiket`, `Monitoring`, `Pemeriksaan`, `Riwayat` (5 tabs) | Strictly **Roll Glider** only (`Rope Course` & `Kiddy Rope` off-canvas Figma variants are out of scope per `193:3050`) |
| **Wall Climbing** | `wall-climbing` | `Beranda`, `Monitoring`, `Pemeriksaan`, `Riwayat` (4 tabs — **`Buat Tiket` hidden completely**) | **Disabled / Disallowed** — Free Pass via Visitor app only; any worker QR creation, OCR issuance, or edit request returns **`403 Forbidden`** |

### Rule 3 — Staff Authentication & Sessions

1. Opening `/worker` without an active session displays the Figma `LOGIN` screen (`193:2` — `Masuk sebagai Petugas`).
2. Credentials authenticate against PostgreSQL `StaffAccount` (scrypt/argon2/bcrypt hashed passwords). Upon success, the API sets an `HttpOnly`, `SameSite=Lax`, signed/opaque session cookie backed by `StaffSession` in PostgreSQL.
3. Three single-ride accounts are seeded automatically for testing:
   - **SQP Express Handler** (`sqp-express`)
   - **Adventure Rope / Roll Glider Handler** (`adventure-ropes`)
   - **Wall Climbing Handler** (`wall-climbing`)
4. To preserve easy POC/QA testing alongside the clean Figma `193:2` layout, the login card includes a **subtle collapsible "Demo Accounts"** helper disclosure showing the 3 seeded usernames/passwords and one-click fill buttons.
5. Clicking `Keluar Akun` opens the `Popup / Keluar dari Staff Portal?` (`193:4881`) confirmation modal; confirming revokes the server-side `StaffSession`, clears the cookie, and returns to `LOGIN`.

### Rule 4 — Strict Same-Day QR Expiry (`Asia/Jakarta` WIB)

1. All times are evaluated against the **`Asia/Jakarta` (WIB, UTC+7)** timezone calendar date and wall clock.
2. Cutoff schedule matching SQP operational hours:
   - **Weekdays (Monday–Friday):** Tickets/QRs expire strictly at **17:00 WIB** on the date of issue.
   - **Weekends (Saturday–Sunday):** Tickets/QRs expire strictly at **18:00 WIB** on the date of issue.
3. **No evening testing grace period:** Once the weekday `17:00 WIB` or weekend `18:00 WIB` cutoff has passed (or on any subsequent calendar day):
   - Unclaimed `AVAILABLE` Worker QR tickets and unused claimed tickets automatically evaluate and transition to status `EXPIRED`.
   - Visitor QR claim (`?claim=`, camera scan, manual entry) rejects `EXPIRED` QRs with an explicit same-day park-close expiry message.
   - Visitor queue join rejects `EXPIRED` tickets.
   - Worker `Cari & Edit Tiket` blocks edits on `EXPIRED` tickets (`409 Conflict` / read-only banner).
   - Worker `Buat Tiket` rejects issuing new same-day POS QR tickets after park close (`400 Bad Request` / informative UI notice).

### Rule 5 — Configurable Max Participant Cap per POS Receipt (Option 1 + Option 4 Viable)

Both Option 1 (`per-ride` ride-capacity caps) and Option 4 (`flat-group` school/group cap) must remain viable without code edits:

| Cap Mode (`WORKER_CAP_MODE`) | SQP Express Max / Receipt | Roll Glider Max / Receipt | Env Override Variables |
| :--- | :--- | :--- | :--- |
| **`per-ride`** *(Default — Option 1)* | **10 total participants** | **6 total participants** | `MAX_PARTICIPANTS_SQP_EXPRESS=10`, `MAX_PARTICIPANTS_ROLL_GLIDER=6` |
| **`flat-group`** *(Viable Alternate — Option 4)* | **20 total participants** | **20 total participants** | `WORKER_CAP_MODE=flat-group`, `MAX_PARTICIPANTS_GROUP_CAP=20` |

**Enforcement Contract:**
1. A single backend helper (`resolveMaxParticipantsCap(attractionId)`) computes the active limit from `WORKER_CAP_MODE` / env (with optional PostgreSQL `RideOperationalConfig.maxParticipantsCap` override).
2. `GET /api/worker/config` exposes the active mode and numeric cap for the authenticated worker's ride so the UI steppers dynamically clamp `+` at the exact backend limit and display `Maks. <cap> peserta per struk`.
3. Minimum total participants remains **`>= 1`** (`adultCount >= 0`, `childCount >= 0`, `adultCount + childCount` within `1..cap`).
4. Both `POST /api/worker/qr` (Create) and `PATCH /api/worker/qr/:id` (Cari & Edit) reject any payload exceeding the active cap with `400 Bad Request`.

### Rule 6 — Unbiased Hybrid `Scan Struk` (OCR) Pipeline

1. On rides with `Buat Tiket` (`SQP Express` and `Adventure Rope / Roll Glider`), the tab opens on the **Scan Struk** camera/photo screen (`649:324` / `649:951`) first, with:
   - One-click **Input Manual** switch to `Buat Ticket Kereta` (`193:2988`) / `Buat Ticket adventure rope` (`193:3050`), and a `Kembali Scan` toggle (`649:945` / `649:1309`) to return to OCR.
   - **Live Camera Viewfinder** (`getUserMedia` + `Ambil Foto`), **Upload Image** (`Gunakan Foto`), and **Batalkan Scan** controls.
2. **Backend Hybrid OCR Endpoint (`POST /api/worker/ocr`)**:
   - **Primary (`GEMINI_API_KEY` set in `apps/api/.env`):** Calls **Gemini Flash Vision** (multimodal structured JSON extraction) to extract `merchant`, `kiosk`, `attractionMatch`, `orderNumber`, `orderRef`, `timestamp`, `quantity`, `totalAmount`, and explicit readability `confidence` / `warnings`.
   - **Automatic Fallback (no `GEMINI_API_KEY`, network failure, or `429` quota limit):** Runs **strict unbiased local Tesseract.js OCR** on a preprocessed image (canvas grayscale + contrast normalization + adaptive thresholding in browser/worker) and parses only verified regex matches without inventing defaults.
3. **Elimination of Current Biases in `apps/web/src/utils/receiptVlmScanner.ts`**:
   - **Remove** the 4 hardcoded perceptual-luminance sample shortcuts (`KNOWN_RECEIPT_SIGNATURES`) from the normal scan path.
   - **Remove** defaulting unknown kiosks/rides to `sqp-express`.
   - **Remove** fabricating fallback `Order Number` (`"SQP261102103019"`), `Order Ref`, `qty = 3`, and hardcoded `0.994` confidence when OCR fails.
   - Keep an explicit, clearly labeled opt-in **"Test Sample Receipt"** dev/demo control for offline testing instead of mixing sample presets silently into live scans.
4. **Genuine Failure & `Hasil scan Gagal` (`649:729` / `649:1170`) Triggers**:
   - Blur/unreadable photo where `Order Number` or participant quantity cannot be extracted reliably.
   - Receipt belongs to a **different ride** than the logged-in worker's role (e.g., an Adventure Rope receipt scanned inside the SQP Express portal -> cross-ride error).
   - Extracted `Order Number` / POS receipt number has **already been issued** for that ride in PostgreSQL (duplicate check).
   - In all failure cases, display Figma's `Hasil scan Gagal` state with clear diagnostic reason, **`Scan Ulang`**, and **`Input Manual`** actions.

### Rule 7 — `Cari & Edit Tiket` + Mandatory `Alasan Edit` Audit Log

1. Accessible via the **`Cari / Edit Tiket`** action (`193:3048` / `644:32`) on `Buat Tiket`, rendering `Cari & Edit Tiket pengjung kereta` (`193:4769`) or `Cari & Edit Tiket Visitor adventure rpe` (`193:4825`).
2. Lookup searches strictly within the worker's locked `attractionId` by `posReceiptNumber` (or `claimCode`).
3. **Edit Eligibility:**
   - **Allowed:** `AVAILABLE` (unclaimed QR) and `CLAIMED` (not yet `used` and not `EXPIRED`).
   - **Blocked:** `USED` or `EXPIRED` tickets display a locked status banner and disable editing (returning `409 Conflict` server-side); staff must use `Catat Kendala` instead.
4. **Cap & Live Sync:** Editing `adultCount` / `childCount` enforces Rule 5 (`1..maxParticipantsCap`). If the QR is `CLAIMED`, saving updates both `WorkerQrTicket` and the linked `VisitorTicket` (`guestSummaryHome`, `guestSummaryMyTickets`, `membersLabel`, `includesJson`) atomically inside a Prisma transaction so the Visitor's screen updates live.
5. **Mandatory Reason Modal (`Pop Up Alasan Edit` `193:6011`):** Clicking `Simpan Perubahan` opens `Pop Up Alasan Edit` requiring both:
   - Structured reason category (e.g., `Salah input jumlah peserta`, `Koreksi struk POS`, `Penyesuaian rombongan`).
   - Free-text staff note (`>= 5` characters).
6. Submitting writes an immutable row to `WorkerTicketEditLog` and `WorkerActivityLog` in PostgreSQL and displays `Popup / Perubahan disimpan` (`193:4924`).

### Rule 8 — `Monitoring Antrean`, Visual `Pemeriksaan`, `Catat Kendala`, & `Riwayat & Laporan`

1. **Operational Status (`BUKA` / `JEDA` / `TUTUP`) Live Sync:**
   - Persisted per ride in PostgreSQL (`RideOperationalConfig.operationalStatus`).
   - Changing status on `/worker` requires confirmation via Figma popups: `Popup / Buka antrean?` (`193:4890`), `Popup / Jeda antrean?` (`193:4899` / `649:35`), or `Popup / Tutup antrean?` (`193:4908`).
   - Reflects immediately in the Visitor portal (`/`):
     - **`BUKA`**: Visitors can claim tickets and join the virtual queue normally.
     - **`JEDA`**: Visitors cannot join *new* queue turns (join button disabled with clear `"Antrean Sedang Dijeda"` notice); visitors already in the queue keep their existing turn/position.
     - **`TUTUP`**: Visitors cannot join *new* queue turns (`"Antrean Ditutup"`); existing in-queue visitors keep their place per SOP.
2. **Automatic Queue Turn Progression & Demo Trigger:**
   - A server-side batch progression scheduler checks active `BUKA` rides at a configurable interval (e.g., `QUEUE_BATCH_INTERVAL_SECONDS`) and advances batches (`QUEUED` -> `CALLED` -> `COMPLETED` / `MISSED`) automatically.
   - `Monitoring Antrean` includes a subtle dev/demo **`Simulasikan Giliran Berikutnya`** trigger so staff/testers can advance a batch immediately during live demos without violating the Figma automated-queue model.
3. **Purely Visual `Pemeriksaan Pengunjung` (`193:4054` / `193:4319` / `193:4584`):**
   - Renders the 4-point visual verification checklist (`01 Status tiket sudah USED`, `02 Wahana/aktivitas sesuai lokasi`, `03 Jumlah dan nama peserta sesuai`, `04 Giliran, batch, atau sesi sudah dipanggil`).
   - **No "Validasi / Approve" action button** when valid — staff simply admit the visitor by visually verifying the Visitor's `Use Ticket` confirmation screen.
   - Includes a direct `Catat Kendala` shortcut (`193:4113`) when a mismatch is spotted.
4. **Incident Logging — `Catat Kendala` (`193:4116` / `193:4381` / `193:4646`):**
   - Captures POS receipt / ticket reference, incident type (`Jumlah peserta tidak sesuai`, `Tiket sudah USED digunakan ulang`, `Wahana tidak sesuai`, `Struk rusak / tidak terbaca`, etc.), and mandatory staff notes.
   - Persists to `WorkerIncidentReport` in PostgreSQL with status **`PENDING_SUPERVISOR`** and appends an audit entry to `WorkerActivityLog`.
   - **Rule:** Submitting an incident **never** automatically resets or re-enables a `USED` ticket (`Jangan aktifkan ulang tiket USED tanpa proses resmi`).
   - Displays `Popup / Kendala dicatat` (`193:4917`) on success.
5. **Reporting — `Riwayat & Laporan` (`193:4175` / `193:4440` / `193:4705`):**
   - Scoped strictly to the authenticated worker's locked ride.
   - Displays all QR issuances, claims, edits (with `Alasan Edit` diff), operational status transitions (`BUKA`/`JEDA`/`TUTUP`), queue batch events (`CALLED`/`COMPLETED`/`MISSED`), and `PENDING_SUPERVISOR` incident reports.
   - Supports live **search** (receipt/claim code/note), **status filter** (`ALL`, `AVAILABLE`, `CLAIMED`, `USED`, `EXPIRED`, `EDITED`, `INCIDENT`, `COMPLETED`, `MISSED`), and **date filter** (`Hari ini` / date range).

---

## 3. Docker PostgreSQL + Prisma Architecture & Schema Plan

### Local + Docker Runtime Model

- **Containers (existing `compose.yaml`):**
  - `sqp-queue-postgres` (`postgres:18-alpine`, port `5432`, DB `sqp_queue`)
  - `sqp-queue-pgadmin` (`dpage/pgadmin4:latest`, port `5050`)
- **App Processes (local Node.js for fast HMR & DX):**
  - `npm run dev` (runs `@app/api` on `:4000` and `@app/web` on `:3000`, with `/api/:path*` rewritten via `apps/web/next.config.ts`).
- **Migration Goal:** Replace all runtime reads/writes in `apps/api/src/lib/dbStore.ts` (file-based `.data/sqp-database.json`) with Prisma Client queries against Docker PostgreSQL (`apps/api/src/lib/prisma.ts`), using `prisma migrate dev` + an idempotent seed script (`apps/api/prisma/seed.ts`).

### Existing vs. Proposed Prisma Schema Additions (`apps/api/prisma/schema.prisma`)

Existing models in `apps/api/prisma/schema.prisma` already cover core v1 tables (`User`, `OAuthAccount`, `GuestSession`, `Attraction`, `ExternalTicket`, `QueuePass`, `QueueSession`, `QueueEntry`, `QueueEntryAttempt`, `QueueOccupancy`, `StaffProfile`, `StaffShift`, `ShiftAssignment`, `QueueOperationLog`, `Notification`, `PushSubscription`) plus POC models (`Account`, `WorkerQrTicket`, `VisitorTicket`).

To support Worker Portal v2 cleanly with Visitor parity intact, add/update the following models in `apps/api/prisma/schema.prisma`:

| Model | Purpose | Key Fields |
| :--- | :--- | :--- |
| **`StaffAccount`** *(new)* | Authenticated single-ride worker credentials | `id`, `username` (`@unique`), `email` (`@unique`), `fullName`, `employeeCode` (`@unique`), `passwordHash`, `assignedAttractionId` (`sqp-express` \| `adventure-ropes` \| `wall-climbing`), `avatarUrl`, `isActive`, `sessions` |
| **`StaffSession`** *(new)* | HTTP-only cookie backing store | `id`, `staffAccountId`, `tokenHash` (`@unique`), `expiresAt`, `revokedAt?`, `createdAt` |
| **`RideOperationalConfig`** *(new)* | Per-ride live status (`BUKA`\|`JEDA`\|`TUTUP`), active batch/slot, & cap overrides | `id` (`attractionId` PK), `displayName`, `operationalStatus` (`BUKA` \| `JEDA` \| `TUTUP`), `capModeOverride?`, `maxParticipantsCap?`, `activeBatchCode`, `updatedByStaffId?`, `updatedAt` |
| **`WorkerQrTicket`** *(update existing)* | Same-day expiry + `EXPIRED` status | Add `expiresAt DateTime` (`@db.Timestamptz(6)`), document `status` values (`AVAILABLE \| CLAIMED \| EXPIRED`), add relation to `editLogs` and `incidents` |
| **`VisitorTicket`** *(update existing)* | Same-day expiry + live sync | Add `expiresAt DateTime?` (`@db.Timestamptz(6)`), optional link `workerQrTicketId?`, `usedDateText` |
| **`WorkerTicketEditLog`** *(new)* | Immutable audit trail for `Cari & Edit Tiket` | `id`, `workerQrTicketId`, `attractionId`, `staffAccountId`, `posReceiptNumber`, `previousAdults`, `previousChildren`, `newAdults`, `newChildren`, `reasonCategory`, `reasonNote`, `createdAt` |
| **`WorkerIncidentReport`** *(new)* | `Catat Kendala` escalation records | `id`, `attractionId`, `staffAccountId`, `workerQrTicketId?`, `referenceNumber`, `incidentType`, `staffNotes`, `status` (`PENDING_SUPERVISOR` default), `createdAt`, `resolvedAt?` |
| **`WorkerActivityLog`** *(new)* | Unified feed for `Riwayat & Laporan` | `id`, `attractionId`, `staffAccountId?`, `category` (`QR_ISSUED` \| `QR_CLAIMED` \| `TICKET_EDITED` \| `QUEUE_STATUS` \| `BATCH_EVENT` \| `INCIDENT`), `referenceCode`, `summary`, `statusBadge`, `metadataJson?`, `createdAt` |

### Idempotent Seed Plan (`apps/api/prisma/seed.ts`)

1. **Seed 3 Single-Ride `StaffAccount` Records** (with hashed passwords):
   - `kevin.sqp` -> assigned `sqp-express`
   - `raka.rope` -> assigned `adventure-ropes`
   - `sari.climb` -> assigned `wall-climbing`
2. **Seed 3 `RideOperationalConfig` Records** (`sqp-express`, `adventure-ropes`, `wall-climbing` initialized to `BUKA` with active batch codes `B-012`, `R-008`, `A-017`).
3. **Seed Visitor POC Baseline** (`Account`: `acc-kevcak`, `acc-james`, `acc-guest`; initial `VisitorTicket` rows; initial `WorkerQrTicket` rows with same-day `expiresAt` computed from WIB rules; initial active `QueueSession` / `QueueEntry` rows for `Monitoring Antrean`).

---

## 4. Backend API Surface

All `/api/worker/*` endpoints (except `POST /api/worker/auth/login` and `GET /api/worker/auth/me`) pass through `requireStaffSession` middleware which validates the HTTP-only cookie against `StaffSession` in PostgreSQL and attaches `req.staff` (containing `assignedAttractionId`).

### Worker API Endpoints (`/api/worker/*`)

| Method & Path | Auth / Role Rule | Purpose | Key Behavior & Validation |
| :--- | :--- | :--- | :--- |
| `POST /api/worker/auth/login` | Public | Staff sign-in (`193:2`) | Verifies `username`/`email` + password; sets `HttpOnly` session cookie; returns staff profile + locked `assignedAttractionId` |
| `POST /api/worker/auth/logout` | Staff Session | Sign out (`193:4881`) | Marks `StaffSession.revokedAt` in DB; clears cookie |
| `GET /api/worker/auth/me` | Optional Cookie | Bootstrap session | Returns `{ authenticated, staff }` (`401` or `authenticated: false` when unauthenticated) |
| `GET /api/worker/config` | Staff Session | Capability & cap config | Returns locked ride metadata, `canIssueQr` (`false` for `wall-climbing`), `capMode`, `maxParticipantsCap`, same-day `parkCloseTimeWib`, `isPastParkClose`, and OCR engine availability (`geminiAvailable`) |
| `POST /api/worker/ocr` | Staff Session (`403` for `wall-climbing`) | Hybrid receipt OCR (`649:324` / `649:951`) | Accepts image data URL + optional client fallback text; uses Gemini Flash Vision when `GEMINI_API_KEY` is configured or fallback unbiased Tesseract result; detects cross-ride mismatch & duplicate `posReceiptNumber`; returns structured fields or diagnostic failure payload for `Hasil scan Gagal` |
| `GET /api/worker/qr` | Staff Session | List ride-scoped QRs | Auto-evaluates/updates same-day `EXPIRED` status; returns QRs strictly for `req.staff.assignedAttractionId` |
| `POST /api/worker/qr` | Staff Session (`403` for `wall-climbing`) | Issue QR (`193:2988` / `193:3050`) | Rejects `wall-climbing` (`403`), past park-close WIB (`400`), participant total `< 1` or `> maxParticipantsCap` (`400`), or duplicate receipt (`409`); generates claim PNG, sets WIB `expiresAt`, logs `QR_ISSUED` |
| `GET /api/worker/qr/search` | Staff Session (`403` for `wall-climbing`) | `Cari & Edit Tiket` lookup (`193:4769` / `193:4825`) | Searches by `posReceiptNumber` / `claimCode` strictly within `req.staff.assignedAttractionId`; returns `editable: true \| false` and lock reason (`USED` or `EXPIRED`) |
| `PATCH /api/worker/qr/:id` | Staff Session (`403` for `wall-climbing`) | Save Edit + `Alasan Edit` (`193:6011`) | Rejects cross-ride (`403`), `USED`/`EXPIRED` (`409`), cap violation (`400`), or missing `reasonCategory`/`reasonNote` (`400`); updates `WorkerQrTicket` + linked `VisitorTicket` + `WorkerTicketEditLog` + `WorkerActivityLog` in Prisma transaction |
| `GET /api/worker/queue` | Staff Session | `Beranda` & `Monitoring` live data | Returns operational status (`BUKA`\|`JEDA`\|`TUTUP`), waiting/active/completed/missed counts, and batch/entry rows strictly for `req.staff.assignedAttractionId` |
| `PATCH /api/worker/queue/status` | Staff Session | Update `BUKA` / `JEDA` / `TUTUP` | Updates `RideOperationalConfig` in DB and appends `QUEUE_STATUS` activity log |
| `POST /api/worker/queue/advance` | Staff Session | Demo batch advance trigger | Advances active batch (`QUEUED` -> `CALLED` -> `COMPLETED` / `MISSED`) for testing live turn movement |
| `POST /api/worker/incidents` | Staff Session | `Catat Kendala` (`193:4116` etc.) | Validates fields; writes `WorkerIncidentReport` (`PENDING_SUPERVISOR`) + `WorkerActivityLog`; never mutates/resets `USED` tickets |
| `GET /api/worker/history` | Staff Session | `Riwayat & Laporan` (`193:4175` etc.) | Supports `q`, `category`/`status`, and `date` query params strictly scoped to `req.staff.assignedAttractionId` |

### Updated Visitor Endpoints (`/api/db/*` Parity & Prisma Migration)

- **`GET /api/db/accounts` / `POST /api/db/accounts` / `PATCH /api/db/accounts`**: Migrated from JSON `dbStore.ts` to Prisma `Account`, `VisitorTicket`, and `RideOperationalConfig` (returns live ride statuses `BUKA` / `JEDA` / `TUTUP` so `/` disables joining paused/closed rides).
- **`GET /api/db/tickets` / `POST /api/db/tickets`**: Migrated to Prisma `VisitorTicket` + `QueueEntry`. Rejects joining queue if target ride is `JEDA` or `TUTUP` or if ticket is `EXPIRED`.
- **`GET /api/db/worker-qr`**: Migrated to Prisma `WorkerQrTicket` with auto-expiry check (returns `AVAILABLE` non-expired QRs).
- **Claim Flow (`POST /api/db/tickets` / `/api/db/worker-qr/claim`)**: Enforces same-day WIB expiry before claiming (`EXPIRED` QR cannot be claimed) and records `QR_CLAIMED` in `WorkerActivityLog`.

---

## 5. Frontend Architecture & Web Standards

### Proposed Component Structure (`apps/web/src/components/worker/`)

| File | Responsibility |
| :--- | :--- |
| `apps/web/src/app/worker/page.tsx` | Staff session bootstrap (`GET /api/worker/auth/me`), auth gate (`WorkerLoginScreen` vs portal shell), tab routing, polling/refresh, and `role="status"` toast |
| `WorkerLoginScreen.tsx` *(new)* | Figma `193:2` staff login card + collapsible Demo Accounts helper + accessible `autocomplete="username"` / `"current-password"` + password visibility toggle |
| `WorkerSidebar.tsx` *(update)* | Figma `225px` `#4D8B45` sidebar, SQP branding, **ride-locked** identity badge (no ride switcher), conditional 4-tab (`Wall Climbing`) vs 5-tab navigation, and `Keluar Akun` trigger |
| `WorkerTopBar.tsx` *(update)* | Header title/subtitle per tab (`193:3014`, `193:4000`, `193:4080`, etc.), locked ride badge, contextual `<- Kembali` button on sub-views (`Cari & Edit`, `Catat Kendala`, `QR Result`) |
| `WorkerBerandaView.tsx` *(update)* | Ride-specific `Beranda` metrics & quick-action cards matching `193:2793`, `193:2858`, and `193:2923` (`Wall Climbing` replaces POS action with `Pantau Free Pass & Antrean`) |
| `WorkerScanReceiptView.tsx` *(new)* | Figma `649:324` / `649:951` camera viewfinder + `Ambil Foto` + upload + preprocessed strict OCR / Gemini API caller, `Hasil scan` (`649:519` / `649:1066`), `Hasil scan Gagal` (`649:729` / `649:1170`), optional opt-in Test Sample Receipt drawer, and `Input Manual` link |
| `WorkerCreateQrForm.tsx` *(update)* | `Buat Ticket Kereta` (`193:2988`) & `Buat Ticket adventure rope` (`193:3050`, strictly `Roll Glider`), receipt/bundling toggle, participant steppers bounded by live backend `maxParticipantsCap`, `Cari / Edit Tiket` CTA, `Kembali Scan` toggle, and park-close expiry banner |
| `WorkerQrResultView.tsx` *(update)* | `QRCODE TICKET KERETA` (`193:3170`) & `QRCODE ADVENTURE ROPES` (`193:3568`), live expiry countdown badge, LAN/tunnel URL preview, print modal trigger, and PNG export |
| `WorkerEditTicketView.tsx` *(new)* | `Cari & Edit Tiket` (`193:4769` / `193:4825`) lookup, status lock check (`USED`/`EXPIRED` read-only), participant adjustment bounded by cap, `Pop Up Alasan Edit` (`193:6011`), and `Popup / Perubahan disimpan` (`193:4924`) |
| `WorkerMonitoringView.tsx` *(new)* | `Monitoring Antrean` (`193:3974` / `193:4239` / `193:4504`), live queue table, `Kontrol Operasional` (`BUKA` / `JEDA` / `TUTUP` with `193:4890`/`193:4899`/`193:4908` confirm modals), and subtle `Simulasikan Giliran Berikutnya` demo trigger |
| `WorkerPemeriksaanView.tsx` *(new)* | Purely visual 4-step inspection checklist (`193:4054` / `193:4319` / `193:4584`) + right-hand decision guide with `Catat Kendala` button (`193:4113`) |
| `WorkerCatatKendalaView.tsx` *(new)* | `Catat Kendala Tiket` form (`193:4116` / `193:4381` / `193:4646`), security reminder box (`Jangan aktifkan ulang tiket USED`), and `Popup / Kendala dicatat` (`193:4917`) |
| `WorkerRiwayatView.tsx` *(new)* | `Riwayat & Laporan` table (`193:4175` / `193:4440` / `193:4705`) with search, category/status, and date filters |
| `WorkerConfirmModal.tsx` *(new)* | Shared Figma-styled modal built on `src/components/ModalDialog.tsx` for `Keluar Akun`, `Buka/Jeda/Tutup Antrean`, `Kendala dicatat`, and `Perubahan disimpan` |
| `apps/web/src/utils/receiptOcrPreprocess.ts` *(new)* | Client-side canvas preprocessing (grayscale, contrast stretch, thresholding) + strict unbiased local Tesseract.js OCR fallback parser (replaces biased shortcuts in `receiptVlmScanner.ts`) |

### Modern Web Guidance & Project Standards Compliance

- **Modals:** Every Figma popup (`Keluar`, `Cetak QR`, `Buka/Jeda/Tutup`, `Alasan Edit`, `Perubahan disimpan`, `Kendala dicatat`) MUST reuse [`ModalDialog.tsx`](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-queue/apps/web/src/components/ModalDialog.tsx) (native top-layer `<dialog>`, `showModal()`, `closedby="any"`, `autoFocus` on safe confirmation/dismiss buttons, no `role="dialog"` / `aria-modal` attributes).
- **Forms:** Every form MUST pair explicit `<label htmlFor>` with stable `id`/`name`, `autoComplete`, `inputMode`, `enterKeyHint`, `aria-describedby` help/validation hints, accessible password toggles with `aria-pressed` + `.visually-hidden` warnings on Staff Login, and `role="alert"` / `role="status"` announcements.
- **Documentation & Checks:** Verify all frontend changes with `npx --workspace=@app/web tsc --noEmit`, targeted ESLint, `npm run scan:web` (`modern-web-guidance legacy-scan apps/web`), and `npm run build --workspace=@app/web`.

---

## 6. Phased Implementation & Verification Plan

### Phase 1: Docker PostgreSQL & Prisma Foundation
1. Ensure `.env` / `apps/api/.env` matches `compose.yaml` (`DATABASE_URL="postgresql://postgres:February22*@localhost:5432/sqp_queue?schema=public"`).
2. Add `StaffAccount`, `StaffSession`, `RideOperationalConfig`, `WorkerTicketEditLog`, `WorkerIncidentReport`, `WorkerActivityLog`, and `expiresAt` fields in `apps/api/prisma/schema.prisma`.
3. Add `apps/api/prisma/seed.ts` and configure Prisma seed command.
4. Start Docker containers (`docker compose up -d`), run `npx prisma migrate dev`, run seed, and verify `/api/health` returns `"database": "connected"`.

### Phase 2: Backend Rules Engine, Auth & Worker APIs
1. Build shared WIB expiry & participant cap helper module (`resolveParkCloseExpiryWib`, `isTicketExpired`, `resolveMaxParticipantsCap`).
2. Migrate `/api/db/*` (`accounts`, `tickets`, `worker-qr`) from JSON `dbStore.ts` to Prisma PostgreSQL, enforcing WIB expiry and live `RideOperationalConfig` queue status checks.
3. Build `POST /api/worker/auth/*` + `requireStaffSession` + single-ride authorization guard (`401`/`403`).
4. Build `GET /api/worker/config`, `POST /api/worker/ocr` (Gemini Flash Vision + fallback), `GET/POST /api/worker/qr`, `GET /api/worker/qr/search`, `PATCH /api/worker/qr/:id` (`Alasan Edit` audit + live claim sync), `GET /api/worker/queue`, `PATCH /api/worker/queue/status`, `POST /api/worker/queue/advance` (plus server-side batch timer), `POST /api/worker/incidents`, and `GET /api/worker/history`.

### Phase 3: Worker Portal Frontend (Figma `4:3` Parity)
1. Implement `WorkerLoginScreen` (`193:2`) + session persistence and `Keluar Akun` (`193:4881`).
2. Update `WorkerSidebar` & `WorkerTopBar` for role-locked single-ride operation (4 tabs for Wall Climbing, 5 tabs for SQP Express & Adventure Rope).
3. Update `WorkerBerandaView` across all 3 rides (`193:2793`, `193:2858`, `193:2923`).
4. Build `WorkerScanReceiptView` + client preprocessing (`649:324`/`649:519`/`649:729` and `649:951`/`649:1066`/`649:1170`), update `WorkerCreateQrForm` & `WorkerQrResultView` with dynamic cap + WIB expiry indicators.
5. Build `WorkerEditTicketView` (`193:4769`, `193:4825`, `193:6011`, `193:4924`), `WorkerMonitoringView` (`193:3974`, `193:4239`, `193:4504`, `193:4890`/`193:4899`/`193:4908`), `WorkerPemeriksaanView` (`193:4054`, `193:4319`, `193:4584`), `WorkerCatatKendalaView` (`193:4116`, `193:4381`, `193:4646`, `193:4917`), and `WorkerRiwayatView` (`193:4175`, `193:4440`, `193:4705`).

### Phase 4: Visitor Sync & End-to-End Verification
1. Sync `apps/web/src/app/page.tsx` with live `RideOperationalConfig` status (`BUKA` / `JEDA` / `TUTUP`) and handle `EXPIRED` QR claim responses cleanly.
2. Run typechecks (`npm run typecheck`), ESLint, `npm run scan:web`, API build, Web production build, and live verification against Docker PostgreSQL covering:
   - Role lock & `403` isolation across all 3 staff roles (including Wall Climbing `Buat Tiket` rejection).
   - Weekday `17:00 WIB` / weekend `18:00 WIB` expiry enforcement.
   - Participant cap enforcement across `per-ride` (`10`/`6`) and `flat-group` (`20`) modes.
   - Hybrid OCR success & failure (`Hasil scan Gagal`) paths.
   - Live `Cari & Edit`, `BUKA`/`JEDA`/`TUTUP`, and `Catat Kendala` sync with Visitor `/`.

---

## 7. Items to Review / Confirm Before Implementation

Please review the points below and let me know if you want to adjust anything before implementation begins:

- [ ] **Staff Demo Credentials:** Confirm acceptable seeded demo usernames/passwords (e.g., `kevin.sqp`, `raka.rope`, `sari.climb` with a default seed password documented alongside Visitor's seed accounts).
- [ ] **Default Participant Cap Mode:** Confirm starting with `WORKER_CAP_MODE=per-ride` (`10` SQP Express / `6` Roll Glider) while keeping `WORKER_CAP_MODE=flat-group` (`20`) switchable via env/config.
- [ ] **Evening Testing Under Strict Cutoff Rule:** Since Weekday `17:00 WIB` / Weekend `18:00 WIB` expiry has **no evening grace period**, note that testing QR creation/claiming live in the evening after `17:00` / `18:00` WIB will trigger `EXPIRED` as specified unless you temporarily adjust your local OS clock or explicitly override park hours during local QA.
- [x] **Optional `GEMINI_API_KEY`:** Confirm whether you plan to add a Google AI Studio `GEMINI_API_KEY` in `apps/api/.env` for live testing or want to test the strict local Tesseract.js fallback first.

---

## 8. Implementation Status (Verified)

Phases 1–4 have been implemented and verified across `@app/api` and `@app/web`:
- **Database & Prisma:** `20261119093721_worker_portal_v2` applied to PostgreSQL (`compose.yaml` service) and seeded via `apps/api/prisma/seed.ts`.
- **API & Worker Rules:** `@app/api` builds cleanly (`npm run typecheck --workspace=@app/api`, `npm run build --workspace=@app/api`), enforcing cookie auth (`401`), single-ride locks & `wall-climbing` `Buat Tiket` restriction (`403`), participant caps (`10` / `6` in `per-ride` mode; `20` in `flat-group` mode), strict WIB same-day expiry (`17:00 WIB` weekday / `18:00 WIB` weekend), unbiased hybrid OCR (`CROSS_RIDE` / `UNREADABLE` / `DUPLICATE_RECEIPT` / `PAST_CLOSE`), live queue status sync (`BUKA` / `JEDA` / `TUTUP`), `PENDING_SUPERVISOR` incident reports, and activity history.
- **Frontend & Visitor Sync:** `@app/web` passes `tsc --noEmit`, ESLint (0 errors/0 warnings across Worker Portal components and 0 new issues on `apps/web/src/app/page.tsx`), `modern-web-guidance legacy-scan apps/web --json` (`totalFindings: 0`), and `next build`.
