"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AdminAttractionSummary,
  adminFetch,
  formatRideStatusLabel,
} from "../../../lib/adminApi";

export default function AttractionsPage() {
  const [attractions, setAttractions] = useState<AdminAttractionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      const res = await adminFetch<{ attractions: AdminAttractionSummary[] }>(
        "/api/admin/attractions"
      );
      if (!active) return;
      setLoading(false);
      if (!res.ok || !res.data) {
        setError(res.error || "Gagal memuat data atraksi.");
        return;
      }
      setAttractions(res.data.attractions);
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold">Aktivitas</h2>
        <p className="mt-1 text-sm text-[#778274]">
          Pilih atraksi untuk membuka monitoring, pemeriksaan tiket, kendala,
          dan riwayat langsung dari database.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[#E4EAE0] bg-white p-6 text-sm text-[#778274]">
          Memuat daftar atraksi...
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {attractions.map((a) => {
            const label = formatRideStatusLabel(a.operationalStatus);
            return (
              <Link
                key={a.id}
                href={`/admin/attractions/${a.id}`}
                className="rounded-2xl border border-[#E4EAE0] bg-white p-5 shadow-sm transition hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-lg bg-[#E8EFD9] px-3 py-2 text-xs font-bold text-[#4D8B45]">
                    {a.category}
                  </span>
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
                </div>
                <h3 className="mt-5 text-xl font-extrabold">{a.name}</h3>
                <p className="mt-1 text-xs text-[#778274]">
                  {a.location} · Batch {a.activeBatchCode}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-[#F5F7F2] p-3 text-xs">
                  <div>
                    <span className="text-[#778274]">Antrean:</span>{" "}
                    <strong className="text-[#263B29]">{a.waitingCount}</strong>
                  </div>
                  <div>
                    <span className="text-[#778274]">Kapasitas:</span>{" "}
                    <strong className="text-[#263B29]">
                      {a.maxParticipantsCap}
                    </strong>
                  </div>
                  <div className="col-span-2">
                    <span className="text-[#778274]">
                      {a.id === "wall-climbing" ? "Free Pass aktif:" : "QR terbit:"}
                    </span>{" "}
                    <strong className="text-[#263B29]">
                      {a.id === "wall-climbing"
                        ? a.freePassCount
                        : `${a.issuedQrCount} (${a.availableQrCount} tersedia)`}
                    </strong>
                  </div>
                </div>
                <p className="mt-5 text-sm font-bold text-[#4D8B45]">
                  Buka pengelolaan →
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
