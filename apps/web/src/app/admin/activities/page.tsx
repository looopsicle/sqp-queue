"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AdminActivitiesResponse,
  AdminAttractionSummary,
  QrCreationSource,
  adminFetch,
  downloadCsvFile,
  formatCreationSourceMeta,
  formatTimeWib,
} from "../../../lib/adminApi";
import { isAttractionVisible } from "../../../lib/featureFlags";

const DUMMY_OPERATIONAL_ROWS = [
  {
    id: "sim-1",
    createdAt: "27 Okt 2026, 10:24",
    staffName: "Budi Santoso",
    categoryLabel: "Memvalidasi tiket",
    attractionName: "Wall Climbing",
    detail: "Antrean A-024",
    statusBadge: "Berhasil",
  },
  {
    id: "sim-2",
    createdAt: "27 Okt 2026, 10:18",
    staffName: "Siti Rahma",
    categoryLabel: "Mengubah status antrean",
    attractionName: "SQP Express",
    detail: "Dijeda -> Aktif",
    statusBadge: "Berhasil",
  },
  {
    id: "sim-3",
    createdAt: "27 Okt 2026, 10:05",
    staffName: "Sabrina Zhafira",
    categoryLabel: "Membuka antrean",
    attractionName: "Adventure Ropes",
    detail: "Antrean B-015",
    statusBadge: "Berhasil",
  },
  {
    id: "sim-4",
    createdAt: "27 Okt 2026, 09:50",
    staffName: "Kevin Krisbiyan",
    categoryLabel: "Menutup antrean",
    attractionName: "SQP Express",
    detail: "Sesi 4 selesai",
    statusBadge: "Berhasil",
  },
  {
    id: "sim-5",
    createdAt: "27 Okt 2026, 09:32",
    staffName: "Andri Pratama",
    categoryLabel: "Membatalkan antrean",
    attractionName: "Adventure Ropes",
    detail: "Antrean C-012",
    statusBadge: "Dibatalkan",
  },
];

const DUMMY_TICKET_ROWS = [
  {
    id: "sim-t-1",
    createdAt: "27 Okt 2026, 10:21",
    staffName: "Cakra Anugrah",
    activityLabel: "Membuat tiket baru",
    attractionName: "SQP Express",
    detail: "2 Tiket · POS-261027-019",
    statusBadge: "AVAILABLE",
  },
  {
    id: "sim-t-2",
    createdAt: "27 Okt 2026, 10:12",
    staffName: "Siti Rahma",
    activityLabel: "Menginput data tiket",
    attractionName: "Adventure Ropes",
    detail: "3 Tiket · POS-261027-018",
    statusBadge: "CLAIMED",
  },
];

export default function ActivitiesPage() {
  const [activeTab, setActiveTab] = useState<"operational" | "tickets">("operational");
  const [dataMode, setDataMode] = useState<"live" | "dummy">("live");
  const [attractionFilter, setAttractionFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [searchQ, setSearchQ] = useState("");
  const [page, setPage] = useState(1);

  const [attractions, setAttractions] = useState<AdminAttractionSummary[]>([]);
  const [data, setData] = useState<AdminActivitiesResponse | null>(null);
  const [error, setError] = useState("");

  const loadAttractions = useCallback(async () => {
    const res = await adminFetch<{ attractions: AdminAttractionSummary[] }>(
      "/api/admin/attractions"
    );
    if (res.ok && res.data) {
      setAttractions(res.data.attractions);
    }
  }, []);

  const loadActivities = useCallback(async () => {
    const params = new URLSearchParams({
      attractionId: attractionFilter,
      category: categoryFilter,
    });
    if (searchQ.trim()) params.set("q", searchQ.trim());

    const res = await adminFetch<AdminActivitiesResponse>(
      `/api/admin/activities?${params.toString()}`
    );
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal memuat aktivitas petugas.");
      return;
    }
    setError("");
    setData(res.data);
  }, [attractionFilter, categoryFilter, searchQ]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadAttractions();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadAttractions]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadActivities();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadActivities]);

  const pageSize = 12;

  const operationalList =
    dataMode === "dummy"
      ? DUMMY_OPERATIONAL_ROWS.filter((r) =>
          r.attractionName === "Wall Climbing" ? isAttractionVisible("wall-climbing") : true
        )
      : (data?.operationalLogs ?? []).map((l) => ({
          id: l.id,
          createdAt: formatTimeWib(l.createdAt),
          staffName: l.staffName,
          categoryLabel: l.category === "STAFF_SIGNOUT" ? "Sign Out Petugas" : l.category,
          rawCategory: l.category,
          attractionName: l.attractionName,
          detail: l.detail,
          statusBadge: l.statusBadge,
        }));

  const ticketList =
    dataMode === "dummy"
      ? DUMMY_TICKET_ROWS.map((r) => ({
          ...r,
          bundlingName: null as string | null,
          creationSource: "POS_OCR" as QrCreationSource,
        }))
      : (data?.ticketInputLogs ?? []).map((t) => ({
          id: t.id,
          createdAt: formatTimeWib(t.createdAt),
          staffName: t.staffName,
          activityLabel: t.activityLabel,
          attractionName: t.attractionName,
          bundlingName: t.bundlingName ?? null,
          creationSource: t.creationSource,
          detail: t.detail,
          statusBadge: t.statusBadge,
        }));

  const currentList = activeTab === "operational" ? operationalList : ticketList;
  const totalPages = Math.max(1, Math.ceil(currentList.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = currentList.slice((safePage - 1) * pageSize, safePage * pageSize);

  function handleExportCsv() {
    const stamp = new Date().toISOString().slice(0, 10);
    if (activeTab === "operational") {
      downloadCsvFile(
        `sqp-aktivitas-operasional-${stamp}.csv`,
        ["Waktu", "Petugas", "Aktivitas", "Wahana", "Detail", "Status"],
        operationalList.map((row) => [
          row.createdAt,
          row.staffName,
          row.categoryLabel,
          row.attractionName,
          row.detail,
          row.statusBadge,
        ])
      );
      return;
    }
    downloadCsvFile(
      `sqp-riwayat-input-tiket-${stamp}.csv`,
      [
        "Waktu",
        "Petugas",
        "Aktivitas",
        "Wahana",
        "Sumber Input",
        "Bundling",
        "Detail",
        "Status",
      ],
      ticketList.map((row) => [
        row.createdAt,
        row.staffName,
        row.activityLabel,
        row.attractionName,
        row.creationSource ? formatCreationSourceMeta(row.creationSource).label : "",
        row.bundlingName ?? "",
        row.detail,
        row.statusBadge,
      ])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-[#111B31]">Aktivitas Petugas</h1>
          <p className="mt-1 text-sm text-[#5B6B82]">
            Riwayat aktivitas operasional petugas, alasan sign out, dan input tiket / bundling.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="cursor-pointer rounded-xl bg-[#4D8B45] px-4 py-2 text-xs font-bold text-white hover:bg-[#3F783B]"
          >
            Export CSV
          </button>
          <div className="flex items-center rounded-xl border border-[#DCE4D8] bg-white p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setDataMode("live");
              setPage(1);
            }}
            className={`cursor-pointer rounded-lg px-3 py-1.5 ${
              dataMode === "live" ? "bg-[#4D8B45] text-white" : "text-[#5B6B82]"
            }`}
          >
            Live DB
          </button>
          <button
            type="button"
            onClick={() => {
              setDataMode("dummy");
              setPage(1);
            }}
            className={`cursor-pointer rounded-lg px-3 py-1.5 ${
              dataMode === "dummy" ? "bg-[#4D8B45] text-white" : "text-[#5B6B82]"
            }`}
          >
            Simulasi
          </button>
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* Accessible Tabs (Modern Web Guidance `tabs`) */}
      <div className="border-b border-[#E4E8EE] bg-white px-4 pt-3 rounded-t-[14px]">
        <div role="tablist" aria-label="Jenis Aktivitas Petugas" className="flex gap-6 overflow-x-auto">
          <button
            type="button"
            role="tab"
            id="tab-operational"
            aria-selected={activeTab === "operational"}
            onClick={() => {
              setActiveTab("operational");
              setPage(1);
            }}
            className={`sqp-tab cursor-pointer pb-3 text-sm font-bold whitespace-nowrap ${
              activeTab === "operational" ? "text-[#4D8B45]" : "text-[#5B6B82]"
            }`}
          >
            Aktivitas Operasional ({operationalList.length})
          </button>
          <button
            type="button"
            role="tab"
            id="tab-tickets"
            aria-selected={activeTab === "tickets"}
            onClick={() => {
              setActiveTab("tickets");
              setPage(1);
            }}
            className={`sqp-tab cursor-pointer pb-3 text-sm font-bold whitespace-nowrap ${
              activeTab === "tickets" ? "text-[#4D8B45]" : "text-[#5B6B82]"
            }`}
          >
            Riwayat Input Tiket ({ticketList.length})
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-[14px] border border-[#E4E8EE] bg-white p-4 sm:grid-cols-3">
        <div>
          <label htmlFor="act-search" className="block text-xs font-bold text-[#5B6B82]">
            Cari Petugas / Detail
          </label>
          <input
            id="act-search"
            type="search"
            value={searchQ}
            onChange={(e) => {
              setSearchQ(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nama petugas, kode, atau ringkasan..."
            className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label htmlFor="act-wahana" className="block text-xs font-bold text-[#5B6B82]">
            Wahana
          </label>
          <select
            id="act-wahana"
            value={attractionFilter}
            onChange={(e) => {
              setAttractionFilter(e.target.value);
              setPage(1);
            }}
            className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
          >
            <option value="all">Semua Wahana</option>
            {attractions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="act-cat" className="block text-xs font-bold text-[#5B6B82]">
            Semua Aktivitas
          </label>
          <select
            id="act-cat"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
          >
            <option value="ALL">Semua Aktivitas</option>
            <option value="QR_ISSUED">Membuat Tiket Baru / QR</option>
            <option value="QR_CLAIMED">Memvalidasi / Klaim Tiket</option>
            <option value="TICKET_EDITED">Mengubah Data Tiket</option>
            <option value="QUEUE_STATUS">Mengubah Status Antrean</option>
            <option value="BATCH_EVENT">Memanggil / Menutup Antrean</option>
            <option value="STAFF_SIGNOUT">Sign Out Petugas (Alasan)</option>
            <option value="INCIDENT">Laporan Kendala</option>
          </select>
        </div>
      </div>

      {/* Responsive Table */}
      <div
        role="tabpanel"
        aria-labelledby={activeTab === "operational" ? "tab-operational" : "tab-tickets"}
        className="rounded-[14px] border border-[#E4E8EE] bg-white p-5 shadow-xs"
      >
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="activities-table-caption"
          className="sqp-table-wrapper"
        >
          <table className="w-full text-left text-sm">
            <caption id="activities-table-caption" className="visually-hidden">
              {activeTab === "operational"
                ? "Tabel Aktivitas Operasional Petugas"
                : "Tabel Riwayat Input Tiket Petugas"}
            </caption>
            <thead className="bg-[#F8FAFC] text-xs font-bold uppercase text-[#5B6B82]">
              <tr>
                <th className="p-3">Waktu</th>
                <th className="p-3">Petugas</th>
                <th className="p-3">Aktivitas</th>
                <th className="p-3">Wahana</th>
                <th className="p-3">Detail</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-sm text-[#5B6B82]">
                    Belum ada aktivitas yang sesuai dengan filter.
                  </td>
                </tr>
              ) : activeTab === "operational" ? (
                (pagedRows as typeof operationalList).map((row) => (
                  <tr key={row.id} className="border-t border-[#EDF1F7]">
                    <td data-label="Waktu" className="p-3 text-xs text-[#5B6B82] whitespace-nowrap">
                      {row.createdAt}
                    </td>
                    <td data-label="Petugas" className="p-3 font-bold text-[#111B31]">
                      {row.staffName}
                    </td>
                    <td data-label="Aktivitas" className="p-3 font-semibold text-[#33445E]">
                      <span
                        className={
                          "rawCategory" in row && row.rawCategory === "STAFF_SIGNOUT"
                            ? "inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900"
                            : ""
                        }
                      >
                        {row.categoryLabel}
                      </span>
                    </td>
                    <td data-label="Wahana" className="p-3 text-[#33445E]">
                      {row.attractionName}
                    </td>
                    <td data-label="Detail" className="p-3 text-[#5B6B82]">
                      {row.detail}
                    </td>
                    <td data-label="Status" className="p-3">
                      <span className="inline-block rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-bold text-[#166534]">
                        {row.statusBadge}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                (pagedRows as typeof ticketList).map((row) => (
                  <tr key={row.id} className="border-t border-[#EDF1F7]">
                    <td data-label="Waktu" className="p-3 text-xs text-[#5B6B82] whitespace-nowrap">
                      {row.createdAt}
                    </td>
                    <td data-label="Petugas" className="p-3 font-bold text-[#111B31]">
                      {row.staffName}
                    </td>
                    <td data-label="Aktivitas" className="p-3 font-semibold text-[#33445E]">
                      {row.activityLabel}
                    </td>
                    <td data-label="Wahana" className="p-3 text-[#33445E]">
                      {row.attractionName}
                    </td>
                    <td data-label="Detail" className="p-3 text-[#5B6B82]">
                      {row.creationSource && (
                        <span
                          className={`mr-2 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            formatCreationSourceMeta(row.creationSource).badgeClass
                          }`}
                        >
                          {formatCreationSourceMeta(row.creationSource).label}
                        </span>
                      )}
                      {row.bundlingName && (
                        <span className="mr-2 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                          Bundling: {row.bundlingName}
                        </span>
                      )}
                      {row.detail}
                    </td>
                    <td data-label="Status" className="p-3">
                      <span className="inline-block rounded-full bg-[#E8EFD9] px-2.5 py-0.5 text-xs font-bold text-[#3F783B]">
                        {row.statusBadge}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF1F7] pt-3 text-xs text-[#5B6B82]">
          <span>
            Menampilkan {pagedRows.length === 0 ? 0 : (safePage - 1) * pageSize + 1} –{" "}
            {(safePage - 1) * pageSize + pagedRows.length} dari {currentList.length} aktivitas
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="cursor-pointer rounded-lg border border-[#DCE4D8] px-3 py-1.5 font-bold disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <span className="px-2 font-bold text-[#111B31]">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="cursor-pointer rounded-lg border border-[#DCE4D8] px-3 py-1.5 font-bold disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
