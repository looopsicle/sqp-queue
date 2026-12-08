"use client";

import React from "react";
import {
  WorkerConfigPayload,
  WorkerQueueSnapshotPayload,
} from "../../data/dbTypes";
import { getWorkerAttractionMeta } from "./workerTypes";

interface WorkerBerandaViewProps {
  config: WorkerConfigPayload;
  queueSnapshot: WorkerQueueSnapshotPayload;
  onGoToBuatTiket: () => void;
  onGoToMonitoring: () => void;
  onGoToPemeriksaan: () => void;
}

/**
 * Ride-specific Beranda homepage matching Figma 193:2793 (SQP Express),
 * 193:2858 (Adventure Rope), and 193:2923 (Wall Climbing).
 */
export function WorkerBerandaView({
  config,
  queueSnapshot,
  onGoToBuatTiket,
  onGoToMonitoring,
  onGoToPemeriksaan,
}: WorkerBerandaViewProps) {
  const attractionId = config.staff.assignedAttractionId;
  const meta = getWorkerAttractionMeta(attractionId);
  const isWallClimbing = attractionId === "wall-climbing";

  const statusBadgeClass =
    queueSnapshot.operationalStatus === "BUKA"
      ? "bg-[#EDF6E8] text-[#4D8B45]"
      : queueSnapshot.operationalStatus === "JEDA"
      ? "bg-[#FEF6E0] text-[#9C6500]"
      : "bg-[#FDECE9] text-[#9B2C20]";

  return (
    <div className="space-y-5">
      {/* Info Banner (Figma 193:2825 / 193:2955) */}
      <div className="bg-[#EDF6E8]/75 border border-[#DFE8DD] rounded-[14px] p-4">
        <h2 className="font-bold text-[17px] text-[#183F2A]">
          Wahana aktif: {meta.attractionLabel}
        </h2>
        <p className="text-[13.5px] text-[#263A2F] mt-0.5">
          Informasi dan menu pada halaman ini mengikuti hak akses akun petugas (
          <strong>@{config.staff.username}</strong>).
        </p>
      </div>

      {/* 3 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DFE8DD] rounded-[16px] p-5">
          <p className="text-[13px] font-semibold text-[#617368]">
            Antrean menunggu
          </p>
          <p className="text-[32px] font-extrabold text-[#183F2A] mt-1">
            {isWallClimbing
              ? `${queueSnapshot.waitingBatchCount} peserta`
              : `${queueSnapshot.waitingBatchCount} batch`}
          </p>
          <p className="text-[12px] text-[#617368] mt-1">
            {isWallClimbing
              ? "Menggunakan free pass visitor"
              : "Terbagi berdasarkan kapasitas"}
          </p>
        </div>

        <div className="bg-white border border-[#DFE8DD] rounded-[16px] p-5">
          <p className="text-[13px] font-semibold text-[#617368]">
            {isWallClimbing ? "Slot aktif" : "Batch aktif"}
          </p>
          <p className="text-[32px] font-extrabold text-[#4D8B45] mt-1">
            {queueSnapshot.activeBatchCode}
          </p>
          <p className="text-[12px] text-[#617368] mt-1">
            Giliran ditentukan otomatis oleh sistem
          </p>
        </div>

        <div className="bg-white border border-[#DFE8DD] rounded-[16px] p-5">
          <p className="text-[13px] font-semibold text-[#617368]">
            {isWallClimbing ? "Free pass aktif" : "Tiket diterbitkan"}
          </p>
          <p className="text-[32px] font-extrabold text-[#183F2A] mt-1">
            {isWallClimbing
              ? `${queueSnapshot.freePassCount} pass`
              : `${queueSnapshot.issuedQrCount} tiket`}
          </p>
          <p className="text-[12px] text-[#617368] mt-1">
            {isWallClimbing
              ? "Tanpa transaksi POS"
              : `${queueSnapshot.availableQrCount} siap diklaim · ${queueSnapshot.claimedQrCount} diklaim`}
          </p>
        </div>
      </div>

      {/* Main Action Grid (Figma 193:2840 & 193:2849) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 bg-white border border-[#DFE8DD] rounded-[16px] p-6 space-y-4">
          <div>
            <h3 className="font-bold text-[20px] text-[#183F2A]">
              Aksi cepat
            </h3>
            <p className="text-[13.5px] text-[#617368] mt-0.5">
              Pilih pekerjaan operasional yang paling sering dilakukan
            </p>
          </div>

          <div className="space-y-3 pt-1">
            {config.canIssueQr ? (
              <button
                type="button"
                onClick={onGoToBuatTiket}
                className="w-full h-[56px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[15px] px-5 rounded-[12px] text-left flex items-center justify-between cursor-pointer transition-colors"
              >
                <span>Buat Tiket dari Struk POS (Scan OCR / Manual)</span>
                <span>→</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoToMonitoring}
                className="w-full h-[56px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[15px] px-5 rounded-[12px] text-left flex items-center justify-between cursor-pointer transition-colors"
              >
                <span>Pantau Free Pass &amp; Antrean Wall Climbing</span>
                <span>→</span>
              </button>
            )}

            <button
              type="button"
              onClick={onGoToMonitoring}
              className="w-full h-[54px] bg-[#EDF6E8] hover:bg-[#dceccf] text-[#183F2A] font-bold text-[15px] px-5 rounded-[12px] text-left flex items-center justify-between cursor-pointer transition-colors"
            >
              <span>Monitoring Antrean</span>
              <span>→</span>
            </button>

            <button
              type="button"
              onClick={onGoToPemeriksaan}
              className="w-full h-[54px] bg-[#F7F9F6] hover:bg-[#EDF6E8] border border-[#DFE8DD] text-[#183F2A] font-bold text-[15px] px-5 rounded-[12px] text-left flex items-center justify-between cursor-pointer transition-colors"
            >
              <span>Panduan Pemeriksaan Tiket</span>
              <span>→</span>
            </button>
          </div>
        </div>

        {/* Right Operational Info Card */}
        <div className="lg:col-span-4 bg-white border border-[#DFE8DD] rounded-[16px] p-6 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="font-bold text-[19px] text-[#183F2A]">
              Informasi operasional
            </h3>
            <div className="mt-3">
              <span
                className={`inline-block font-extrabold text-[13px] px-4 py-1.5 rounded-full ${statusBadgeClass}`}
              >
                {queueSnapshot.operationalStatus}
              </span>
            </div>

            <div className="mt-4 pt-4 border-t border-[#DFE8DD] space-y-2.5 text-[13.5px] text-[#263A2F]">
              <p>
                Giliran berikutnya ditentukan otomatis oleh sistem antrean SQP.
              </p>
              <p className="text-[#617368]">
                Batas kadaluarsa QR hari ini:{" "}
                <strong className="text-[#183F2A]">
                  {config.parkCloseTimeWib}
                </strong>
              </p>
              {config.canIssueQr && (
                <p className="text-[#617368]">
                  Batas peserta per struk:{" "}
                  <strong className="text-[#183F2A]">
                    Maks. {config.maxParticipantsCap} orang
                  </strong>{" "}
                  ({config.capMode})
                </p>
              )}
            </div>
          </div>

          <div className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-xl p-3 text-[12px] text-[#617368]">
            {config.isPastParkClose
              ? "Jam tutup wahana hari ini telah lewat. Penerbitan & klaim QR baru ditutup."
              : "Operasional aktif. Pastikan peserta sesuai dengan batas wahana."}
          </div>
        </div>
      </div>
    </div>
  );
}
