"use client";

import React, { useState } from "react";
import { WorkerConfigPayload } from "../../data/dbTypes";
import { WorkerConfirmModal } from "./WorkerConfirmModal";
import { INCIDENT_TYPE_OPTIONS } from "./workerTypes";

interface WorkerCatatKendalaViewProps {
  config: WorkerConfigPayload;
  initialReference?: string;
  onIncidentSaved: () => void;
}

/**
 * Catat Kendala Tiket form (Figma 193:4116 / 193:4381 / 193:4646) +
 * Kendala Dicatat confirmation modal (193:4917).
 */
export function WorkerCatatKendalaView({
  config,
  initialReference = "",
  onIncidentSaved,
}: WorkerCatatKendalaViewProps) {
  const [referenceNumber, setReferenceNumber] = useState(initialReference);
  const [incidentType, setIncidentType] = useState(
    INCIDENT_TYPE_OPTIONS[0] || "Jumlah peserta tidak sesuai"
  );
  const [staffNotes, setStaffNotes] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSavedPopup, setShowSavedPopup] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!referenceNumber.trim() || staffNotes.trim().length < 3) {
      setErrorMsg(
        "Nomor struk/referensi tiket dan catatan petugas wajib diisi."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/worker/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceNumber: referenceNumber.trim(),
          incidentType,
          staffNotes: staffNotes.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal menyimpan laporan kendala.");
        return;
      }

      setReferenceNumber("");
      setStaffNotes("");
      setShowSavedPopup(true);
      onIncidentSaved();
    } catch {
      setErrorMsg("Koneksi ke PostgreSQL gagal.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Info Banner (Figma 193:4150) */}
      <div className="bg-[#FDECE9]/80 border border-[#C94B3C]/35 rounded-[14px] p-4">
        <h2 className="font-bold text-[17px] text-[#9B2C20]">
          Laporan kendala — akses masuk ditunda
        </h2>
        <p className="text-[13.5px] text-[#6D1E15] mt-0.5">
          Jika data tidak cocok, jangan izinkan pengunjung masuk. Laporan
          diteruskan ke supervisor dengan status <strong>PENDING_SUPERVISOR</strong>.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Incident Form Card (Figma 193:4153) */}
        <form
          onSubmit={handleSubmit}
          aria-labelledby="incident-form-heading"
          className="lg:col-span-8 bg-white border border-[#DFE8DD] rounded-[16px] p-5 md:p-6 space-y-4"
        >
          <h3
            id="incident-form-heading"
            className="font-bold text-[20px] text-[#183F2A]"
          >
            Informasi kasus ({config.rideDisplayName})
          </h3>

          <div>
            <label
              htmlFor="incident-ref-input"
              className="block text-[13.5px] font-semibold text-[#617368] mb-1.5"
            >
              Nomor struk / referensi tiket *
            </label>
            <input
              id="incident-ref-input"
              name="referenceNumber"
              type="text"
              required
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="next"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder="contoh: 3569 atau SQP-CLAIM-..."
              className="w-full h-[47px] px-3.5 rounded-[10px] border border-[#DFE8DD] bg-white text-[#183F2A] font-semibold text-[15px]"
            />
          </div>

          <div>
            <label
              htmlFor="incident-type-select"
              className="block text-[13.5px] font-semibold text-[#617368] mb-1.5"
            >
              Jenis kendala *
            </label>
            <select
              id="incident-type-select"
              name="incidentType"
              value={incidentType}
              onChange={(e) => setIncidentType(e.target.value)}
              className="w-full h-[47px] px-3 rounded-[10px] border border-[#DFE8DD] bg-white text-[#183F2A] font-semibold text-[14.5px]"
            >
              {INCIDENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="incident-notes-textarea"
              className="block text-[13.5px] font-semibold text-[#617368] mb-1.5"
            >
              Catatan petugas *
            </label>
            <textarea
              id="incident-notes-textarea"
              name="staffNotes"
              required
              rows={3}
              value={staffNotes}
              onChange={(e) => setStaffNotes(e.target.value)}
              placeholder="Contoh: Mohon pemeriksaan supervisor, jumlah peserta pada layar 2 sedangkan hadir 4 orang."
              className="w-full p-3.5 rounded-[10px] border border-[#DFE8DD] bg-white text-[#183F2A] text-[14.5px]"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="bg-[#FDECE9] border border-[#C94B3C]/40 text-[#9B2C20] rounded-[10px] px-4 py-3 text-[13.5px] font-semibold"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-[52px] bg-[#C94B3C] hover:bg-[#a83b2d] disabled:opacity-50 text-white font-bold text-[15px] rounded-[12px] cursor-pointer"
          >
            {isSubmitting
              ? "Menyimpan Laporan Kendala..."
              : "Simpan & Teruskan Kendala"}
          </button>
        </form>

        {/* Right Procedure Card (Figma 193:4166) */}
        <div className="lg:col-span-4 bg-white border border-[#DFE8DD] rounded-[16px] p-5 md:p-6 space-y-4">
          <h3 className="font-bold text-[19px] text-[#183F2A]">
            Langkah petugas
          </h3>

          <ol className="space-y-3 text-[14px] text-[#263A2F] font-semibold">
            <li>1. Tahan akses masuk pengunjung</li>
            <li>2. Cocokkan ulang data pengunjung &amp; struk POS</li>
            <li>3. Catat alasan kendala di formulir ini</li>
            <li>4. Hubungi supervisor untuk tindak lanjut</li>
          </ol>

          <div className="bg-[#FDECE9] border border-[#C94B3C]/35 rounded-[12px] p-3.5 text-[13px] font-bold text-[#9B2C20]">
            Jangan aktifkan ulang tiket USED tanpa proses resmi supervisor.
          </div>
        </div>
      </div>

      {/* Popup / Kendala dicatat (Figma 193:4917) */}
      <WorkerConfirmModal
        open={showSavedPopup}
        badgeText="INFORMASI"
        badgeTone="info"
        title="Kendala dicatat"
        description="Catatan telah diteruskan dengan status PENDING_SUPERVISOR dan tercatat dalam Riwayat & Laporan."
        confirmLabel="Selesai"
        onConfirm={() => setShowSavedPopup(false)}
        onCancel={() => setShowSavedPopup(false)}
      />
    </div>
  );
}
