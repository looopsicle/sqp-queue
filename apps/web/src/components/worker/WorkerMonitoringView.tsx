"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AdventureRopesSubId,
  RideOperationalStatus,
  WorkerConfigPayload,
  WorkerQueueSnapshotPayload,
  WorkerSimulationConcurrency,
  WorkerSimulationMode,
  WorkerSimulationReport,
} from "../../data/dbTypes";
import { WorkerConfirmModal } from "./WorkerConfirmModal";

interface WorkerMonitoringViewProps {
  config: WorkerConfigPayload;
  snapshot: WorkerQueueSnapshotPayload;
  activeRopesStation: AdventureRopesSubId;
  onSelectRopesStation: (station: AdventureRopesSubId) => void;
  onChangeStatus: (nextStatus: RideOperationalStatus) => Promise<void>;
  onQueueAction: (
    action: "CALL" | "MISSED" | "COMPLETE",
    entryId?: string
  ) => Promise<void>;
  onSimulateGenerateTickets: (opts: {
    count: number;
    mode: WorkerSimulationMode;
    concurrency: WorkerSimulationConcurrency;
  }) => Promise<WorkerSimulationReport | null>;
  onClearSimulatedTickets: () => Promise<void>;
  onToggleTimeBasedTicketing: (enabled: boolean) => Promise<void>;
  onToggleAdventureRopesRain: (isRaining: boolean) => Promise<void>;
}

function formatWibClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return `${date.toLocaleTimeString("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })} WIB`;
}

function formatElapsedId(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (diffMin < 1) return "< 1 mnt lalu";
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins > 0 ? `${hours} jam ${mins} mnt lalu` : `${hours} jam lalu`;
}

/**
 * Monitoring Antrean view (Figma 193:3974 / 193:4239 / 193:4504) with
 * live BUKA/JEDA/TUTUP confirmations (193:4890/4899/4908) and system batch advance demo trigger.
 */
export function WorkerMonitoringView({
  config,
  snapshot,
  activeRopesStation,
  onSelectRopesStation,
  onChangeStatus,
  onQueueAction,
  onSimulateGenerateTickets,
  onClearSimulatedTickets,
  onToggleTimeBasedTicketing,
  onToggleAdventureRopesRain,
}: WorkerMonitoringViewProps) {
  const [pendingStatus, setPendingStatus] =
    useState<RideOperationalStatus | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);

  // Ticket Auto-Generation & Reliability Simulation State
  const [simCount, setSimCount] = useState<number>(5);
  const [simMode, setSimMode] = useState<WorkerSimulationMode>("full-queue");
  const [simConcurrency, setSimConcurrency] =
    useState<WorkerSimulationConcurrency>("sequential");
  const [isSimulating, setIsSimulating] = useState(false);
  const [isClearingSim, setIsClearingSim] = useState(false);
  const [autoLoopEnabled, setAutoLoopEnabled] = useState(false);
  const [autoLoopCycles, setAutoLoopCycles] = useState(0);
  const [lastSimReport, setLastSimReport] =
    useState<WorkerSimulationReport | null>(null);
  const simBusyRef = useRef(false);

  const isWallClimbing = config.staff.assignedAttractionId === "wall-climbing";

  const runSimulation = async (
    overrideCount?: number,
    isAutoTick = false
  ) => {
    if (simBusyRef.current) return;
    simBusyRef.current = true;
    setIsSimulating(true);
    try {
      const report = await onSimulateGenerateTickets({
        count: overrideCount ?? simCount,
        mode: !config.canIssueQr && simMode === "qr-only" ? "claim-only" : simMode,
        concurrency: simConcurrency,
      });
      if (report) {
        setLastSimReport(report);
        if (isAutoTick) {
          setAutoLoopCycles((c) => c + 1);
        }
      }
    } finally {
      simBusyRef.current = false;
      setIsSimulating(false);
    }
  };

  useEffect(() => {
    if (!autoLoopEnabled) return;
    const timer = window.setInterval(() => {
      void runSimulation(1, true);
    }, 5000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLoopEnabled, simMode, simConcurrency, config.canIssueQr]);

  const statusMeta: Record<
    RideOperationalStatus,
    {
      title: string;
      description: string;
      tone: "info" | "warning" | "danger";
      variant: "primary" | "danger";
    }
  > = {
    BUKA: {
      title: "Buka antrean?",
      description:
        "Pengunjung dapat bergabung sesuai kapasitas wahana dan giliran berjalan otomatis.",
      tone: "info",
      variant: "primary",
    },
    JEDA: {
      title: "Jeda antrean?",
      description:
        "Antrean dijeda untuk pengunjung baru; antrean aktif tetap mengikuti SOP hingga selesai.",
      tone: "warning",
      variant: "primary",
    },
    TUTUP: {
      title: "Tutup antrean?",
      description:
        "Antrean ditutup sementara bagi pendaftar baru; pengunjung aktif tetap mengikuti SOP.",
      tone: "danger",
      variant: "danger",
    },
  };

  const handleConfirmStatusChange = async () => {
    if (!pendingStatus) return;
    setIsUpdatingStatus(true);
    try {
      await onChangeStatus(pendingStatus);
      setPendingStatus(null);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleQueueAction = async (
    action: "CALL" | "MISSED" | "COMPLETE",
    entryId?: string
  ) => {
    setIsAdvancing(true);
    try {
      await onQueueAction(action, entryId);
    } finally {
      setIsAdvancing(false);
    }
  };

  const infoBg =
    snapshot.operationalStatus === "BUKA"
      ? "bg-[#EDF6E8] border-[#A8C943]/50"
      : snapshot.operationalStatus === "JEDA"
      ? "bg-[#FEF6E0] border-[#F2C94C]/60"
      : "bg-[#FDECE9] border-[#C94B3C]/40";

  return (
    <div className="space-y-5">
      {/* Status Banner (Figma 193:4006) */}
      <div className={`border rounded-[14px] p-4 ${infoBg}`}>
        <h2 className="font-bold text-[17px] text-[#183F2A]">
          Status antrean: {snapshot.operationalStatus}
        </h2>
        <p className="text-[13.5px] text-[#263A2F] mt-0.5">
          Petugas mengatur status operasional (tersinkron ke aplikasi visitor);
          sistem menentukan pemanggilan giliran secara otomatis.
        </p>
      </div>

      {config.staff.assignedAttractionId === "adventure-ropes" &&
        config.adventureRopesRainSuspended && (
          <div
            role="alert"
            className="bg-[#FDECE9] border border-[#C94B3C]/40 text-[#9B2C20] rounded-[14px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <p className="font-bold text-[14.5px]">
                Peringatan Cuaca Hujan — Adventure Ropes
              </p>
              <p className="text-[13px] mt-0.5">
                Wahana Adventure Ropes tidak beroperasi saat hujan demi keamanan saat
                bermain. Penerbitan QR dan pendaftaran antrean baru ditangguhkan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onToggleAdventureRopesRain(false)}
              className="shrink-0 bg-white hover:bg-[#EDF6E8] border border-[#C94B3C]/40 text-[#183F2A] font-bold text-[12px] px-3.5 py-2 rounded-lg cursor-pointer"
            >
              Tandai Cuaca Cerah
            </button>
          </div>
        )}

      {/* Adventure Ropes 3-Station Independent Queue Switcher */}
      {config.staff.assignedAttractionId === "adventure-ropes" && (
        <div
          role="tablist"
          aria-label="Pilih stasiun antrean Adventure Ropes"
          className="grid grid-cols-3 gap-2 bg-white border border-[#DFE8DD] rounded-[14px] p-2"
        >
          {(
            [
              { id: "kiddy-rope", label: "Kiddy Rope", prefix: "KR" },
              { id: "rope-course", label: "Rope Course", prefix: "RC" },
              { id: "roll-glider", label: "Roll Glider", prefix: "RG" },
            ] as const
          ).map((st) => {
            const stInfo = snapshot.ropesStations?.[st.id];
            const active = activeRopesStation === st.id;
            return (
              <button
                key={st.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectRopesStation(st.id)}
                className={`rounded-xl px-2.5 py-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? "bg-[#4D8B45] text-white shadow-xs"
                    : "bg-[#F7F9F6] text-[#183F2A] hover:bg-[#EDF6E8]"
                }`}
              >
                <div className="flex items-center justify-between gap-1 flex-wrap">
                  <span className="font-extrabold text-[12px] sm:text-[13px] truncate">
                    {st.label}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-[#E8EFD9] text-[#38624B]"
                    }`}
                  >
                    {st.prefix}
                  </span>
                </div>
                <p
                  className={`mt-1 text-[10.5px] font-semibold ${
                    active ? "text-[#E8EFD9]" : "text-[#617368]"
                  }`}
                >
                  {stInfo
                    ? `${stInfo.waitingBatchCount} tunggu · ${stInfo.calledCount} panggil`
                    : "—"}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* 3 Summary Cards (Figma 193:4009..4017) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DFE8DD] rounded-[16px] p-5">
          <p className="text-[13px] font-semibold text-[#617368]">
            {isWallClimbing ? "Slot aktif" : "Batch aktif"}
          </p>
          <p className="text-[30px] font-extrabold text-[#4D8B45] mt-1">
            {snapshot.activeBatchCode}
          </p>
          <p className="text-[12px] text-[#617368] mt-1">
            Diperbarui otomatis oleh sistem
          </p>
        </div>

        <div className="bg-white border border-[#DFE8DD] rounded-[16px] p-5">
          <p className="text-[13px] font-semibold text-[#617368]">
            {isWallClimbing ? "Slot berikutnya" : "Batch berikutnya"}
          </p>
          <p className="text-[30px] font-extrabold text-[#183F2A] mt-1">
            {snapshot.nextBatchCode}
          </p>
          <p className="text-[12px] text-[#617368] mt-1">
            Menunggu panggilan giliran
          </p>
        </div>

        <div className="bg-white border border-[#DFE8DD] rounded-[16px] p-5">
          <p className="text-[13px] font-semibold text-[#617368]">
            Menunggu dalam antrean
          </p>
          <p className="text-[30px] font-extrabold text-[#183F2A] mt-1">
            {snapshot.waitingBatchCount}{" "}
            {isWallClimbing ? "peserta" : "antrean"}
          </p>
          <p className="text-[12px] text-[#617368] mt-1">
            Live sync dengan portal visitor
          </p>
        </div>
      </div>

      {/* Main Queue Table + Operational Control Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 bg-white border border-[#DFE8DD] rounded-[16px] p-5 md:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-[19px] text-[#183F2A]">
                Daftar antrean {config.rideDisplayName}
              </h3>
              <p className="text-[12px] text-[#617368]">
                Mode{" "}
                <strong>
                  {config.effectiveVisitMode === "PEAK" ? "Peak" : "Off-Peak"}
                </strong>{" "}
                · maks {config.activeBatchCapacity ?? config.maxParticipantsCap}{" "}
                org/batch ({config.activeBatchDurationMin ?? 60} mnt)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={
                  isAdvancing ||
                  snapshot.entries.filter((e) => e.status === "QUEUED")
                    .length === 0
                }
                onClick={() => handleQueueAction("CALL")}
                className="bg-[#4D8B45] hover:bg-[#3d7236] disabled:opacity-45 text-white font-bold text-[12px] px-3 py-1.5 rounded-lg cursor-pointer"
              >
                ▶ Panggil
              </button>
              <button
                type="button"
                disabled={isAdvancing || snapshot.calledCount === 0}
                onClick={() => handleQueueAction("MISSED")}
                className="bg-[#F7F9F6] hover:bg-[#FDECE9] disabled:opacity-45 border border-[#DFE8DD] text-[#617368] hover:text-[#9B2C20] font-bold text-[12px] px-3 py-1.5 rounded-lg cursor-pointer"
              >
                Missed
              </button>
              <button
                type="button"
                disabled={isAdvancing || snapshot.calledCount === 0}
                onClick={() => handleQueueAction("COMPLETE")}
                className="bg-[#183F2A] hover:bg-[#263B29] disabled:opacity-45 text-white font-bold text-[12px] px-3 py-1.5 rounded-lg cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>

          {snapshot.entries.length === 0 ? (
            <div className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-xl p-6 text-center text-[14px] text-[#617368]">
              Belum ada peserta aktif di antrean saat ini.
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label={`Daftar antrean ${config.rideDisplayName}`}
              className="overflow-x-auto"
            >
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F9F6] border-y border-[#DFE8DD] text-[12.5px] font-bold text-[#617368]">
                    <th scope="col" className="py-3 px-3">No.</th>
                    <th scope="col" className="py-3 px-3">Peserta</th>
                    <th scope="col" className="py-3 px-3">Giliran</th>
                    <th scope="col" className="py-3 px-3 whitespace-nowrap">Masuk Antrean</th>
                    <th scope="col" className="py-3 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFE8DD] text-[14px]">
                  {snapshot.entries.map((entry) => (
                    <tr key={entry.id}>
                      <th scope="row" className="py-3.5 px-3 font-extrabold text-[#183F2A] whitespace-nowrap">
                        {entry.ticketNumber}
                      </th>
                      <td className="py-3.5 px-3 text-[#263A2F] font-semibold">
                        {entry.participantName}{" "}
                        <span className="text-[12px] font-normal text-[#617368]">
                          ({entry.partySize} org)
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-[#617368] whitespace-nowrap">
                        {entry.batchCode}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="text-[13px] font-semibold text-[#183F2A]">
                          {formatWibClock(entry.createdAt)}
                        </div>
                        <div className="text-[11.5px] text-[#617368]">
                          {formatElapsedId(entry.createdAt)}
                          {entry.calledAt
                            ? ` · Dipanggil ${formatWibClock(entry.calledAt).replace(" WIB", "")}`
                            : ""}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {entry.status === "CALLED" && (
                            <>
                              <button
                                type="button"
                                disabled={isAdvancing}
                                onClick={() =>
                                  handleQueueAction("MISSED", entry.id)
                                }
                                className="rounded-lg border border-[#DFE8DD] bg-white px-2 py-1 text-[11px] font-bold text-[#9B2C20] hover:bg-[#FDECE9] disabled:opacity-45 cursor-pointer"
                              >
                                Missed
                              </button>
                              <button
                                type="button"
                                disabled={isAdvancing}
                                onClick={() =>
                                  handleQueueAction("COMPLETE", entry.id)
                                }
                                className="rounded-lg bg-[#183F2A] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#263B29] disabled:opacity-45 cursor-pointer"
                              >
                                Selesai
                              </button>
                            </>
                          )}
                          <span
                            className={`inline-block font-extrabold text-[11.5px] px-3 py-1 rounded-full ${
                              entry.status === "CALLED"
                                ? "bg-[#4D8B45] text-white"
                                : "bg-[#EDF6E8] text-[#183F2A]"
                            }`}
                          >
                            {entry.status}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-[12.5px] text-[#617368] pt-1">
            Pengunjung yang melewatkan panggilan mengikuti SOP antrean otomatis
            dari sistem.
          </p>
        </div>

        {/* Right Kontrol Operasional Card (Figma 193:4043) */}
        <div className="lg:col-span-4 bg-white border border-[#DFE8DD] rounded-[16px] p-5 md:p-6 space-y-4">
          <div>
            <h3 className="font-bold text-[19px] text-[#183F2A]">
              Kontrol Operasional
            </h3>
            <p className="text-[13px] text-[#617368] mt-1">
              Status aktif: <strong>{snapshot.operationalStatus}</strong>
            </p>
          </div>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={snapshot.operationalStatus === "BUKA"}
              onClick={() => setPendingStatus("BUKA")}
              className="w-full h-[50px] bg-[#4D8B45] hover:bg-[#3d7236] disabled:opacity-45 text-white font-bold text-[14.5px] rounded-[12px] cursor-pointer"
            >
              Buka Antrean
            </button>

            <button
              type="button"
              disabled={snapshot.operationalStatus === "JEDA"}
              onClick={() => setPendingStatus("JEDA")}
              className="w-full h-[50px] bg-[#FEF6E0] hover:bg-[#fdebb8] disabled:opacity-45 border border-[#F2C94C] text-[#9C6500] font-bold text-[14.5px] rounded-[12px] cursor-pointer"
            >
              Jeda Antrean
            </button>

            <button
              type="button"
              disabled={snapshot.operationalStatus === "TUTUP"}
              onClick={() => setPendingStatus("TUTUP")}
              className="w-full h-[50px] bg-[#FDECE9] hover:bg-[#fad8d2] disabled:opacity-45 border border-[#C94B3C]/50 text-[#9B2C20] font-bold text-[14.5px] rounded-[12px] cursor-pointer"
            >
              Tutup Antrean
            </button>
          </div>

          <div className="border-t border-[#DFE8DD] pt-4 space-y-2">
            <div className="rounded-xl bg-[#F7F9F6] border border-[#DFE8DD] p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-bold text-[#183F2A]">
                  Mode Kunjungan
                </span>
                <span
                  className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${
                    config.effectiveVisitMode === "PEAK"
                      ? "bg-[#FEF6E0] text-[#9C6500]"
                      : "bg-[#EDF6E8] text-[#3F783B]"
                  }`}
                >
                  {config.effectiveVisitMode === "PEAK" ? "PEAK" : "OFF-PEAK"}
                </span>
              </div>
              <p className="text-[11.5px] text-[#617368]">
                {config.activeBatchCapacity ?? config.maxParticipantsCap} org/batch ·{" "}
                {config.activeBatchDurationMin ?? 60} menit/batch
              </p>
              <p className="text-[11px] text-[#899285]">
                Diatur oleh Super Admin (read-only)
              </p>
            </div>
          </div>

          <div className="border-t border-[#DFE8DD] pt-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-bold text-[#183F2A]">
                Batas Jam Penambahan Tiket
              </span>
              <span
                className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                  config.timeBasedTicketingEnabled
                    ? "bg-[#EDF6E8] text-[#4D8B45]"
                    : "bg-[#FEF6E0] text-[#9C6500]"
                }`}
              >
                {config.timeBasedTicketingEnabled ? "BERBASIS JAM" : "24 JAM"}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.timeBasedTicketingEnabled}
              onClick={() =>
                void onToggleTimeBasedTicketing(
                  !config.timeBasedTicketingEnabled
                )
              }
              className="w-full py-2.5 px-3 rounded-[10px] border border-[#DFE8DD] bg-[#F7F9F6] hover:bg-[#EDF6E8] text-[12.5px] font-bold text-[#183F2A] cursor-pointer"
            >
              {config.timeBasedTicketingEnabled
                ? "Ubah ke Mode Bebas Jam (24 Jam)"
                : "Aktifkan Batas Jam (17:00/18:00 WIB)"}
            </button>
          </div>

          {config.staff.assignedAttractionId === "adventure-ropes" && (
            <div className="border-t border-[#DFE8DD] pt-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-bold text-[#183F2A]">
                  Status Cuaca (Adventure Ropes)
                </span>
                <span
                  className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                    config.adventureRopesRainSuspended
                      ? "bg-[#FDECE9] text-[#9B2C20]"
                      : "bg-[#EDF6E8] text-[#4D8B45]"
                  }`}
                >
                  {config.adventureRopesRainSuspended ? "HUJAN" : "CERAH"}
                </span>
              </div>
              <p className="text-[11.5px] text-[#617368]">
                Wahana Adventure Ropes tidak beroperasi saat hujan demi keamanan
                saat bermain.
              </p>
              <button
                type="button"
                role="switch"
                aria-checked={config.adventureRopesRainSuspended}
                onClick={() =>
                  void onToggleAdventureRopesRain(
                    !config.adventureRopesRainSuspended
                  )
                }
                className={`w-full py-2.5 px-3 rounded-[10px] border text-[12.5px] font-bold cursor-pointer ${
                  config.adventureRopesRainSuspended
                    ? "border-[#A8C943] bg-[#EDF6E8] hover:bg-[#dceccf] text-[#183F2A]"
                    : "border-[#C94B3C]/40 bg-[#FDECE9] hover:bg-[#fad8d2] text-[#9B2C20]"
                }`}
              >
                {config.adventureRopesRainSuspended
                  ? "Cuaca Cerah (Buka Kembali)"
                  : "Aktifkan Mode Hujan (Tutup Aman)"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Auto-Generate Tickets & System Reliability Simulator */}
      <section className="bg-white border border-[#DFE8DD] rounded-[16px] p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-[#EDF6E8] text-[#4D8B45] border border-[#A8C943]/50 font-extrabold text-[11px] px-2.5 py-0.5 rounded-full uppercase">
                Simulasi &amp; Reliabilitas
              </span>
              {autoLoopEnabled && (
                <span className="bg-[#FEF6E0] text-[#9C6500] font-bold text-[11px] px-2.5 py-0.5 rounded-full">
                  Auto-Loop Aktif ({autoLoopCycles} siklus)
                </span>
              )}
            </div>
            <h3 className="font-bold text-[19px] text-[#183F2A] mt-1.5">
              Auto-Generate Tiket ({config.rideDisplayName})
            </h3>
            <p className="text-[13px] text-[#617368] mt-0.5">
              Uji alur pembuatan QR, klaim ke akun tamu terisolasi, antrean PostgreSQL, serta latensi eksekusi berurutan maupun paralel.
            </p>
          </div>

          <button
            type="button"
            disabled={isClearingSim || isSimulating}
            onClick={async () => {
              setAutoLoopEnabled(false);
              setIsClearingSim(true);
              try {
                await onClearSimulatedTickets();
                setLastSimReport(null);
                setAutoLoopCycles(0);
              } finally {
                setIsClearingSim(false);
              }
            }}
            className="bg-[#F7F9F6] hover:bg-[#FDECE9] disabled:opacity-45 border border-[#DFE8DD] text-[#617368] hover:text-[#9B2C20] font-bold text-[12px] px-3.5 py-2 rounded-xl cursor-pointer transition-colors"
          >
            {isClearingSim ? "Membersihkan..." : "Reset Data Simulasi"}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          {/* Batch Count */}
          <div className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-xl p-3.5">
            <p className="text-[12px] font-bold text-[#617368] mb-2">
              Jumlah Tiket per Batch
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[1, 5, 10, 25].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setSimCount(n)}
                  className={`px-3 py-1.5 rounded-lg text-[12.5px] font-extrabold cursor-pointer transition-colors ${
                    simCount === n
                      ? "bg-[#4D8B45] text-white"
                      : "bg-white border border-[#DFE8DD] text-[#183F2A] hover:bg-[#EDF6E8]"
                  }`}
                >
                  {n} Tiket
                </button>
              ))}
            </div>
          </div>

          {/* Simulation Mode */}
          <div className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-xl p-3.5">
            <label
              htmlFor="sim-mode-select"
              className="block text-[12px] font-bold text-[#617368] mb-2"
            >
              Alur Simulasi
            </label>
            <select
              id="sim-mode-select"
              value={!config.canIssueQr && simMode === "qr-only" ? "full-queue" : simMode}
              onChange={(e) =>
                setSimMode(e.target.value as WorkerSimulationMode)
              }
              className="w-full h-[36px] px-3 rounded-lg bg-white border border-[#DFE8DD] text-[13px] font-bold text-[#183F2A]"
            >
              <option value="full-queue">
                {config.canIssueQr
                  ? "Full Flow (Terbit QR + Klaim + Antrean)"
                  : "Full Flow (Free Pass + Masuk Antrean)"}
              </option>
              <option value="claim-only">
                {config.canIssueQr
                  ? "Terbit QR + Klaim ke Akun Tamu"
                  : "Buat Free Pass Saja (Belum Antre)"}
              </option>
              {config.canIssueQr && (
                <option value="qr-only">
                  Terbitkan QR Siap Klaim Saja (Test Scan)
                </option>
              )}
            </select>
          </div>

          {/* Execution Concurrency */}
          <div className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-xl p-3.5">
            <p className="text-[12px] font-bold text-[#617368] mb-2">
              Mode Eksekusi (Stress Test)
            </p>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setSimConcurrency("sequential")}
                className={`flex-1 py-1.5 px-2.5 rounded-lg text-[12px] font-bold cursor-pointer transition-colors ${
                  simConcurrency === "sequential"
                    ? "bg-[#183F2A] text-white"
                    : "bg-white border border-[#DFE8DD] text-[#183F2A]"
                }`}
              >
                Berurutan
              </button>
              <button
                type="button"
                onClick={() => setSimConcurrency("parallel")}
                className={`flex-1 py-1.5 px-2.5 rounded-lg text-[12px] font-bold cursor-pointer transition-colors ${
                  simConcurrency === "parallel"
                    ? "bg-[#9C6500] text-white"
                    : "bg-white border border-[#DFE8DD] text-[#183F2A]"
                }`}
              >
                Paralel (Burst)
              </button>
            </div>
          </div>
        </div>

        {/* Trigger Buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={isSimulating}
            onClick={() => void runSimulation()}
            className="bg-[#4D8B45] hover:bg-[#3d7236] disabled:opacity-50 text-white font-extrabold text-[13.5px] px-5 py-2.5 rounded-xl cursor-pointer transition-colors"
          >
            {isSimulating
              ? "Menjalankan Simulasi..."
              : `⚡ Generate ${simCount} Tiket Simulasi`}
          </button>

          <button
            type="button"
            onClick={() => setAutoLoopEnabled((prev) => !prev)}
            className={`px-4 py-2.5 rounded-xl font-bold text-[13px] border cursor-pointer transition-colors ${
              autoLoopEnabled
                ? "bg-[#FEF6E0] border-[#F2C94C] text-[#9C6500]"
                : "bg-white border-[#DFE8DD] text-[#183F2A] hover:bg-[#F7F9F6]"
            }`}
          >
            {autoLoopEnabled
              ? "⏹ Hentikan Auto-Generate (5 dtk)"
              : "🔄 Auto-Generate tiap 5 dtk"}
          </button>
        </div>

        {/* Live Reliability Telemetry */}
        {lastSimReport && (
          <div className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
              <div className="bg-white border border-[#DFE8DD] rounded-lg p-2.5">
                <p className="text-[11px] font-bold text-[#617368]">Berhasil</p>
                <p className="text-[18px] font-extrabold text-[#4D8B45]">
                  {lastSimReport.succeededCount}/{lastSimReport.requested}
                </p>
              </div>
              <div className="bg-white border border-[#DFE8DD] rounded-lg p-2.5">
                <p className="text-[11px] font-bold text-[#617368]">Gagal</p>
                <p
                  className={`text-[18px] font-extrabold ${
                    lastSimReport.failedCount > 0
                      ? "text-[#9B2C20]"
                      : "text-[#183F2A]"
                  }`}
                >
                  {lastSimReport.failedCount}
                </p>
              </div>
              <div className="bg-white border border-[#DFE8DD] rounded-lg p-2.5">
                <p className="text-[11px] font-bold text-[#617368]">
                  Total Waktu
                </p>
                <p className="text-[18px] font-extrabold text-[#183F2A]">
                  {lastSimReport.totalDurationMs} ms
                </p>
              </div>
              <div className="bg-white border border-[#DFE8DD] rounded-lg p-2.5">
                <p className="text-[11px] font-bold text-[#617368]">
                  Rata-rata / Tiket
                </p>
                <p className="text-[18px] font-extrabold text-[#183F2A]">
                  {lastSimReport.avgLatencyMs} ms
                </p>
              </div>
              <div className="bg-white border border-[#DFE8DD] rounded-lg p-2.5">
                <p className="text-[11px] font-bold text-[#617368]">
                  Throughput
                </p>
                <p className="text-[18px] font-extrabold text-[#4D8B45]">
                  {lastSimReport.throughputPerSec}/dtk
                </p>
              </div>
            </div>

            {lastSimReport.sampleReferences.length > 0 && (
              <p className="text-[12px] text-[#263A2F]">
                <span className="font-bold">Sampel Tiket/QR: </span>
                <span className="font-mono">
                  {lastSimReport.sampleReferences.join(", ")}
                </span>
              </p>
            )}

            {lastSimReport.errors.length > 0 && (
              <div className="bg-[#FDECE9] border border-[#C94B3C]/40 rounded-lg p-2.5 text-[12px] text-[#9B2C20] font-semibold">
                Catatan Error: {lastSimReport.errors.join(" | ")}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Confirmation Modals (Figma 193:4890, 193:4899, 193:4908) */}
      {pendingStatus && (
        <WorkerConfirmModal
          open={Boolean(pendingStatus)}
          badgeText="KONFIRMASI"
          badgeTone={statusMeta[pendingStatus].tone}
          title={statusMeta[pendingStatus].title}
          description={statusMeta[pendingStatus].description}
          confirmLabel="Simpan Status"
          cancelLabel="Batal"
          confirmVariant={statusMeta[pendingStatus].variant}
          isBusy={isUpdatingStatus}
          onConfirm={handleConfirmStatusChange}
          onCancel={() => setPendingStatus(null)}
        />
      )}
    </div>
  );
}
