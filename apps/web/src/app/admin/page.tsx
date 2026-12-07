"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AdminDashboardResponse,
  adminFetch,
  formatRideStatusLabel,
  formatTimeWib,
} from "../../lib/adminApi";

export default function AdminDashboard() {
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [error, setError] = useState("");
  const [togglingPolicy, setTogglingPolicy] = useState(false);
  const [togglingWeather, setTogglingWeather] = useState(false);

  const loadDashboard = useCallback(async () => {
    const res = await adminFetch<AdminDashboardResponse>("/api/admin/dashboard");
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal memuat ringkasan operasional.");
      return;
    }
    setError("");
    setData(res.data);
  }, []);

  const toggleTimeBasedTicketing = async (enabled: boolean) => {
    setTogglingPolicy(true);
    const res = await adminFetch<{
      ticketingPolicy: NonNullable<AdminDashboardResponse["ticketingPolicy"]>;
    }>("/api/admin/settings/time-based-ticketing", {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    });
    setTogglingPolicy(false);
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal mengubah kebijakan jam penambahan tiket.");
      return;
    }
    setError("");
    setData((prev) =>
      prev ? { ...prev, ticketingPolicy: res.data!.ticketingPolicy } : prev
    );
  };

  const toggleWeatherRain = async (isRaining: boolean) => {
    setTogglingWeather(true);
    const res = await adminFetch<{
      weatherPolicy: NonNullable<AdminDashboardResponse["weatherPolicy"]>;
    }>("/api/admin/settings/weather-rain", {
      method: "PATCH",
      body: JSON.stringify({ isRaining }),
    });
    setTogglingWeather(false);
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal mengubah status cuaca Adventure Ropes.");
      return;
    }
    setError("");
    setData((prev) =>
      prev ? { ...prev, weatherPolicy: res.data!.weatherPolicy } : prev
    );
  };

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadDashboard();
    }, 0);
    const interval = window.setInterval(() => {
      void loadDashboard();
    }, 5000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(interval);
    };
  }, [loadDashboard]);

  const stats = data
    ? [
        {
          label: "Tiket hari ini",
          value: String(data.stats.ticketsToday),
          note: "QR & Free Pass terbit",
        },
        {
          label: "Antrean aktif",
          value: String(data.stats.activeQueueTotal),
          note: `${data.attractions.length} atraksi`,
        },
        {
          label: "Selesai hari ini",
          value: String(data.stats.completedToday),
          note: "Giliran selesai dilayani",
        },
        {
          label: "Kendala terbuka",
          value: String(data.stats.pendingIncidents),
          note: `${data.stats.activeGuestSessions} sesi tamu aktif (2 hari)`,
        },
      ]
    : [
        { label: "Tiket hari ini", value: "…", note: "Memuat dari database" },
        { label: "Antrean aktif", value: "…", note: "Memuat dari database" },
        { label: "Selesai hari ini", value: "…", note: "Memuat dari database" },
        { label: "Kendala terbuka", value: "…", note: "Memuat dari database" },
      ];

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold">Beranda</h2>
          <p className="mt-1 text-sm text-[#778274]">
            Ringkasan operasional langsung Scientia Square Park (auto-sync 5 detik).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          className="cursor-pointer rounded-xl border border-[#DCE4D8] bg-white px-4 py-2 text-xs font-bold text-[#4D8B45] hover:bg-[#E8EFD9]"
        >
          Muat Ulang
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-[#E4EAE0] bg-white p-5 shadow-sm"
          >
            <p className="text-sm text-[#788275]">{s.label}</p>
            <p className="mt-2 text-3xl font-extrabold">{s.value}</p>
            <p className="mt-2 text-xs font-medium text-[#4D8B45]">{s.note}</p>
          </div>
        ))}
      </section>

      {data?.ticketingPolicy && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4EAE0] bg-white p-5 shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold">
                Kebijakan Jam Penambahan Tiket
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  data.ticketingPolicy.timeBasedTicketingEnabled
                    ? "bg-green-50 text-green-700"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                {data.ticketingPolicy.timeBasedTicketingEnabled
                  ? `Berbasis Jam (${data.ticketingPolicy.parkCloseTimeWib})`
                  : "Bebas Jam (24 Jam / Prototipe)"}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#778274]">
              {data.ticketingPolicy.timeBasedTicketingEnabled
                ? "Pembuatan tiket QR, OCR struk, dan klaim dibatasi hingga jam tutup harian."
                : "Batas jam tutup dinonaktifkan — admin, petugas, dan visitor dapat menambah tiket kapan saja."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={data.ticketingPolicy.timeBasedTicketingEnabled}
            disabled={togglingPolicy}
            onClick={() =>
              void toggleTimeBasedTicketing(
                !data.ticketingPolicy!.timeBasedTicketingEnabled
              )
            }
            className={`cursor-pointer rounded-xl border px-4 py-2 text-xs font-bold transition disabled:opacity-50 ${
              data.ticketingPolicy.timeBasedTicketingEnabled
                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                : "border-[#A8C943] bg-[#EDF6E8] text-[#183F2A] hover:bg-[#dceccf]"
            }`}
          >
            {togglingPolicy
              ? "Menyimpan..."
              : data.ticketingPolicy.timeBasedTicketingEnabled
                ? "Nonaktifkan Batas Waktu (24 Jam)"
                : "Aktifkan Batas Waktu"}
          </button>
        </section>
      )}

      {data?.weatherPolicy && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4EAE0] bg-white p-5 shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold">
                Status Cuaca — Adventure Ropes
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  data.weatherPolicy.adventureRopesRainSuspended
                    ? "bg-red-50 text-red-700"
                    : "bg-green-50 text-green-700"
                }`}
              >
                {data.weatherPolicy.adventureRopesRainSuspended
                  ? "Hujan · Tutup Sementara"
                  : "Cerah · Beroperasi"}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#778274]">
              Wahana Adventure Ropes tidak beroperasi saat hujan demi keamanan saat
              bermain.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={data.weatherPolicy.adventureRopesRainSuspended}
            disabled={togglingWeather}
            onClick={() =>
              void toggleWeatherRain(
                !data.weatherPolicy!.adventureRopesRainSuspended
              )
            }
            className={`cursor-pointer rounded-xl border px-4 py-2 text-xs font-bold transition disabled:opacity-50 ${
              data.weatherPolicy.adventureRopesRainSuspended
                ? "border-[#A8C943] bg-[#EDF6E8] text-[#183F2A] hover:bg-[#dceccf]"
                : "border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
            }`}
          >
            {togglingWeather
              ? "Menyimpan..."
              : data.weatherPolicy.adventureRopesRainSuspended
                ? "Cuaca Cerah (Buka Kembali)"
                : "Aktifkan Mode Hujan"}
          </button>
        </section>
      )}

      <section>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-extrabold">Aktivitas Wahana</h3>
            <p className="text-sm text-[#778274]">
              Pilih atraksi untuk mengelola status, antrean, tiket, dan kendala.
            </p>
          </div>
          <Link
            href="/admin/attractions"
            className="text-sm font-bold text-[#4D8B45] hover:underline"
          >
            Lihat semua →
          </Link>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {(data?.attractions ?? []).map((a) => {
            const label = formatRideStatusLabel(a.operationalStatus);
            return (
              <Link
                key={a.id}
                href={`/admin/attractions/${a.id}`}
                className="rounded-2xl border border-[#E4EAE0] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex items-start justify-between">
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
                <h4 className="mt-4 text-xl font-extrabold">{a.name}</h4>
                <p className="mt-1 text-sm text-[#778274]">
                  {a.waitingCount} menunggu · Batch {a.activeBatchCode} · Kapasitas{" "}
                  {a.maxParticipantsCap}
                </p>
                <div className="mt-5 border-t border-[#EDF0EA] pt-4 text-sm font-bold text-[#4D8B45]">
                  Kelola aktivitas →
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-2xl border border-[#E4EAE0] bg-white p-5 lg:col-span-5">
          <h3 className="font-extrabold">Akses cepat</h3>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              className="rounded-xl bg-[#4D8B45] px-4 py-3 text-sm font-bold text-white"
              href="/admin/tickets"
            >
              + Input tiket manual
            </Link>
            <Link
              className="rounded-xl bg-[#E8EFD9] px-4 py-3 text-sm font-bold text-[#3F783B]"
              href="/admin/queues"
            >
              Monitoring antrean
            </Link>
            <Link
              className="rounded-xl bg-[#E8EFD9] px-4 py-3 text-sm font-bold text-[#3F783B]"
              href="/admin/reports"
            >
              Riwayat &amp; laporan
            </Link>
          </div>
        </section>

        <section className="rounded-2xl border border-[#E4EAE0] bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold">Aktivitas Terbaru</h3>
            <Link
              href="/admin/reports"
              className="text-xs font-bold text-[#4D8B45] hover:underline"
            >
              Semua log →
            </Link>
          </div>
          <div className="mt-3 space-y-2.5">
            {(data?.recentActivities ?? []).length === 0 ? (
              <p className="text-sm text-[#778274]">
                Belum ada aktivitas tercatat.
              </p>
            ) : (
              data!.recentActivities.slice(0, 5).map((act) => (
                <div
                  key={act.id}
                  className="flex items-start justify-between gap-3 rounded-xl bg-[#F5F7F2] px-3.5 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#263B29]">{act.summary}</p>
                    <p className="text-xs text-[#778274]">
                      {act.attractionName} · {act.staffUsername} ·{" "}
                      {formatTimeWib(act.createdAt)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#4D8B45]">
                    {act.statusBadge}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
