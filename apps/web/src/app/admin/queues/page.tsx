"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AdminAttractionId,
  AdminAttractionSummary,
  adminFetch,
  formatRideStatusLabel,
} from "../../../lib/adminApi";

export default function QueuesPage() {
  const [attractions, setAttractions] = useState<AdminAttractionSummary[]>([]);
  const [busyId, setBusyId] = useState<string>("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const loadQueues = useCallback(async () => {
    const res = await adminFetch<{ attractions: AdminAttractionSummary[] }>(
      "/api/admin/attractions"
    );
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal memuat monitoring antrean.");
      return;
    }
    setError("");
    setAttractions(res.data.attractions);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadQueues();
    }, 0);
    const interval = window.setInterval(() => {
      void loadQueues();
    }, 5000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(interval);
    };
  }, [loadQueues]);

  async function updateStatus(
    id: AdminAttractionId,
    operationalStatus: "BUKA" | "JEDA" | "TUTUP"
  ) {
    setBusyId(id);
    const res = await adminFetch<{ attraction: AdminAttractionSummary }>(
      `/api/admin/attractions/${id}/config`,
      {
        method: "PATCH",
        body: JSON.stringify({ operationalStatus }),
      }
    );
    setBusyId("");
    if (!res.ok) {
      setError(res.error || "Gagal mengubah status antrean.");
      return;
    }
    setFeedback(`Status ${id} diperbarui menjadi ${operationalStatus}.`);
    void loadQueues();
  }

  async function advanceTurn(id: AdminAttractionId) {
    setBusyId(id);
    const res = await adminFetch<{
      advanceResult: { message: string };
    }>(`/api/admin/attractions/${id}/queue/advance`, {
      method: "POST",
      body: JSON.stringify({ outcome: "COMPLETED" }),
    });
    setBusyId("");
    if (!res.ok) {
      setError(res.error || "Gagal memajukan giliran.");
      return;
    }
    setFeedback(res.data?.advanceResult?.message || "Giliran dimajukan.");
    void loadQueues();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold">Monitoring Antrean</h2>
          <p className="mt-1 text-sm text-[#778274]">
            Pantau antrean langsung dan ubah status operasional semua atraksi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadQueues()}
          className="cursor-pointer rounded-xl border border-[#DCE4D8] bg-white px-4 py-2 text-xs font-bold text-[#4D8B45] hover:bg-[#E8EFD9]"
        >
          Refresh
        </button>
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

      <div className="overflow-hidden rounded-2xl border border-[#E4EAE0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="bg-[#F5F7F2] text-xs uppercase text-[#778274]">
              <tr>
                <th className="p-4">Aktivitas</th>
                <th className="p-4">Batch Aktif</th>
                <th className="p-4">Menunggu</th>
                <th className="p-4">Kapasitas</th>
                <th className="p-4">Status</th>
                <th className="p-4">Kontrol Cepat</th>
                <th className="p-4">Detail</th>
              </tr>
            </thead>
            <tbody>
              {attractions.map((a) => {
                const label = formatRideStatusLabel(a.operationalStatus);
                const busy = busyId === a.id;
                return (
                  <tr key={a.id} className="border-t border-[#EDF0EA]">
                    <td className="p-4 font-bold">{a.name}</td>
                    <td className="p-4 font-mono text-xs">{a.activeBatchCode}</td>
                    <td className="p-4">
                      {a.waitingCount} antrean ({a.calledCount} dipanggil)
                    </td>
                    <td className="p-4">{a.maxParticipantsCap}</td>
                    <td className="p-4">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          label === "Buka"
                            ? "bg-green-50 text-green-700"
                            : label === "Jeda"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-red-50 text-red-700"
                        }`}
                      >
                        {label}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex flex-wrap gap-1.5">
                        {(["BUKA", "JEDA", "TUTUP"] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            disabled={busy || a.operationalStatus === s}
                            onClick={() => void updateStatus(a.id as AdminAttractionId, s)}
                            className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold disabled:opacity-45 ${
                              a.operationalStatus === s
                                ? "bg-[#4D8B45] text-white"
                                : "bg-[#E8EFD9] text-[#263B29]"
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={busy || (a.waitingCount === 0 && a.calledCount === 0)}
                          onClick={() => void advanceTurn(a.id as AdminAttractionId)}
                          className="cursor-pointer rounded-lg border border-[#DCE4D8] bg-white px-2.5 py-1 text-xs font-bold text-[#4D8B45] disabled:opacity-45"
                        >
                          ▶ Giliran
                        </button>
                      </div>
                    </td>
                    <td className="p-4">
                      <Link
                        className="font-bold text-[#4D8B45] hover:underline"
                        href={`/admin/attractions/${a.id}`}
                      >
                        Kelola →
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
