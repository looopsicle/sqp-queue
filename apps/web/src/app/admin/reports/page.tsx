"use client";

import { useCallback, useEffect, useState } from "react";
import { ADMIN_ATTRACTIONS } from "../../../data/adminData";
import {
  AdminActivityLogItem,
  AdminIncidentItem,
  adminFetch,
  formatTimeWib,
} from "../../../lib/adminApi";

interface ReportsResponse {
  summary: {
    ticketsIssued: number;
    completedTurns: number;
    missedTurns: number;
    pendingIncidents: number;
    resolvedIncidents: number;
  };
  logs: AdminActivityLogItem[];
  incidents: AdminIncidentItem[];
}

export default function ReportsPage() {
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold">Riwayat &amp; Laporan</h2>
          <p className="mt-1 text-sm text-[#778274]">
            Log aktivitas operasional seluruh wahana, resolusi kendala, dan ekspor CSV.
          </p>
        </div>

        <a
          href={`/api/admin/reports/export?${buildQueryString()}`}
          className="rounded-xl bg-[#4D8B45] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#3F783B]"
        >
          Ekspor CSV
        </a>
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

      {/* Filter Bar */}
      <div className="grid gap-3 rounded-2xl border border-[#E4EAE0] bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="rep-attr" className="block text-xs font-bold text-[#778274]">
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
            {ADMIN_ATTRACTIONS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="rep-date" className="block text-xs font-bold text-[#778274]">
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
          <label htmlFor="rep-cat" className="block text-xs font-bold text-[#778274]">
            Kategori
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
          <label htmlFor="rep-search" className="block text-xs font-bold text-[#778274]">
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

      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-4">
        {[
          { label: "Tiket tercatat", value: report?.summary.ticketsIssued ?? "…" },
          { label: "Giliran selesai", value: report?.summary.completedTurns ?? "…" },
          { label: "Giliran terlewat", value: report?.summary.missedTurns ?? "…" },
          {
            label: "Kendala terbuka",
            value: report?.summary.pendingIncidents ?? "…",
          },
        ].map((x) => (
          <div
            key={x.label}
            className="rounded-2xl border border-[#E4EAE0] bg-white p-5"
          >
            <p className="text-sm text-[#778274]">{x.label}</p>
            <p className="mt-2 text-3xl font-extrabold">{x.value}</p>
          </div>
        ))}
      </div>

      {/* Supervisor Incident Queue */}
      <section className="rounded-2xl border border-[#E4EAE0] bg-white p-5">
        <h3 className="font-extrabold">
          Antrean Kendala Supervisor ({report?.incidents.length ?? 0})
        </h3>
        <div className="mt-3 space-y-2.5">
          {(report?.incidents ?? []).length === 0 ? (
            <p className="text-sm text-[#778274]">Tidak ada laporan kendala pada filter ini.</p>
          ) : (
            report!.incidents.map((inc) => (
              <div
                key={inc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F5F7F2] p-3.5 text-sm"
              >
                <div>
                  <p className="font-bold">
                    [{inc.attractionName}] {inc.incidentType} · {inc.referenceNumber}
                  </p>
                  <p className="text-xs text-[#546350]">{inc.staffNotes}</p>
                  <p className="text-[11px] text-[#778274]">
                    {inc.staffUsername} · {formatTimeWib(inc.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                      inc.status === "RESOLVED"
                        ? "bg-green-100 text-green-800"
                        : inc.status === "DISMISSED"
                          ? "bg-gray-200 text-gray-700"
                          : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {inc.status}
                  </span>
                  {inc.status === "PENDING_SUPERVISOR" && (
                    <>
                      <button
                        type="button"
                        onClick={() => void resolveIncident(inc.id, "RESOLVED")}
                        className="cursor-pointer rounded-lg bg-[#4D8B45] px-2.5 py-1 text-xs font-bold text-white"
                      >
                        Selesaikan
                      </button>
                      <button
                        type="button"
                        onClick={() => void resolveIncident(inc.id, "DISMISSED")}
                        className="cursor-pointer rounded-lg border border-[#DCE4D8] bg-white px-2.5 py-1 text-xs font-bold text-[#667362]"
                      >
                        Abaikan
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Activity Log Table */}
      <section className="rounded-2xl border border-[#E4EAE0] bg-white p-5">
        <h3 className="font-extrabold">
          Log Aktivitas Terbaru ({report?.logs.length ?? 0})
        </h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="bg-[#F5F7F2] text-xs uppercase text-[#778274]">
              <tr>
                <th className="p-3">Waktu</th>
                <th className="p-3">Atraksi</th>
                <th className="p-3">Referensi</th>
                <th className="p-3">Ringkasan</th>
                <th className="p-3">Petugas</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {(report?.logs ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-4 text-[#778274]">
                    Belum ada aktivitas pada filter ini.
                  </td>
                </tr>
              ) : (
                report!.logs.map((l) => (
                  <tr key={l.id} className="border-t border-[#EDF0EA]">
                    <td className="p-3 text-xs text-[#778274]">
                      {formatTimeWib(l.createdAt)}
                    </td>
                    <td className="p-3 font-semibold">{l.attractionName}</td>
                    <td className="p-3 font-mono text-xs">{l.referenceCode}</td>
                    <td className="p-3">{l.summary}</td>
                    <td className="p-3 text-xs">{l.staffUsername}</td>
                    <td className="p-3">
                      <span className="rounded-full bg-[#E8EFD9] px-2.5 py-0.5 text-xs font-bold text-[#3F783B]">
                        {l.statusBadge}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
