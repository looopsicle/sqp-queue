"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useState } from "react";
import { useLivePolling } from "../../components/admin/useLivePolling";
import {
  AdminDashboardResponse,
  AdminHourlyTrendPoint,
  adminFetch,
  formatTimeWib,
} from "../../lib/adminApi";
import { isAttractionVisible } from "../../lib/featureFlags";

const DUMMY_HOURLY_TREND: AdminHourlyTrendPoint[] = [
  { hour: "09.00", sqpExpress: 18, adventureRopes: 14, wallClimbing: 8, total: 40 },
  { hour: "10.00", sqpExpress: 29, adventureRopes: 24, wallClimbing: 15, total: 68 },
  { hour: "11.00", sqpExpress: 41, adventureRopes: 36, wallClimbing: 21, total: 98 },
  { hour: "12.00", sqpExpress: 33, adventureRopes: 29, wallClimbing: 16, total: 78 },
  { hour: "13.00", sqpExpress: 46, adventureRopes: 42, wallClimbing: 24, total: 112 },
  { hour: "14.00", sqpExpress: 52, adventureRopes: 48, wallClimbing: 28, total: 128 },
  { hour: "15.00", sqpExpress: 49, adventureRopes: 44, wallClimbing: 20, total: 113 },
  { hour: "16.00", sqpExpress: 38, adventureRopes: 34, wallClimbing: 14, total: 86 },
  { hour: "17.00", sqpExpress: 22, adventureRopes: 19, wallClimbing: 9, total: 50 },
];

const ACCENT_BAR_COLORS = ["#4D8B45", "#F28C28", "#0D8078", "#2B6CB0"];

function buildPolylinePoints(
  data: AdminHourlyTrendPoint[],
  key: "sqpExpress" | "adventureRopes" | "wallClimbing",
  maxVal: number,
  w: number,
  h: number
): string {
  const padX = 36;
  const padY = 18;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;
  return data
    .map((pt, idx) => {
      const x = padX + (data.length > 1 ? (idx / (data.length - 1)) * innerW : 0);
      const y = padY + innerH - (pt[key] / Math.max(1, maxVal)) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export default function AdminDashboard() {
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [error, setError] = useState("");
  const [togglingPolicy, setTogglingPolicy] = useState(false);
  const [togglingWeather, setTogglingWeather] = useState(false);
  const [togglingVisitMode, setTogglingVisitMode] = useState(false);
  const [trendMode, setTrendMode] = useState<"auto" | "live" | "dummy">("auto");
  const [hoveredHour, setHoveredHour] = useState<AdminHourlyTrendPoint | null>(null);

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

  const changeGlobalVisitMode = async (
    globalMode: "PER_RIDE" | "PEAK" | "OFF_PEAK"
  ) => {
    setTogglingVisitMode(true);
    const res = await adminFetch<{
      visitModePolicy: NonNullable<AdminDashboardResponse["visitModePolicy"]>;
    }>("/api/admin/settings/visit-mode", {
      method: "PATCH",
      body: JSON.stringify({ globalMode }),
    });
    setTogglingVisitMode(false);
    if (!res.ok || !res.data) {
      setError(res.error || "Gagal mengubah mode kunjungan global.");
      return;
    }
    setError("");
    setData((prev) =>
      prev ? { ...prev, visitModePolicy: res.data!.visitModePolicy } : prev
    );
    void loadDashboard();
  };

  useLivePolling(loadDashboard, 2500);

  const useDummyTrend =
    trendMode === "dummy" || (trendMode === "auto" && !data?.hasLiveTrendData);
  const trendData = useDummyTrend
    ? DUMMY_HOURLY_TREND
    : data?.hourlyTrend ?? DUMMY_HOURLY_TREND;
  const showWallClimbingTrend = isAttractionVisible("wall-climbing");
  const maxTrendVal = Math.max(
    10,
    ...trendData.flatMap((d) =>
      showWallClimbingTrend
        ? [d.sqpExpress, d.adventureRopes, d.wallClimbing]
        : [d.sqpExpress, d.adventureRopes]
    )
  );

  const kpiCards = data
    ? [
        {
          label: "Antrean Aktif",
          value: String(data.stats.activeQueueTotal),
          note: `Orang di ${data.attractions.length} Wahana`,
          accent: "text-[#4D8B45]",
        },
        {
          label: "Tiket Dibuat",
          value: String(data.stats.ticketsToday),
          note: `${data.stats.completedToday} selesai dilayani hari ini`,
          accent: "text-[#111B31]",
        },
        {
          label: "Tiket Digunakan",
          value: String(data.stats.completedToday),
          note: `Rata-rata tunggu ~${data.stats.avgWaitMinutes ?? 15} menit`,
          accent: "text-[#0D8078]",
        },
        {
          label: "Tiket Dibatalkan",
          value: String(data.stats.cancelledToday ?? 0),
          note: `${data.stats.pausedAttractionsCount ?? 0} Wahana Dijeda · ${data.stats.pendingIncidents} kendala`,
          accent: "text-[#C94B3C]",
        },
      ]
    : [
        { label: "Antrean Aktif", value: "…", note: "Memuat database", accent: "text-[#4D8B45]" },
        { label: "Tiket Dibuat", value: "…", note: "Memuat database", accent: "text-[#111B31]" },
        { label: "Tiket Digunakan", value: "…", note: "Memuat database", accent: "text-[#0D8078]" },
        { label: "Tiket Dibatalkan", value: "…", note: "Memuat database", accent: "text-[#C94B3C]" },
      ];

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-[#111B31]">Dashboard</h1>
          <p className="mt-1 text-sm text-[#5B6B82]">
            Pantau seluruh antrean aktif, kapasitas, dan kondisi wahana secara langsung.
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

      {/* 4 Figma KPI Cards */}
      <section aria-label="Ringkasan Metrik" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="rounded-[12px] border border-[#E4E8EE] bg-white p-5 shadow-xs"
          >
            <p className="text-sm font-bold text-[#5B6B82]">{card.label}</p>
            <p className={`mt-2 text-4xl font-extrabold ${card.accent}`}>{card.value}</p>
            <p className="mt-3 text-xs font-semibold text-[#5B6B82]">{card.note}</p>
          </div>
        ))}
      </section>

      {/* Kondisi Wahana Section */}
      <section>
        <div className="mb-3.5 flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-[#111B31]">Kondisi Wahana</h2>
          <Link
            href="/admin/attractions"
            className="text-sm font-bold text-[#0D8078] hover:underline"
          >
            Kelola Wahana →
          </Link>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {(data?.attractions ?? []).map((a, idx) => {
            const topColor = ACCENT_BAR_COLORS[idx % ACCENT_BAR_COLORS.length];
            const capacity = a.capacity ?? 100;
            const pct = a.occupancyPct ?? Math.min(100, Math.round((a.waitingCount / Math.max(1, capacity)) * 100));
            const statusPill =
              a.operationalStatus === "BUKA"
                ? { text: "● Beroperasi", cls: "bg-[#DCFCE7] text-[#166534]" }
                : a.operationalStatus === "JEDA"
                  ? { text: "● Dijeda", cls: "bg-[#FEF3C7] text-[#92400E]" }
                  : { text: "● Tutup", cls: "bg-[#FEE2E2] text-[#991B1B]" };

            return (
              <Link
                key={a.id}
                href={`/admin/attractions/${a.id}`}
                className="overflow-hidden rounded-[14px] border border-[#E1E8F0] bg-white shadow-xs transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="h-1.5 w-full" style={{ backgroundColor: topColor }} />
                <div className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <Image
                        src={a.imageUrl || "/assets/visitor/sqp-express.png"}
                        alt={a.name}
                        width={42}
                        height={42}
                        className="h-10 w-10 shrink-0 rounded-lg object-cover border border-[#E4E8EE]"
                      />
                      <h3 className="truncate text-base font-extrabold text-[#111B31]">
                        {a.name}
                      </h3>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${statusPill.cls}`}>
                      {statusPill.text}
                    </span>
                  </div>

                  <div className="mt-4 flex items-baseline gap-2.5">
                    <span className="text-4xl font-extrabold text-[#111B31]">
                      {a.waitingCount}
                    </span>
                    <span className="text-xs font-semibold text-[#5B6B82]">
                      Orang dalam antrean
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs font-semibold text-[#5B6B82]">
                    <span>
                      Kapasitas {a.waitingCount} / {capacity}
                    </span>
                    <span>{pct}%</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E8EDF4]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: topColor }}
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#EDF1F7] pt-3 text-xs">
                    <div>
                      <p className="text-[#5B6B82]">Estimasi tunggu</p>
                      <p className="mt-0.5 font-extrabold text-[#111B31]">
                        {a.estimatedWaitMinutes ?? 15} mnt
                      </p>
                    </div>
                    <div>
                      <p className="text-[#5B6B82]">Petugas</p>
                      <p className="mt-0.5 font-extrabold text-[#111B31]">
                        {a.activeStaffCount ?? 0} bertugas
                      </p>
                    </div>
                    <div>
                      <p className="text-[#5B6B82]">Kondisi</p>
                      <p className="mt-0.5 font-extrabold text-[#111B31]">
                        {a.conditionLabel ?? "Normal"}
                      </p>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Tren Antrean Hari Ini + Aktivitas Terbaru */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-[14px] border border-[#E1E8F0] bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-[#111B31]">
                Tren antrean hari ini
              </h2>
              <p className="text-xs text-[#5B6B82]">
                Jumlah orang dalam antrean per jam, 09.00 sampai 17.00
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-[#E4E8EE] bg-[#F4F6F9] p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setTrendMode("live")}
                className={`cursor-pointer rounded-md px-2.5 py-1 ${
                  !useDummyTrend ? "bg-[#4D8B45] text-white" : "text-[#5B6B82]"
                }`}
              >
                Live DB
              </button>
              <button
                type="button"
                onClick={() => setTrendMode("dummy")}
                className={`cursor-pointer rounded-md px-2.5 py-1 ${
                  useDummyTrend ? "bg-[#4D8B45] text-white" : "text-[#5B6B82]"
                }`}
              >
                Simulasi
              </button>
            </div>
          </div>

          <div className="mt-4">
            <svg
              viewBox="0 0 600 220"
              role="img"
              aria-label="Grafik tren antrean per jam dari 09.00 hingga 17.00"
              className="w-full h-56 overflow-visible"
            >
              {[0, 0.5, 1].map((ratio) => {
                const y = 18 + (1 - ratio) * 164;
                const labelVal = Math.round(maxTrendVal * ratio);
                return (
                  <g key={ratio}>
                    <line x1={36} y1={y} x2={564} y2={y} stroke="#E4E8EE" strokeDasharray="3 3" />
                    <text x={28} y={y + 4} textAnchor="end" fontSize="11" fill="#5B6B82">
                      {labelVal}
                    </text>
                  </g>
                );
              })}

              <polyline
                fill="none"
                stroke="#4D8B45"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={buildPolylinePoints(trendData, "sqpExpress", maxTrendVal, 600, 200)}
              />
              <polyline
                fill="none"
                stroke="#F28C28"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={buildPolylinePoints(trendData, "adventureRopes", maxTrendVal, 600, 200)}
              />
              {showWallClimbingTrend && (
                <polyline
                  fill="none"
                  stroke="#0D8078"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={buildPolylinePoints(trendData, "wallClimbing", maxTrendVal, 600, 200)}
                />
              )}

              {trendData.map((pt, idx) => {
                const x = 36 + (trendData.length > 1 ? (idx / (trendData.length - 1)) * 528 : 0);
                return (
                  <g
                    key={pt.hour}
                    onMouseEnter={() => setHoveredHour(pt)}
                    onMouseLeave={() => setHoveredHour(null)}
                    className="cursor-pointer"
                  >
                    <rect x={x - 18} y={10} width={36} height={180} fill="transparent" />
                    <text x={x} y={204} textAnchor="middle" fontSize="11" fill="#5B6B82">
                      {pt.hour}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-4 font-semibold text-[#33445E]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#4D8B45]" /> SQP Express
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#F28C28]" /> Adventure Ropes
                </span>
                {showWallClimbingTrend && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0D8078]" /> Wall Climbing
                  </span>
                )}
              </div>
              {hoveredHour && (
                <span className="rounded-lg bg-[#F4F6F9] px-2.5 py-1 font-bold text-[#111B31]">
                  {hoveredHour.hour}: SQP {hoveredHour.sqpExpress} · Rope {hoveredHour.adventureRopes}
                  {showWallClimbingTrend ? ` · Climb ${hoveredHour.wallClimbing}` : ""}
                </span>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-[14px] border border-[#E1E8F0] bg-white p-5 shadow-xs lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-[#111B31]">Aktivitas terbaru</h2>
            <Link
              href="/admin/activities"
              className="text-xs font-bold text-[#0D8078] hover:underline"
            >
              Lihat Semua →
            </Link>
          </div>
          <div className="mt-4 divide-y divide-[#EDF1F7]">
            {(data?.recentActivities ?? []).length === 0 ? (
              <p className="py-4 text-sm text-[#5B6B82]">
                Belum ada aktivitas petugas tercatat hari ini.
              </p>
            ) : (
              data!.recentActivities.slice(0, 5).map((act) => (
                <div key={act.id} className="flex items-start gap-2.5 py-3 text-sm">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#4D8B45]" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#111B31]">{act.summary}</p>
                    <p className="mt-0.5 text-xs text-[#5B6B82]">
                      {act.attractionName} · {act.staffUsername} · {formatTimeWib(act.createdAt)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Superadmin Policy & Weather Safety Controls */}
      {data?.ticketingPolicy && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[#E1E8F0] bg-white p-5 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold text-[#111B31]">
                Kebijakan Jam Penambahan Tiket (Superadmin)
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
            <p className="mt-1 text-xs text-[#5B6B82]">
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
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[#E1E8F0] bg-white p-5 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold text-[#111B31]">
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
            <p className="mt-1 text-xs text-[#5B6B82]">
              Wahana Adventure Ropes tidak beroperasi saat hujan demi keamanan saat bermain.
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

      {data?.visitModePolicy && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[14px] border border-[#E1E8F0] bg-white p-5 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold text-[#111B31]">
                Mode Kunjungan Global (Super Admin Only)
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  data.visitModePolicy.globalMode === "PEAK"
                    ? "bg-amber-50 text-amber-800"
                    : data.visitModePolicy.globalMode === "OFF_PEAK"
                      ? "bg-green-50 text-green-700"
                      : "bg-[#F4F6F9] text-[#5B6B82]"
                }`}
              >
                {data.visitModePolicy.globalMode === "PEAK"
                  ? `Peak Global (${data.visitModePolicy.defaultPeakCapacity} org / ${data.visitModePolicy.defaultPeakDurationMin} mnt)`
                  : data.visitModePolicy.globalMode === "OFF_PEAK"
                    ? "Off-Peak Global"
                    : "Per Wahana"}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#5B6B82]">
              Kontrol eksklusif Super Admin: pilih &ldquo;Per Wahana&rdquo; untuk mengatur tiap wahana, atau paksa seluruh wahana ke mode Peak / Off-Peak.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "PER_RIDE", label: "Per Wahana" },
                { id: "OFF_PEAK", label: "Off-Peak (Semua)" },
                { id: "PEAK", label: "Peak (Semua)" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={
                  togglingVisitMode || data.visitModePolicy?.globalMode === opt.id
                }
                onClick={() => void changeGlobalVisitMode(opt.id)}
                className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-bold transition disabled:opacity-55 ${
                  data.visitModePolicy?.globalMode === opt.id
                    ? opt.id === "PEAK"
                      ? "border-[#E07A3F] bg-[#E07A3F] text-white"
                      : "border-[#4D8B45] bg-[#4D8B45] text-white"
                    : "border-[#DCE4D8] bg-white text-[#263B29] hover:bg-[#F5F7F2]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
