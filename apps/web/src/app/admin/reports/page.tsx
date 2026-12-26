"use client";

import { useCallback, useEffect, useState } from "react";
import { ADMIN_ATTRACTIONS } from "../../../data/adminData";
import {
  AdminActivityLogItem,
  AdminIncidentItem,
  adminFetch,
  formatTimeWib,
} from "../../../lib/adminApi";
import { isAttractionVisible } from "../../../lib/featureFlags";

const VISIBLE_ADMIN_ATTRACTIONS = ADMIN_ATTRACTIONS.filter((a) =>
  isAttractionVisible(a.id)
);

interface AttractionBreakdown {
  attractionId: string;
  attractionName: string;
  ticketsCreated: number;
  ticketsUsed: number;
  ticketsCancelled: number;
  avgWaitMinutes: number;
}

interface ReportsResponse {
  summary: {
    ticketsIssued: number;
    completedTurns: number;
    missedTurns: number;
    pendingIncidents: number;
    resolvedIncidents: number;
  };
  breakdownByAttraction?: AttractionBreakdown[];
  logs: AdminActivityLogItem[];
  incidents: AdminIncidentItem[];
}

const DUMMY_BREAKDOWN: AttractionBreakdown[] = [
  {
    attractionId: "wall-climbing",
    attractionName: "Wall Climbing",
    ticketsCreated: 1232,
    ticketsUsed: 1150,
    ticketsCancelled: 82,
    avgWaitMinutes: 22,
  },
  {
    attractionId: "sqp-express",
    attractionName: "SQP Express",
    ticketsCreated: 2120,
    ticketsUsed: 1980,
    ticketsCancelled: 140,
    avgWaitMinutes: 28,
  },
  {
    attractionId: "adventure-ropes",
    attractionName: "Adventure Ropes",
    ticketsCreated: 890,
    ticketsUsed: 820,
    ticketsCancelled: 70,
    avgWaitMinutes: 31,
  },
];

const DONUT_COLORS = ["#4D8B45", "#F28C28", "#0D8078", "#2B6CB0"];

export default function ReportsPage() {
  const [dataMode, setDataMode] = useState<"dummy" | "live">("dummy");
  const [attractionFilter, setAttractionFilter] = useState("all");
  const [dateRange, setDateRange] = useState("today");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [searchQ, setSearchQ] = useState("");

  const [report, setReport] = useState<ReportsResponse | null>(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams({
      attractionId: attractionFilter,
      date: dateRange,
      category: categoryFilter,
    });
    if (searchQ.trim()) params.set("q", searchQ.trim());
    return params.toString();
  }, [attractionFilter, dateRange, categoryFilter, searchQ]);

  const loadReports = useCallback(async () => {
    const res = await adminFetch<ReportsResponse>(
      `/api/admin/reports?${buildQueryString()}`
    );
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal memuat laporan.");
      return;
    }
    setError("");
    setReport(res.data);
  }, [buildQueryString]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadReports();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadReports]);

  async function resolveIncident(id: string, status: "RESOLVED" | "DISMISSED") {
    const res = await adminFetch<{ ok: boolean }>(
      `/api/admin/incidents/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }
    );
    if (!res.ok) {
      setError(res.error || "Gagal memperbarui status kendala.");
      return;
    }
    setFeedback(`Kendala ditandai sebagai ${status}.`);
    void loadReports();
  }

  const activeRows =
    dataMode === "dummy"
      ? DUMMY_BREAKDOWN.filter(
          (r) =>
            isAttractionVisible(r.attractionId) &&
            (attractionFilter === "all" || r.attractionId === attractionFilter)
        )
      : (report?.breakdownByAttraction ?? []).filter((r) =>
          isAttractionVisible(r.attractionId)
        );

  const totalCreated = activeRows.reduce((s, r) => s + r.ticketsCreated, 0);
  const totalUsed = activeRows.reduce((s, r) => s + r.ticketsUsed, 0);
  const totalCancelled = activeRows.reduce((s, r) => s + r.ticketsCancelled, 0);
  const avgWait =
    activeRows.length > 0
      ? Math.round(activeRows.reduce((s, r) => s + r.avgWaitMinutes, 0) / activeRows.length)
      : 0;
  const usedPct = totalCreated > 0 ? ((totalUsed / totalCreated) * 100).toFixed(1) : "0.0";
  const cancelledPct =
    totalCreated > 0 ? ((totalCancelled / totalCreated) * 100).toFixed(1) : "0.0";
  const maxBar = Math.max(10, ...activeRows.map((r) => r.ticketsCreated));

  // Build SVG conic-gradient style for donut distribution without mutating a local counter
  const donutSegments = activeRows.reduce<
    Array<AttractionBreakdown & { sharePct: number; color: string; stop: string; end: number }>
  >((acc, r, idx) => {
    const share = totalCreated > 0 ? (r.ticketsCreated / totalCreated) * 100 : 0;
    const start = acc.length > 0 ? acc[acc.length - 1].end : 0;
    const end = start + share;
    const color = DONUT_COLORS[idx % DONUT_COLORS.length];
    acc.push({
      ...r,
      sharePct: Math.round(share),
      color,
      stop: `${color} ${start.toFixed(1)}% ${end.toFixed(1)}%`,
      end,
    });
    return acc;
  }, []);
  const donutGradient =
    donutSegments.length > 0 && totalCreated > 0
      ? `conic-gradient(${donutSegments.map((d) => d.stop).join(", ")})`
      : "conic-gradient(#E4E8EE 0% 100%)";

  const todayDisplay = new Date().toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  function exportDummyCsv() {
    const header = ["Tanggal", "Wahana", "Tiket Dibuat", "Tiket Digunakan", "Tiket Dibatalkan", "Rata-rata Antrean"];
    const lines = activeRows.map((r) =>
      [todayDisplay, r.attractionName, r.ticketsCreated, r.ticketsUsed, r.ticketsCancelled, `${r.avgWaitMinutes} menit`].join(",")
    );
    const blob = new Blob([`\uFEFF${[header.join(","), ...lines].join("\r\n")}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sqp-statistik-simulasi.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-[#111B31]">Laporan &amp; Statistik</h1>
          <p className="mt-1 text-sm text-[#5B6B82]">
            Analisis penggunaan tiket dan antrean seluruh wahana.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center rounded-xl border border-[#DCE4D8] bg-white p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setDataMode("dummy")}
              className={`cursor-pointer rounded-lg px-3 py-1.5 ${
                dataMode === "dummy" ? "bg-[#4D8B45] text-white" : "text-[#5B6B82]"
              }`}
            >
              Simulasi (Dummy)
            </button>
            <button
              type="button"
              onClick={() => setDataMode("live")}
              className={`cursor-pointer rounded-lg px-3 py-1.5 ${
                dataMode === "live" ? "bg-[#4D8B45] text-white" : "text-[#5B6B82]"
              }`}
            >
              Live (Database)
            </button>
          </div>

          {dataMode === "dummy" ? (
            <button
              type="button"
              onClick={exportDummyCsv}
              className="cursor-pointer rounded-xl bg-[#4D8B45] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#3F783B]"
            >
              Export laporan
            </button>
          ) : (
            <a
              href={`/api/admin/reports/export?${buildQueryString()}`}
              className="rounded-xl bg-[#4D8B45] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#3F783B]"
            >
              Export laporan
            </a>
          )}
        </div>
      </div>

      {feedback && (
        <p role="status" className="rounded-xl bg-[#E8EFD9] p-3 text-sm font-semibold text-[#3F783B]">
          {feedback}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* 4 Figma KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[12px] border border-[#E4E8EE] bg-white p-5 shadow-xs">
          <p className="text-sm font-bold text-[#5B6B82]">Tiket dibuat</p>
          <p className="mt-2 text-3xl font-extrabold text-[#111B31]">
            {totalCreated.toLocaleString("id-ID")}
          </p>
          <p className="mt-2 text-xs font-semibold text-[#5B6B82]">
            {dataMode === "dummy" ? "Data simulasi periode" : "Data live database"}
          </p>
        </div>

        <div className="rounded-[12px] border border-[#E4E8EE] bg-white p-5 shadow-xs">
          <p className="text-sm font-bold text-[#5B6B82]">Tiket digunakan</p>
          <p className="mt-2 text-3xl font-extrabold text-[#4D8B45]">
            {totalUsed.toLocaleString("id-ID")}
          </p>
          <p className="mt-2 text-xs font-semibold text-[#4D8B45]">
            {usedPct}% dari tiket dibuat
          </p>
        </div>

        <div className="rounded-[12px] border border-[#E4E8EE] bg-white p-5 shadow-xs">
          <p className="text-sm font-bold text-[#5B6B82]">Tiket dibatalkan</p>
          <p className="mt-2 text-3xl font-extrabold text-[#C94B3C]">
            {totalCancelled.toLocaleString("id-ID")}
          </p>
          <p className="mt-2 text-xs font-semibold text-[#C94B3C]">
            {cancelledPct}% dari tiket dibuat
          </p>
        </div>

        <div className="rounded-[12px] border border-[#E4E8EE] bg-white p-5 shadow-xs">
          <p className="text-sm font-bold text-[#5B6B82]">Rata-rata antrean</p>
          <p className="mt-2 text-3xl font-extrabold text-[#111B31]">{avgWait} mnt</p>
          <p className="mt-2 text-xs font-semibold text-[#5B6B82]">Estimasi periode</p>
        </div>
      </section>

      {/* 2 Figma Charts */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-[14px] border border-[#E4E8EE] bg-white p-5 shadow-xs lg:col-span-5">
          <h2 className="text-base font-extrabold text-[#111B31]">Distribusi Tiket</h2>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-6">
            <div
              className="relative grid h-44 w-44 place-items-center rounded-full"
              style={{ background: donutGradient }}
            >
              <div className="grid h-28 w-28 place-items-center rounded-full bg-white text-center shadow-inner">
                <div>
                  <p className="text-[11px] font-bold text-[#5B6B82]">Total Tiket</p>
                  <p className="text-xl font-extrabold text-[#111B31]">
                    {totalCreated.toLocaleString("id-ID")}
                  </p>
                </div>
              </div>
            </div>
            <ul className="space-y-2.5 text-sm">
              {donutSegments.map((seg) => (
                <li key={seg.attractionId} className="flex items-center gap-2.5">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="font-semibold text-[#33445E]">{seg.attractionName}</span>
                  <span className="font-extrabold text-[#111B31]">{seg.sharePct}%</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="rounded-[14px] border border-[#E4E8EE] bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#111B31]">
              Jumlah Tiket per Wahana
            </h2>
            <div className="flex items-center gap-3 text-xs font-semibold text-[#5B6B82]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#2B6CB0]" /> Dibuat
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#4D8B45]" /> Digunakan
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#C94B3C]" /> Dibatalkan
              </span>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {activeRows.map((row) => (
              <div key={row.attractionId} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-[#33445E]">
                  <span>{row.attractionName}</span>
                  <span className="text-[#5B6B82]">
                    Dibuat: {row.ticketsCreated.toLocaleString("id-ID")} · Digunakan:{" "}
                    {row.ticketsUsed.toLocaleString("id-ID")} · Dibatalkan:{" "}
                    {row.ticketsCancelled.toLocaleString("id-ID")}
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F4F6F9]">
                    <div
                      className="h-full rounded-full bg-[#2B6CB0]"
                      style={{ width: `${Math.round((row.ticketsCreated / maxBar) * 100)}%` }}
                    />
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F4F6F9]">
                    <div
                      className="h-full rounded-full bg-[#4D8B45]"
                      style={{ width: `${Math.round((row.ticketsUsed / maxBar) * 100)}%` }}
                    />
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F4F6F9]">
                    <div
                      className="h-full rounded-full bg-[#C94B3C]"
                      style={{
                        width: `${Math.max(2, Math.round((row.ticketsCancelled / maxBar) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Rincian Laporan Responsive Table */}
      <section className="rounded-[14px] border border-[#E4E8EE] bg-white p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="rincian-laporan-caption" className="text-base font-extrabold text-[#111B31]">
            Rincian laporan
          </h2>
          <span className="text-xs font-semibold text-[#5B6B82]">
            {dataMode === "dummy" ? "Menampilkan data simulasi" : "Menampilkan data real-time"}
          </span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="rincian-laporan-caption"
          className="sqp-table-wrapper"
        >
          <table className="w-full text-left text-sm">
            <caption className="visually-hidden">Rincian laporan tiket per wahana</caption>
            <thead className="bg-[#F8FAFC] text-xs font-bold uppercase text-[#5B6B82]">
              <tr>
                <th className="p-3">Tanggal</th>
                <th className="p-3">Wahana</th>
                <th className="p-3">Tiket Dibuat</th>
                <th className="p-3">Tiket Digunakan</th>
                <th className="p-3">Tiket Dibatalkan</th>
                <th className="p-3">Rata-rata Antrean</th>
              </tr>
            </thead>
            <tbody>
              {activeRows.map((row) => (
                <tr key={row.attractionId} className="border-t border-[#EDF1F7]">
                  <td data-label="Tanggal" className="p-3 font-medium text-[#5B6B82]">
                    {todayDisplay}
                  </td>
                  <td data-label="Wahana" className="p-3 font-bold text-[#111B31]">
                    {row.attractionName}
                  </td>
                  <td data-label="Tiket Dibuat" className="p-3 font-bold text-[#111B31]">
                    {row.ticketsCreated.toLocaleString("id-ID")}
                  </td>
                  <td data-label="Tiket Digunakan" className="p-3 font-bold text-[#4D8B45]">
                    {row.ticketsUsed.toLocaleString("id-ID")}
                  </td>
                  <td data-label="Tiket Dibatalkan" className="p-3 font-bold text-[#C94B3C]">
                    {row.ticketsCancelled.toLocaleString("id-ID")}
                  </td>
                  <td data-label="Rata-rata Antrean" className="p-3 font-semibold text-[#33445E]">
                    {row.avgWaitMinutes} menit
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Filter Bar & Resolusi Kendala Supervisor */}
      <div className="grid gap-3 rounded-[14px] border border-[#E4E8EE] bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="rep-attr" className="block text-xs font-bold text-[#5B6B82]">
            Atraksi
          </label>
          <select
            id="rep-attr"
            name="attractionId"
            value={attractionFilter}
            onChange={(e) => setAttractionFilter(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
          >
            <option value="all">Semua Atraksi</option>
            {VISIBLE_ADMIN_ATTRACTIONS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="rep-date" className="block text-xs font-bold text-[#5B6B82]">
            Rentang Waktu
          </label>
          <select
            id="rep-date"
            name="dateRange"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
          >
            <option value="today">Hari ini</option>
            <option value="7d">7 Hari Terakhir</option>
            <option value="all">Semua Waktu</option>
          </select>
        </div>

        <div>
          <label htmlFor="rep-cat" className="block text-xs font-bold text-[#5B6B82]">
            Kategori Log
          </label>
          <select
            id="rep-cat"
            name="category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
          >
            <option value="ALL">Semua Kategori</option>
            <option value="QR_ISSUED">Tiket Diterbitkan</option>
            <option value="QR_CLAIMED">Tiket Diklaim</option>
            <option value="TICKET_EDITED">Edit Tiket</option>
            <option value="QUEUE_STATUS">Status Wahana</option>
            <option value="BATCH_EVENT">Pemanggilan Giliran</option>
            <option value="INCIDENT">Kendala</option>
          </select>
        </div>

        <div>
          <label htmlFor="rep-search" className="block text-xs font-bold text-[#5B6B82]">
            Cari Referensi / Ringkasan
          </label>
          <input
            id="rep-search"
            name="q"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Cari kode atau kata kunci..."
            className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
          />
        </div>
      </div>

      <section className="rounded-[14px] border border-[#E4E8EE] bg-white p-5 shadow-xs">
        <h2 className="text-base font-extrabold text-[#111B31]">
          Kendala Terlaporkan (Resolusi Supervisor)
        </h2>
        <div className="mt-4 space-y-2.5">
          {(report?.incidents ?? []).length === 0 ? (
            <p className="text-sm text-[#5B6B82]">Tidak ada laporan kendala pada filter ini.</p>
          ) : (
            report!.incidents.map((inc) => (
              <div
                key={inc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EDF1F7] bg-[#F8FAFC] p-3.5 text-sm"
              >
                <div>
                  <p className="font-bold text-[#111B31]">
                    [{inc.attractionName}] {inc.incidentType} ·{" "}
                    <span className="font-mono text-xs">{inc.referenceNumber}</span>
                  </p>
                  <p className="mt-1 text-xs text-[#33445E]">{inc.staffNotes}</p>
                  <p className="mt-1 text-[11px] text-[#5B6B82]">
                    Pelapor: {inc.staffUsername} · {formatTimeWib(inc.createdAt)} · Status:{" "}
                    <strong>{inc.status}</strong>
                  </p>
                </div>

                {inc.status === "PENDING_SUPERVISOR" && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void resolveIncident(inc.id, "RESOLVED")}
                      className="cursor-pointer rounded-lg bg-[#4D8B45] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Selesaikan
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveIncident(inc.id, "DISMISSED")}
                      className="cursor-pointer rounded-lg border border-[#DCE4D8] bg-white px-3 py-1.5 text-xs font-bold text-[#5B6B82]"
                    >
                      Abaikan
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
