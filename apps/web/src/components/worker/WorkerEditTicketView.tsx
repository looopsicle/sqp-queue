"use client";

import React, { useState } from "react";
import {
  WorkerConfigPayload,
  WorkerQrTicketRecord,
} from "../../data/dbTypes";
import { ModalDialog } from "../ModalDialog";
import { WorkerConfirmModal } from "./WorkerConfirmModal";
import { EDIT_REASON_CATEGORIES } from "./workerTypes";

interface WorkerEditTicketViewProps {
  config: WorkerConfigPayload;
  onQrUpdated: (qr: WorkerQrTicketRecord, qrs: WorkerQrTicketRecord[]) => void;
  onGoToCatatKendala: (prefillRef?: string) => void;
}

/**
 * Cari & Edit Tiket Visitor view (Figma 193:4769 / 193:4825) +
 * mandatory Pop Up Alasan Edit (193:6011) + Perubahan Disimpan (193:4924).
 */
export function WorkerEditTicketView({
  config,
  onQrUpdated,
  onGoToCatatKendala,
}: WorkerEditTicketViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [foundQr, setFoundQr] = useState<WorkerQrTicketRecord | null>(null);
  const [editable, setEditable] = useState(false);
  const [lockReason, setLockReason] = useState<string | null>(null);

  const [adultCount, setAdultCount] = useState(0);
  const [childCount, setChildCount] = useState(0);

  // Reason Modal (193:6011)
  const [showReasonModal, setShowReasonModal] = useState(false);
  const [reasonCategory, setReasonCategory] = useState(
    EDIT_REASON_CATEGORIES[0] || "Salah input jumlah peserta"
  );
  const [reasonNote, setReasonNote] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Saved Success Modal (193:4924)
  const [showSavedModal, setShowSavedModal] = useState(false);

  const maxCap = config.maxParticipantsCap;
  const totalParticipants = adultCount + childCount;
  const canIncrement = totalParticipants < maxCap;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSearchError("Masukkan nomor struk POS atau kode QR.");
      return;
    }

    setIsSearching(true);
    setSearchError(null);
    setFoundQr(null);
    setLockReason(null);

    try {
      const res = await fetch(
        `/api/worker/qr/search?q=${encodeURIComponent(q)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        error?: string;
        qr?: WorkerQrTicketRecord;
        editable?: boolean;
        lockReason?: string;
      };

      if (!res.ok || !data.qr) {
        setSearchError(data.error || "Tiket tidak ditemukan.");
        return;
      }

      setFoundQr(data.qr);
      setEditable(Boolean(data.editable));
      setLockReason(data.lockReason || null);
      setAdultCount(data.qr.adultCount);
      setChildCount(data.qr.childCount);
    } catch {
      setSearchError("Gagal menghubungi server database.");
    } finally {
      setIsSearching(false);
    }
  };

  const handleOpenReasonModal = () => {
    setModalError(null);
    setReasonNote("");
    setShowReasonModal(true);
  };

  const handleConfirmSaveWithReason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!foundQr) return;
    if (reasonNote.trim().length < 5) {
      setModalError("Catatan alasan edit minimal 5 karakter.");
      return;
    }

    setIsSavingEdit(true);
    setModalError(null);
    try {
      const res = await fetch(`/api/worker/qr/${encodeURIComponent(foundQr.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adultCount,
          childCount,
          reasonCategory,
          reasonNote: reasonNote.trim(),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        qr?: WorkerQrTicketRecord;
        qrs?: WorkerQrTicketRecord[];
      };

      if (!res.ok || !data.qr) {
        setModalError(data.error || "Gagal menyimpan perubahan.");
        return;
      }

      setFoundQr(data.qr);
      setAdultCount(data.qr.adultCount);
      setChildCount(data.qr.childCount);
      setShowReasonModal(false);
      setShowSavedModal(true);
      if (data.qrs) {
        onQrUpdated(data.qr, data.qrs);
      }
    } catch {
      setModalError("Koneksi gagal saat menyimpan perubahan.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Info Banner (Figma 193:4803) */}
      <div className="bg-[#EDF6E8]/75 border border-[#DFE8DD] rounded-[14px] p-4">
        <h2 className="font-bold text-[17px] text-[#183F2A]">
          Hak edit mengikuti status tiket
        </h2>
        <p className="text-[13.5px] text-[#263A2F] mt-0.5">
          Tiket <strong>AVAILABLE</strong> atau <strong>CLAIMED</strong> dapat
          diedit (sinkron otomatis ke akun visitor). Tiket <strong>USED</strong>{" "}
          atau <strong>EXPIRED</strong> terkunci dan harus melalui{" "}
          <strong>Catat Kendala</strong>.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Lookup & Edit Form Card (Figma 193:4806) */}
        <div className="lg:col-span-8 bg-white border border-[#DFE8DD] rounded-[16px] p-5 md:p-6 space-y-5">
          <h3 className="font-bold text-[20px] text-[#183F2A]">
            Cari data tiket ({config.rideDisplayName})
          </h3>

          <form onSubmit={handleSearch} className="space-y-2.5">
            <label
              htmlFor="edit-ticket-search-input"
              className="block text-[13.5px] font-semibold text-[#617368]"
            >
              Nomor struk POS / Kode Klaim *
            </label>
            <div className="flex gap-2.5">
              <input
                id="edit-ticket-search-input"
                name="posReceiptQuery"
                type="text"
                required
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                enterKeyHint="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="contoh: 3569 atau SQP-CLAIM-..."
                className="flex-1 h-[47px] px-3.5 rounded-[10px] border border-[#DFE8DD] bg-white text-[#183F2A] font-semibold text-[15px]"
              />
              <button
                type="submit"
                disabled={isSearching}
                className="h-[47px] px-6 bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[14px] rounded-[10px] shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isSearching ? "Mencari..." : "Cari"}
              </button>
            </div>
          </form>

          {searchError && (
            <div
              role="alert"
              className="bg-[#FDECE9] border border-[#C94B3C]/40 text-[#9B2C20] rounded-[10px] px-4 py-3 text-[13.5px] font-semibold"
            >
              {searchError}
            </div>
          )}

          {foundQr && (
            <div className="pt-4 border-t border-[#DFE8DD] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[12.5px] text-[#617368]">Data ditemukan</p>
                  <p className="font-extrabold text-[18px] text-[#183F2A]">
                    {foundQr.activityName} · Struk #{foundQr.posReceiptNumber}
                  </p>
                  <p className="font-mono text-[12px] text-[#4D8B45]">
                    {foundQr.claimCode}
                    {foundQr.claimedByUsername
                      ? ` · Diklaim oleh ${foundQr.claimedByUsername}`
                      : ""}
                  </p>
                </div>

                <span
                  className={`font-extrabold text-[12px] px-3.5 py-1 rounded-full ${
                    foundQr.visitorQueueStatus === "used"
                      ? "bg-[#183F2A] text-white"
                      : foundQr.status === "EXPIRED"
                      ? "bg-[#C94B3C] text-white"
                      : foundQr.status === "CLAIMED"
                      ? "bg-[#F28C28] text-white"
                      : "bg-[#4D8B45] text-white"
                  }`}
                >
                  {foundQr.visitorQueueStatus === "used"
                    ? "USED"
                    : foundQr.status}
                </span>
              </div>

              {!editable && lockReason ? (
                <div
                  role="alert"
                  className="bg-[#FDECE9] border border-[#C94B3C]/40 rounded-[12px] p-4 space-y-3"
                >
                  <p className="text-[13.5px] font-semibold text-[#9B2C20]">
                    {lockReason}
                  </p>
                  <button
                    type="button"
                    onClick={() => onGoToCatatKendala(foundQr.posReceiptNumber)}
                    className="bg-[#C94B3C] hover:bg-[#a83b2d] text-white font-bold text-[13px] px-4 py-2 rounded-xl cursor-pointer"
                  >
                    Catat Kendala untuk Struk Ini →
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-xl p-3.5 flex items-center justify-between">
                      <span className="font-semibold text-[14.5px] text-[#183F2A]">
                        Dewasa
                      </span>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          aria-label="Kurangi jumlah dewasa"
                          onClick={() =>
                            setAdultCount((v) => Math.max(0, v - 1))
                          }
                          className="w-8 h-8 rounded-lg bg-white border border-[#DFE8DD] font-bold text-[#183F2A] cursor-pointer"
                        >
                          −
                        </button>
                        <span className="w-7 text-center font-bold text-[16px]">
                          {adultCount}
                        </span>
                        <button
                          type="button"
                          aria-label="Tambah jumlah dewasa"
                          disabled={!canIncrement}
                          onClick={() =>
                            setAdultCount((v) => (canIncrement ? v + 1 : v))
                          }
                          className="w-8 h-8 rounded-lg bg-white border border-[#DFE8DD] disabled:opacity-40 font-bold text-[#183F2A] cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-xl p-3.5 flex items-center justify-between">
                      <span className="font-semibold text-[14.5px] text-[#183F2A]">
                        Anak
                      </span>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          aria-label="Kurangi jumlah anak"
                          onClick={() =>
                            setChildCount((v) => Math.max(0, v - 1))
                          }
                          className="w-8 h-8 rounded-lg bg-white border border-[#DFE8DD] font-bold text-[#183F2A] cursor-pointer"
                        >
                          −
                        </button>
                        <span className="w-7 text-center font-bold text-[16px]">
                          {childCount}
                        </span>
                        <button
                          type="button"
                          aria-label="Tambah jumlah anak"
                          disabled={!canIncrement}
                          onClick={() =>
                            setChildCount((v) => (canIncrement ? v + 1 : v))
                          }
                          className="w-8 h-8 rounded-lg bg-white border border-[#DFE8DD] disabled:opacity-40 font-bold text-[#183F2A] cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="text-[12.5px] text-[#617368]">
                    Total baru:{" "}
                    <strong className="text-[#183F2A]">
                      {totalParticipants} / {maxCap} orang
                    </strong>{" "}
                    (sebelumnya {foundQr.totalParticipants} orang).
                  </p>

                  <button
                    type="button"
                    disabled={
                      totalParticipants <= 0 || totalParticipants > maxCap
                    }
                    onClick={handleOpenReasonModal}
                    className="w-full h-[52px] bg-[#4D8B45] hover:bg-[#3d7236] disabled:opacity-50 text-white font-bold text-[15px] rounded-[12px] cursor-pointer"
                  >
                    Simpan Perubahan
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Rules Card (Figma 193:4819) */}
        <div className="lg:col-span-4 bg-white border border-[#DFE8DD] rounded-[16px] p-5 md:p-6 space-y-4">
          <h3 className="font-bold text-[18px] text-[#183F2A]">
            Sebelum menyimpan
          </h3>
          <ul className="space-y-3 text-[13.5px] text-[#263A2F]">
            <li>• Cocokkan bukti struk POS fisik</li>
            <li>• Pastikan nomor tidak duplikat</li>
            <li>• Periksa status penggunaan tiket (bukan USED/EXPIRED)</li>
            <li>• Wajib isi Alasan Edit untuk dicatat di Riwayat &amp; Laporan</li>
          </ul>
        </div>
      </div>

      {/* Pop Up Alasan Edit (Figma 193:6011) */}
      <ModalDialog
        open={showReasonModal}
        onClose={() => setShowReasonModal(false)}
        ariaLabelledBy="edit-reason-modal-title"
        className="bg-white w-full max-w-[540px] rounded-[24px] p-6 md:p-7 shadow-2xl border border-[#DFE8DD]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#DFE8DD] pb-3">
          <div>
            <h2
              id="edit-reason-modal-title"
              className="font-bold text-[20px] text-[#183F2A]"
            >
              Alasan Pengeditan Tiket
            </h2>
            <p className="text-[13px] text-[#617368] mt-0.5">
              Struk #{foundQr?.posReceiptNumber} · {foundQr?.totalParticipants}{" "}
              → {totalParticipants} peserta
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup dialog alasan edit"
            onClick={() => setShowReasonModal(false)}
            className="w-8 h-8 rounded-full bg-[#F7F9F6] text-[#183F2A] font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleConfirmSaveWithReason} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="edit-reason-category"
              className="block text-[13px] font-bold text-[#183F2A] mb-1.5"
            >
              Kategori alasan edit *
            </label>
            <select
              id="edit-reason-category"
              name="reasonCategory"
              value={reasonCategory}
              onChange={(e) => setReasonCategory(e.target.value)}
              className="w-full h-[46px] px-3 rounded-[10px] border border-[#DFE8DD] bg-white text-[#183F2A] font-semibold text-[14px]"
            >
              {EDIT_REASON_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="edit-reason-note"
              className="block text-[13px] font-bold text-[#183F2A] mb-1.5"
            >
              Catatan detail petugas *
            </label>
            <textarea
              id="edit-reason-note"
              name="reasonNote"
              required
              rows={3}
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
              placeholder="Contoh: Pengunjung menambah 1 anak pada struk POS yang sama..."
              className="w-full p-3 rounded-[10px] border border-[#DFE8DD] bg-white text-[#183F2A] text-[14px]"
            />
          </div>

          {modalError && (
            <p
              role="alert"
              className="bg-[#FDECE9] text-[#9B2C20] text-[13px] font-semibold px-3 py-2 rounded-xl"
            >
              {modalError}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowReasonModal(false)}
              className="h-[48px] bg-[#F7F9F6] hover:bg-[#EDF6E8] border border-[#DFE8DD] text-[#617368] font-bold text-[14px] rounded-[11px] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSavingEdit}
              className="h-[48px] bg-[#4D8B45] hover:bg-[#3d7236] disabled:opacity-50 text-white font-bold text-[14px] rounded-[11px] cursor-pointer"
            >
              {isSavingEdit ? "Menyimpan..." : "Kirim & Simpan"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Popup / Perubahan disimpan (Figma 193:4924) */}
      <WorkerConfirmModal
        open={showSavedModal}
        badgeText="INFORMASI"
        badgeTone="info"
        title="Perubahan disimpan"
        description="Riwayat perubahan tiket dan penyesuaian data visitor tercatat dalam sistem PostgreSQL."
        confirmLabel="Selesai"
        onConfirm={() => setShowSavedModal(false)}
        onCancel={() => setShowSavedModal(false)}
      />
    </div>
  );
}
