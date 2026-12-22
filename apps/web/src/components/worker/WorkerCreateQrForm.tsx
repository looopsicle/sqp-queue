"use client";

import React from "react";
import {
  RopesTicketScope,
  WorkerConfigPayload,
  WorkerQrAttractionId,
} from "../../data/dbTypes";
import { WorkerReceiptMode } from "./workerTypes";

interface WorkerCreateQrFormProps {
  config: WorkerConfigPayload;
  selectedAttraction: WorkerQrAttractionId;
  formAttractionTitle: string;
  issuedQrCount: number;
  receiptMode: WorkerReceiptMode;
  posReceiptNumber: string;
  selectedBundling: string;
  ropesActivityScope: RopesTicketScope;
  adultCount: number;
  childCount: number;
  isSubmitting: boolean;
  formError: string | null;
  onChangeReceiptMode: (mode: WorkerReceiptMode) => void;
  onChangePosReceiptNumber: (value: string) => void;
  onGenerateSampleReceipt: () => void;
  onChangeBundling: (label: string) => void;
  onChangeRopesActivityScope: (scope: RopesTicketScope) => void;
  onChangeAdultCount: (updater: (prev: number) => number) => void;
  onChangeChildCount: (updater: (prev: number) => number) => void;
  onOpenDaftarQr: () => void;
  onOpenCariEdit: () => void;
  onBackToScan: () => void;
  onToggleTimeBasedTicketing: (enabled: boolean) => Promise<void>;
  onToggleAdventureRopesRain: (isRaining: boolean) => Promise<void>;
  onSubmit: (e: React.FormEvent) => void;
}

interface ParticipantStepperProps {
  label: string;
  count: number;
  canIncrement: boolean;
  onDecrement: () => void;
  onIncrement: () => void;
}

function ParticipantStepper({
  label,
  count,
  canIncrement,
  onDecrement,
  onIncrement,
}: ParticipantStepperProps) {
  return (
    <div className="flex items-center justify-between gap-3 bg-[#F7F9F6] sm:bg-transparent p-3 sm:p-0 rounded-xl">
      <span className="font-semibold text-[15px] text-[#617368]">{label}</span>
      <div className="flex items-center bg-white border border-[#DFE8DD] rounded-[9px] h-[47px] px-2 gap-3">
        <button
          type="button"
          aria-label={`Kurangi ${label}`}
          onClick={onDecrement}
          className="w-7 h-7 rounded-md bg-[#F7F9F6] hover:bg-[#EDF6E8] font-bold text-[16px] text-[#183F2A] cursor-pointer"
        >
          −
        </button>
        <span
          aria-live="polite"
          className="w-6 text-center font-bold text-[16px] text-[#263A2F]"
        >
          {count}
        </span>
        <button
          type="button"
          aria-label={`Tambah ${label}`}
          disabled={!canIncrement}
          onClick={onIncrement}
          className="w-7 h-7 rounded-md bg-[#F7F9F6] hover:bg-[#EDF6E8] disabled:opacity-40 font-bold text-[16px] text-[#183F2A] cursor-pointer"
        >
          +
        </button>
      </div>
    </div>
  );
}

/**
 * Ticket creation form for issuing POS-backed Worker QR claim codes
 * strictly for the worker's locked ride (SQP Express or Roll Glider).
 */
export function WorkerCreateQrForm({
  config,
  selectedAttraction,
  formAttractionTitle,
  issuedQrCount,
  receiptMode,
  posReceiptNumber,
  selectedBundling,
  ropesActivityScope,
  adultCount,
  childCount,
  isSubmitting,
  formError,
  onChangeReceiptMode,
  onChangePosReceiptNumber,
  onGenerateSampleReceipt,
  onChangeBundling,
  onChangeRopesActivityScope,
  onChangeAdultCount,
  onChangeChildCount,
  onOpenDaftarQr,
  onOpenCariEdit,
  onBackToScan,
  onToggleTimeBasedTicketing,
  onToggleAdventureRopesRain,
  onSubmit,
}: WorkerCreateQrFormProps) {
  const totalParticipants = adultCount + childCount;
  const maxCap = config.maxParticipantsCap;
  const canIncrement = totalParticipants < maxCap;
  const isOverCap = totalParticipants > maxCap;

  return (
    <div className="space-y-5">
      {/* Info Card Banner + Cari / Edit Tiket (Figma 193:3020) */}
      <div className="bg-[#EDF6E8]/75 border border-[#DFE8DD] rounded-[12px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-[17px] text-[#183F2A]">
            Cocokkan data pada struk POS
          </h2>
          <p className="text-[13.5px] text-[#263A2F] mt-0.5">
            Pastikan transaksi telah dibayar. Satu nomor struk tidak boleh
            diterbitkan dua kali.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={onOpenDaftarQr}
            className="bg-white hover:bg-[#F7F9F6] border border-[#DFE8DD] text-[#183F2A] font-bold text-[13.5px] px-4 py-2.5 rounded-[11px] cursor-pointer"
          >
            Lihat Daftar QR ({issuedQrCount})
          </button>
          <button
            type="button"
            onClick={onOpenCariEdit}
            className="bg-[#183F2A] hover:bg-[#235439] text-white font-bold text-[13.5px] px-4 py-2.5 rounded-[11px] cursor-pointer"
          >
            Cari / Edit Tiket
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#DFE8DD] rounded-[12px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[13.5px] font-bold text-[#183F2A]">
            Mode Jam Penambahan Tiket:{" "}
            <span
              className={
                config.timeBasedTicketingEnabled
                  ? "text-[#4D8B45]"
                  : "text-[#9C6500]"
              }
            >
              {config.timeBasedTicketingEnabled
                ? `Berbasis Waktu (tutup ${config.parkCloseTimeWib})`
                : "Bebas Jam / 24 Jam (Mode Prototipe)"}
            </span>
          </p>
          <p className="text-[12px] text-[#617368] mt-0.5">
            {config.timeBasedTicketingEnabled
              ? "Penerbitan QR & klaim tiket mengikuti jam tutup operasional harian."
              : "Batas jam tutup dinonaktifkan sementara agar tiket dapat dibuat dan diklaim kapan saja."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={config.timeBasedTicketingEnabled}
          onClick={() =>
            void onToggleTimeBasedTicketing(!config.timeBasedTicketingEnabled)
          }
          className={`shrink-0 px-3.5 py-2 rounded-[10px] text-[12.5px] font-bold border cursor-pointer transition-colors ${
            config.timeBasedTicketingEnabled
              ? "bg-[#FEF6E0] hover:bg-[#fdebb8] border-[#F2C94C] text-[#9C6500]"
              : "bg-[#EDF6E8] hover:bg-[#dceccf] border-[#A8C943]/60 text-[#183F2A]"
          }`}
        >
          {config.timeBasedTicketingEnabled
            ? "Matikan Batas Waktu (24 Jam)"
            : "Aktifkan Batas Waktu"}
        </button>
      </div>

      {config.isPastParkClose && (
        <div
          role="alert"
          className="bg-[#FDECE9] border border-[#C94B3C]/40 text-[#9B2C20] rounded-[12px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13.5px] font-semibold"
        >
          <span>
            Jam operasional penerbitan QR hari ini telah lewat (tutup{" "}
            {config.parkCloseTimeWib}). Tiket QR baru tidak dapat diterbitkan.
          </span>
          <button
            type="button"
            onClick={() => void onToggleTimeBasedTicketing(false)}
            className="shrink-0 bg-white hover:bg-[#FEF6E0] border border-[#C94B3C]/40 text-[#9B2C20] font-bold text-[12px] px-3 py-1.5 rounded-lg cursor-pointer"
          >
            Nonaktifkan Batas Waktu
          </button>
        </div>
      )}

      {config.staff.assignedAttractionId === "adventure-ropes" &&
        config.adventureRopesRainSuspended && (
          <div
            role="alert"
            className="bg-[#FDECE9] border border-[#C94B3C]/40 text-[#9B2C20] rounded-[12px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13.5px] font-semibold"
          >
            <span>
              Wahana Adventure Ropes tidak beroperasi saat hujan demi keamanan saat
              bermain. Penerbitan QR dinonaktifkan sementara.
            </span>
            <button
              type="button"
              onClick={() => void onToggleAdventureRopesRain(false)}
              className="shrink-0 bg-white hover:bg-[#EDF6E8] border border-[#C94B3C]/40 text-[#183F2A] font-bold text-[12px] px-3 py-1.5 rounded-lg cursor-pointer"
            >
              Cuaca Sudah Cerah
            </button>
          </div>
        )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Form Card */}
        <form
          onSubmit={onSubmit}
          aria-labelledby="worker-create-qr-heading"
          className="lg:col-span-8 bg-white border border-[#DFE8DD] rounded-[16px] p-5 md:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3
                id="worker-create-qr-heading"
                className="font-bold text-[21px] text-[#183F2A]"
              >
                Data tiket
              </h3>
              <p className="text-[14px] text-[#617368] mt-0.5">
                Wahana terkunci: <strong>{formAttractionTitle}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={onBackToScan}
              className="bg-[#EDF6E8] hover:bg-[#dceccf] text-[#183F2A] font-bold text-[13px] px-4 py-2 rounded-[10px] border border-[#A8C943]/50 cursor-pointer"
            >
              📷 Scan Struk
            </button>
          </div>

          {/* Radio Toggle: Nomor struk POS vs Tiket Bundling */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between text-[14px] font-semibold text-[#617368] mb-1.5">
                <label
                  htmlFor="worker-mode-pos"
                  className="flex items-center gap-2 cursor-pointer"
                >
                  <input
                    id="worker-mode-pos"
                    type="radio"
                    name="receiptMode"
                    checked={receiptMode === "pos"}
                    onChange={() => onChangeReceiptMode("pos")}
                    className="accent-[#4D8B45] w-4 h-4"
                  />
                  Nomor struk POS *
                </label>
                <button
                  type="button"
                  onClick={onGenerateSampleReceipt}
                  className="text-[11.5px] font-bold text-[#4D8B45] hover:underline cursor-pointer"
                >
                  + Nomor Acak
                </button>
              </div>
              <input
                id="worker-pos-receipt"
                name="posReceiptNumber"
                type="text"
                aria-label="Nomor struk POS"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="done"
                disabled={receiptMode !== "pos"}
                value={posReceiptNumber}
                onChange={(e) => onChangePosReceiptNumber(e.target.value)}
                placeholder={
                  selectedAttraction === "sqp-express"
                    ? "contoh: SQP-6584"
                    : "contoh: 4821"
                }
                className={`w-full h-[47px] px-3.5 rounded-[9px] border text-[15px] font-semibold transition-colors ${
                  receiptMode === "pos"
                    ? "bg-white border-[#DFE8DD] text-[#263A2F]"
                    : "bg-[#E8E8E8] border-[#DFE8DD] text-[#617368]"
                }`}
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="worker-mode-bundling"
                  className="flex items-center gap-2 text-[14px] font-semibold text-[#617368] cursor-pointer"
                >
                  <input
                    id="worker-mode-bundling"
                    type="radio"
                    name="receiptMode"
                    checked={receiptMode === "bundling"}
                    onChange={() => onChangeReceiptMode("bundling")}
                    className="accent-[#4D8B45] w-4 h-4"
                  />
                  Tiket Bundling (Input Manual) *
                </label>
                <span className="rounded-full bg-[#FEF6E0] px-2 py-0.5 text-[10px] font-bold text-[#9C6500]">
                  Tanpa OCR
                </span>
              </div>
              <input
                id="worker-bundling-select"
                name="bundlingName"
                type="text"
                aria-label="Input manual paket tiket bundling"
                disabled={receiptMode !== "bundling"}
                value={selectedBundling}
                onChange={(e) => onChangeBundling(e.target.value)}
                placeholder="Contoh: Bundling Express + Roll Glider"
                className={`w-full h-[47px] px-3.5 rounded-[9px] border text-[14px] font-semibold transition-colors ${
                  receiptMode === "bundling"
                    ? "bg-white border-[#DFE8DD] text-[#263A2F]"
                    : "bg-[#E8E8E8] border-[#DFE8DD] text-[#617368]"
                }`}
              />
            </div>
          </div>

          {/* Activity Scope Selector for Adventure Ropes */}
          {selectedAttraction === "adventure-ropes" && (
            <div className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-[12px] p-4 space-y-2.5">
              <div>
                <p className="font-bold text-[15px] text-[#183F2A]">
                  Cakupan Tiket Adventure Ropes
                </p>
                <p className="text-[12px] text-[#617368]">
                  Pilih apakah tiket mencakup seluruh 3 wahana atau hanya Roll Glider.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeRopesActivityScope("all-three")}
                  className={`rounded-xl border px-3 py-2.5 text-left text-[12.5px] font-bold cursor-pointer transition-colors ${
                    ropesActivityScope === "all-three"
                      ? "border-[#4D8B45] bg-[#EDF6E8] text-[#183F2A]"
                      : "border-[#DFE8DD] bg-white text-[#617368]"
                  }`}
                >
                  <p>Adventure Ropes (3 Wahana)</p>
                  <p className="text-[11px] font-medium mt-0.5">
                    Kiddy Rope (KR) · Rope Course (RC) · Roll Glider (RG)
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeRopesActivityScope("roll-glider-only")}
                  className={`rounded-xl border px-3 py-2.5 text-left text-[12.5px] font-bold cursor-pointer transition-colors ${
                    ropesActivityScope === "roll-glider-only"
                      ? "border-[#4D8B45] bg-[#EDF6E8] text-[#183F2A]"
                      : "border-[#DFE8DD] bg-white text-[#617368]"
                  }`}
                >
                  <p>Roll Glider Saja</p>
                  <p className="text-[11px] font-medium mt-0.5">
                    Hanya membuka antrean Roll Glider (RG)
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* Participant Steppers (bounded by active backend maxParticipantsCap) */}
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ParticipantStepper
                label="Jumlah dewasa *"
                count={adultCount}
                canIncrement={canIncrement}
                onDecrement={() =>
                  onChangeAdultCount((v) => Math.max(0, v - 1))
                }
                onIncrement={() =>
                  onChangeAdultCount((v) => (canIncrement ? v + 1 : v))
                }
              />
              <ParticipantStepper
                label="Jumlah anak *"
                count={childCount}
                canIncrement={canIncrement}
                onDecrement={() =>
                  onChangeChildCount((v) => Math.max(0, v - 1))
                }
                onIncrement={() =>
                  onChangeChildCount((v) => (canIncrement ? v + 1 : v))
                }
              />
            </div>
            <p className="text-[12px] text-[#617368]">
              Batas maksimal per struk:{" "}
              <strong className="text-[#183F2A]">
                {maxCap} orang
              </strong>{" "}
              (mode <code>{config.capMode}</code>).
            </p>
          </div>

          {/* Verification Notice (Figma 649:931) */}
          <div className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-[10px] px-4 py-3.5 flex items-center gap-3 text-[#183F2A]">
            <span className="w-6 h-6 rounded-full border border-[#183F2A] flex items-center justify-center font-bold text-[13px] shrink-0">
              !
            </span>
            <div className="text-[13px]">
              <p className="font-semibold">
                Periksa kesesuaian jumlah tiket dengan struk POS.
              </p>
              <p className="text-[#617368]">
                QR berlaku hari ini hingga tutup wahana:{" "}
                <strong>{config.parkCloseTimeWib}</strong>.
              </p>
            </div>
          </div>

          {(formError || isOverCap) && (
            <div
              role="alert"
              className="bg-[#FDECE9] border border-[#C94B3C]/40 text-[#9B2C20] rounded-[10px] px-4 py-3 text-[13.5px] font-semibold"
            >
              {formError ||
                `Total peserta (${totalParticipants}) melebihi batas maksimal ${maxCap} orang.`}
            </div>
          )}

          <button
            type="submit"
            disabled={
              isSubmitting ||
              totalParticipants === 0 ||
              isOverCap ||
              config.isPastParkClose ||
              (config.staff.assignedAttractionId === "adventure-ropes" &&
                config.adventureRopesRainSuspended)
            }
            className="w-full h-[53px] bg-[#4D8B45] hover:bg-[#3d7236] disabled:opacity-50 text-white font-bold text-[16px] rounded-[11px] shadow-xs transition-colors cursor-pointer"
          >
            {isSubmitting
              ? "Menyimpan ke PostgreSQL & Membuat QR..."
              : "Periksa & Buat Tiket"}
          </button>
        </form>

        {/* Right Transaction Summary Card (Figma 193:3039) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-[#DFE8DD] rounded-[16px] p-5 md:p-6 space-y-4">
            <h3 className="font-bold text-[19px] text-[#183F2A]">
              Ringkasan transaksi
            </h3>

            <div className="pt-2 border-b border-[#DFE8DD] pb-4">
              <p className="text-[14px] text-[#617368]">Nomor struk</p>
              <p className="font-bold text-[16px] text-[#263A2F] mt-1">
                {receiptMode === "pos"
                  ? posReceiptNumber || "-"
                  : "Paket Bundling Otomatis"}
              </p>
            </div>

            <div className="border-b border-[#DFE8DD] pb-4">
              <p className="text-[14px] text-[#617368]">Total peserta</p>
              <p className="font-bold text-[29px] text-[#183F2A] mt-1 flex items-center gap-2">
                <span>
                  {totalParticipants} / {maxCap} orang
                </span>
              </p>
              <p className="text-[15px] text-[#263A2F] mt-1">
                {adultCount} dewasa · {childCount} anak
              </p>
            </div>

            <div className="text-[12.5px] text-[#617368]">
              {config.timeBasedTicketingEnabled ? (
                <>
                  Setelah dibuat, QR tersimpan di PostgreSQL dengan status{" "}
                  <strong className="text-[#4D8B45]">AVAILABLE</strong> hingga
                  dipindai visitor atau kedaluwarsa pukul{" "}
                  <strong>{config.parkCloseTimeWib}</strong>.
                </>
              ) : (
                <>
                  Mode <strong className="text-[#9C6500]">Bebas Jam (24 Jam)</strong>{" "}
                  aktif — QR tersimpan dengan status{" "}
                  <strong className="text-[#4D8B45]">AVAILABLE</strong> tanpa
                  kedaluwarsa jam tutup harian.
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToScan}
            className="w-full h-[50px] bg-white hover:bg-[#EDF6E8] border border-[#DFE8DD] text-[#183F2A] font-bold text-[14px] rounded-[14px] cursor-pointer"
          >
            ← Kembali ke Scan Struk
          </button>
        </div>
      </div>
    </div>
  );
}
