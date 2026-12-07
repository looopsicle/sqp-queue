"use client";

import React, { useCallback, useEffect, useState } from "react";
import { WorkerActivityRecord, WorkerConfigPayload } from "../../data/dbTypes";

interface WorkerRiwayatViewProps {
  config: WorkerConfigPayload;
}

const STATUS_FILTER_OPTIONS = [
  { value: "ALL", label: "Semua Status" },
  { value: "AVAILABLE", label: "AVAILABLE" },
  { value: "CLAIMED", label: "CLAIMED" },
  { value: "EDITED", label: "EDITED" },
  { value: "PENDING_SUPERVISOR", label: "PENDING_SUPERVISOR" },
  { value: "COMPLETED", label: "COMPLETED" },
  { value: "MISSED", label: "MISSED" },
  { value: "BUKA", label: "BUKA" },
  { value: "JEDA", label: "JEDA" },
  { value: "TUTUP", label: "TUTUP" },
];

/**
 * Riwayat & Laporan view (Figma 193:4175 / 193:4440 / 193:4705)
 * with live search, status filter, and WIB date scope filter.
 */
export function WorkerRiwayatView({ config }: WorkerRiwayatViewProps) {
  const [items, setItems] = useState<WorkerActivityRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState<"today" | "all">("today");

  const fetchHistory = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (searchText.trim()) params.set("q", searchText.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      params.set("date", dateFilter);

      const res = await fetch(`/api/worker/history?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { items?: WorkerActivityRecord[] };
      if (data.items) {
        setItems(data.items);
      }
    } finally {
      setIsLoading(false);
    }
  }, [searchText, statusFilter, dateFilter]);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  const formatWibTime = (iso: string) => {
    try {
      return new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        ...(dateFilter === "all" ? { day: "2-digit", month: "short" } : {}),
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const badgeClassForStatus = (status: string) => {
    switch (status) {
      case "AVAILABLE":
      case "BUKA":
      case "COMPLETED":
        return "bg-[#EDF6E8] text-[#4D8B45]";
      case "CLAIMED":
      case "EDITED":
      case "JEDA":
        return "bg-[#FEF6E0] text-[#9C6500]";
      case "PENDING_SUPERVISOR":
      case "MISSED":
      case "TUTUP":
      case "EXPIRED":
        return "bg-[#FDECE9] text-[#9B2C20]";
      default:
        return "bg-[#F7F9F6] text-[#183F2A]";
    }
  };

  return (
    <div className="space-y-5">
      {/* Info Banner (Figma 193:4207) */}
      <div className="bg-[#EDF6E8]/75 border border-[#DFE8DD] rounded-[14px] p-4">
        <h2 className="font-bold text-[17px] text-[#183F2A]">
          Riwayat antrean, edit tiket, dan kendala — {config.rideDisplayName}
        </h2>
        <p className="text-[13.5px] text-[#263A2F] mt-0.5">
          Semua pencatatan operasional, perubahan Alasan Edit, dan laporan
          supervisor tersimpan di PostgreSQL.
        </p>
      </div>

      {/* Filter & History Table Card (Figma 193:4210) */}
      <div className="bg-white border border-[#DFE8DD] rounded-[16px] p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold text-[19px] text-[#183F2A]">
            Aktivitas {config.rideDisplayName} ({items.length})
          </h3>

          <button
            type="button"
            onClick={() => void fetchHistory()}
            className="bg-[#EDF6E8] hover:bg-[#dceccf] text-[#183F2A] font-bold text-[13px] px-4 py-2 rounded-xl cursor-pointer"
          >
            ↻ Refresh
          </button>
        </div>

        {/* Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="history-search-input"
              className="block text-[11.5px] font-bold text-[#617368] mb-1"
            >
              Cari Referensi / Aktivitas
            </label>
            <input
              id="history-search-input"
              type="search"
              enterKeyHint="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="REF-3569, Alasan Edit, dll..."
              className="w-full h-[42px] px-3 rounded-[10px] border border-[#DFE8DD] text-[13.5px] text-[#183F2A]"
            />
          </div>

          <div>
            <label
              htmlFor="history-status-select"
              className="block text-[11.5px] font-bold text-[#617368] mb-1"
            >
              Filter Status
            </label>
            <select
              id="history-status-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-[42px] px-3 rounded-[10px] border border-[#DFE8DD] text-[13.5px] font-semibold text-[#183F2A]"
            >
              {STATUS_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="history-date-select"
              className="block text-[11.5px] font-bold text-[#617368] mb-1"
            >
              Rentang Tanggal (WIB)
            </label>
            <select
              id="history-date-select"
              value={dateFilter}
              onChange={(e) =>
                setDateFilter(e.target.value === "all" ? "all" : "today")
              }
              className="w-full h-[42px] px-3 rounded-[10px] border border-[#DFE8DD] text-[13.5px] font-semibold text-[#183F2A]"
            >
              <option value="today">Hari ini (WIB)</option>
              <option value="all">Semua Riwayat</option>
            </select>
          </div>
        </div>

        {/* Table (Figma 193:4214..4238) */}
        {isLoading ? (
          <p className="text-[14px] text-[#617368] py-4">Memuat riwayat...</p>
        ) : items.length === 0 ? (
          <div className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-xl p-6 text-center text-[14px] text-[#617368]">
            Belum ada catatan aktivitas yang cocok dengan filter ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F9F6] border-y border-[#DFE8DD] text-[12.5px] font-bold text-[#617368]">
                  <th className="py-3 px-3">Waktu</th>
                  <th className="py-3 px-3">Referensi</th>
                  <th className="py-3 px-3">Aktivitas</th>
                  <th className="py-3 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFE8DD] text-[13.5px]">
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3.5 px-3 font-semibold text-[#617368] whitespace-nowrap">
                      {formatWibTime(item.createdAt)}
                    </td>
                    <td className="py-3.5 px-3 font-mono font-bold text-[#183F2A] whitespace-nowrap">
                      {item.referenceCode}
                    </td>
                    <td className="py-3.5 px-3 text-[#263A2F]">
                      {item.summary}
                    </td>
                    <td className="py-3.5 px-3 text-right whitespace-nowrap">
                      <span
                        className={`inline-block font-extrabold text-[11px] px-3 py-1 rounded-full ${badgeClassForStatus(
                          item.statusBadge
                        )}`}
                      >
                        {item.statusBadge}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
