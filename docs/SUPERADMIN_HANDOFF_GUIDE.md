# SQP Virtual Queue — Super Admin Portal Handoff & Architecture Guide

**Created:** 2026-12-07  
**Companion To:** [POC_HANDOFF_GUIDE.md](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/docs/POC_HANDOFF_GUIDE.md)  
**Figma Source:** `VIRTUAL-QUEUE--Copy-` (`fileKey: zkUDq6hh3T4U8Re1eptifH`, page `4:4` *Superadmin/Admin*)  
**Scope:** Super Admin features (`/admin/*` and `/api/admin/*`) implemented on top of `SQP-Pilot-Staging`.

> [!IMPORTANT]
> **Zero Baseline & Schema Disruption:** All **11 original `main` core auth & guest backend files** (`auth.routes.ts`, `guest.routes.ts`, `auth.controller.ts`, `guest.controller.ts`, `authenticate.ts`, `authenticate-guest.ts`, `session.service.ts`, `guest-session.service.ts`, `google-oauth.ts`, `prisma.ts`, `express.d.ts`) and `apps/api/prisma/schema.prisma` remain **100% untouched**. Custom attractions are persisted in PostgreSQL via `RideOperationalConfig` singleton metadata so no Prisma migration was required for this phase.

---

## 1. Feature Inventory (What Was Built)

### 1.1 Super Admin Shell (`AdminLayout.tsx`)
- **Grouped Sidebar (`#4D8B45`):** Official SQP Park logo (`/assets/worker/sqp-park-logo.png`), **MONITORING** (`Dashboard Antrean`, `Monitoring Antrean`, `Aktivitas Petugas`, `Statistik Tiket`), and **PENGELOLAAN** (`Data Wahana`, `Akun Petugas`, `Tiket & QR`).
- **Header Bar:** Live WIB date badge, global quick-search (`Cari wahana atau petugas`), `Portal Petugas` / `Portal Visitor` quick links, and **Keluar** button backed by a native `<dialog>` confirmation modal (`Keluar dari Admin Portal?`, `autoFocus` on `Batal`).

### 1.2 Dashboard (`/admin`)
- **4 Top KPI Cards:** `Antrean Aktif`, `Tiket Dibuat`, `Tiket Digunakan`, and `Tiket Dibatalkan` (plus paused-ride and pending-incident counts).
- **Kondisi Wahana:** Enriched ride cards with colored accent bars, ride thumbnails, `● Beroperasi` / `● Dijeda` / `● Tutup` status pills, live queue count, `Kapasitas X / Y` progress bars, `Estimasi tunggu`, `Petugas`, and `Kondisi` (`Normal`, `Hampir penuh`, `Antrean ditahan`, `Wahana tutup`).
- **Tren Antrean Hari Ini (`09.00`–`17.00`):** Interactive multi-line SVG chart per attraction with hover tooltip and a **`Live DB` | `Simulasi`** toggle.
- **Aktivitas Terbaru:** Feed with `Lihat Semua →` link to `/admin/activities`.
- **Preserved Policy Controls:** Superadmin 24-hour ticketing override (`Kebijakan Jam Penambahan Tiket`) and Adventure Ropes Rain Safety toggle (`Status Cuaca — Adventure Ropes`).

### 1.3 Laporan & Statistik (`/admin/reports`)
- **Data Mode Switch:** **`Simulasi (Dummy)` | `Live (Database)`** toggle so management can preview full-volume charts even when the local database has minimal test traffic.
- **4 Summary KPIs:** `Tiket dibuat`, `Tiket digunakan`, `Tiket dibatalkan`, and `Rata-rata antrean`.
- **2 Charts:** `Distribusi Tiket` donut chart and `Jumlah Tiket per Wahana` grouped bar chart.
- **Rincian Laporan Table & CSV Export:** Responsive table with client-side CSV export in `Simulasi` mode and server-side UTF-8 CSV export (`/api/admin/reports/export`) in `Live` mode, plus the **Resolusi Kendala Supervisor** panel.

### 1.4 Aktivitas Petugas (`/admin/activities`)
- Accessible `role="tablist"` switching between **`Aktivitas Operasional`** (`WorkerActivityLog`) and **`Riwayat Input Tiket`** (`WorkerQrTicket` + `VisitorTicket`).
- Search input, Wahana filter, Aktivitas category filter, `Live DB` / `Simulasi` mode toggle, and pagination.

### 1.5 Manajemen Wahana (`/admin/attractions`)
- **Tambah Wahana (`POST /api/admin/attractions`):** Native `<dialog>` form with `Nama Wahana *`, `Jenis Wahana *`, `Status Wahana *`, `Kapasitas Antrean *`, `Durasi per Sesi *`, `Jam Buka` / `Jam Tutup`, and preset image selector.
- **Edit Wahana (`PATCH /api/admin/attractions/:id/profile`):** Updates attraction metadata and persists `BUKA` / `JEDA` / `TUTUP` operational status in `RideOperationalConfig` (fixed so custom attractions like *Fishing* reflect status changes immediately after reload).
- **Detail Wahana:** Native `<dialog>` showing full configuration + 4 performance stats (`Total Antrean`, `Dilayani`, `Dibatalkan`, `Rata-rata Tunggu`).
- **Hapus Wahana (`DELETE /api/admin/attractions/:id`):** Red button on custom ride cards and inside the Detail modal with a native `<dialog>` confirmation (`autoFocus` on `Batal`). Protected against deleting the 3 core rides (`403`).

### 1.6 Manajemen Petugas (`/admin/accounts`)
- **Full Staff CRUD (`GET/POST /api/admin/staff`, `PATCH/DELETE /api/admin/staff/:staffId`):**
  - Search + `Semua Wahana` + `Semua Status` (`Aktif` / `Nonaktif`) filters + pagination.
  - **Tambah Petugas** & **Edit Petugas** native `<dialog>` forms hashing passwords with `scrypt` (`hashPassword` in `workerRules.ts`) and dynamically listing attractions from `/api/admin/attractions`.
  - **Hapus Petugas** destructive confirmation `<dialog>` (`autoFocus` on `Batal`).
  - Protects `assignedAttractionId === "ALL"` Superadmin accounts (`403`) and currently logged-in admin (`400`).
- Preserves **`Akun Terdaftar`** and **`Sesi Tamu 2 Hari`** tabs.

---

## 2. Super Admin API Endpoint Reference

| Method & Path | Purpose | Notes |
|---|---|---|
| `GET /api/admin/dashboard` | Enriched KPIs, `Kondisi Wahana`, `hourlyTrend`, recent logs & policies | Auto-merges core + custom attractions |
| `GET /api/admin/attractions` | Lists all attractions (3 core + custom) with live stats | Reads `RideOperationalConfig.operationalStatus` |
| `POST /api/admin/attractions` | Creates a custom attraction in catalog + `RideOperationalConfig` | Returns `201` |
| `PATCH /api/admin/attractions/:id/profile` | Edits attraction name, category, capacity, hours, duration, status | Logs to `WorkerActivityLog` |
| `PATCH /api/admin/attractions/:id/config` | Quick status (`BUKA`/`JEDA`/`TUTUP`) & cap toggle (also `/admin/queues`) | Supports both core & custom attractions |
| `DELETE /api/admin/attractions/:id` | Deletes a custom attraction | Returns `403` on core rides (`sqp-express`, `adventure-ropes`, `wall-climbing`) |
| `GET /api/admin/activities` | Operational logs + ticket input history (`q`, `attractionId`, `category`) | Powers `/admin/activities` |
| `GET /api/admin/staff` | Lists non-admin staff (`assignedAttractionId !== "ALL"`) | Filterable by ride, status, search |
| `POST /api/admin/staff` | Creates staff account (`scrypt` hashed password, unique email/username) | Returns `201` (`409` on duplicate email) |
| `PATCH /api/admin/staff/:staffId` | Updates staff name, email, optional password, ride, active status | Blocks `ALL` Superadmin edits (`403`) |
| `DELETE /api/admin/staff/:staffId` | Deletes staff account + cascades sessions | Blocks self-delete (`400`) & Superadmin (`403`) |
| `GET /api/admin/reports` | Summary, `breakdownByAttraction`, filtered logs & incidents | Powers `/admin/reports` Live mode |

---

## 3. Intentional Architecture & Scope Boundaries

1. **Zero-Migration Catalog Storage (`superAdminCatalog.ts`):**
   - Custom attractions and overrides are stored in `RideOperationalConfig` under singleton row `id = "__park-attraction-catalog__"` (mirroring `__park-settings__` and `__park-weather__` in `parkSettingsService.ts`). Long-term, all singleton rows and custom rides should migrate into dedicated tables (`Attraction` + `SystemSetting`) once team schema consolidation happens.
2. **Intentional Visitor & Worker Isolation:**
   - Custom attractions created, edited, or deleted in Super Admin are **deliberately scoped to Super Admin only** and are **NOT** synced to the Visitor (`/`) or Worker (`/worker`) portals yet, pending team alignment on multi-ride onboarding rules.
3. **Core Ride Protection:**
   - `sqp-express`, `adventure-ropes`, and `wall-climbing` cannot be deleted (`403`) because Visitor and Worker workflows depend on their IDs.

---

## 4. Modern Web Guidance Patterns Applied

- **`dialog`:** Reused [ModalDialog.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/components/ModalDialog.tsx) (native `<dialog>.showModal()`, `closedBy="any"` + pointer bounding-box fallback, `overscroll-behavior: contain` on `:modal` and `::backdrop`, no `role="dialog"` / `aria-modal`, and `autoFocus` on `Batal` in destructive confirmations).
- **`responsive-table`:** `.sqp-table-wrapper` in [globals.css](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/globals.css) with `tabIndex={0}`, `role="region"`, `aria-labelledby`, sticky `thead`, and `@container (width < 640px)` stacked mobile cards via `td[data-label]::before`.
- **`validate-input-after-interaction` & `accessible-error-announcement`:** [useAccessibleFormValidation.ts](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/components/admin/useAccessibleFormValidation.ts) initializes `aria-invalid="false"`, toggles error IDs in `aria-describedby` on blur/change/invalid, styles `:is(:user-invalid, .user-invalid-fallback)`, and announces errors via a single polite `aria-live` region.
- **`tabs`:** Accessible `role="tablist"` / `role="tab"` / `aria-selected` tabs with `.sqp-tab[aria-selected="true"]::after` bottom underline (non-color-only indicator).

---

## 5. File Reference & `origin/main` Sync Notes

### Files Added / Modified
- **API:** [superAdminCatalog.ts](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/api/src/lib/superAdminCatalog.ts) (new), [apps/api/src/routes/admin/index.ts](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/api/src/routes/admin/index.ts)
- **Web Shared:** [globals.css](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/globals.css), [adminApi.ts](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/lib/adminApi.ts), [useAccessibleFormValidation.ts](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/components/admin/useAccessibleFormValidation.ts) (new)
- **Web Admin Pages:** [AdminLayout.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/admin/AdminLayout.tsx), [page.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/admin/page.tsx), [reports/page.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/admin/reports/page.tsx), [activities/page.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/admin/activities/page.tsx) (new), [attractions/page.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/admin/attractions/page.tsx), [accounts/page.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/admin/accounts/page.tsx), [queues/page.tsx](file:///c:/Users/MSI/.gemini/antigravity/scratch/sqp-project-production/apps/web/src/app/admin/queues/page.tsx)

### Notes for Merging with `origin/main` (`a6c0b9f`)
When unifying with `origin/main`, note that `looopsicle` introduced `/api/attractions`, `/api/staff`, and `enum StaffRole { SUPER_ADMIN, STAFF }` on `StaffProfile`. After merging, the team can decide whether `/api/admin/attractions` and `/api/admin/staff` should stay on `RideOperationalConfig`/`StaffAccount` for staging stability or consolidate into `looopsicle`'s `Attraction` + `StaffProfile` models.
