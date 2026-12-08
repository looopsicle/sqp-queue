"use client";

import React from "react";
import { AttractionId } from "../../data/visitorData";

interface WorkerPemeriksaanViewProps {
  attractionId: AttractionId;
  onGoToCatatKendala: () => void;
}

/**
 * Purely visual visitor ticket inspection guide matching Figma 193:4054 / 193:4319 / 193:4584.
 * Intentionally has no validation/approval CTA when valid.
 */
export function WorkerPemeriksaanView({
  attractionId,
  onGoToCatatKendala,
}: WorkerPemeriksaanViewProps) {
  const rideHint =
    attractionId === "wall-climbing"
      ? "Wall Climbing Free Pass sesuai lokasi"
      : attractionId === "adventure-ropes"
      ? "Adventure Rope / Roll Glider sesuai lokasi"
      : "SQP Express sesuai lokasi";

  const checklistItems = [
    {
      num: "01",
      title: "Status tiket sudah USED",
      detail:
        "Pastikan pengunjung telah menekan Use Ticket pada aplikasi sebelum masuk area naik wahana.",
    },
    {
      num: "02",
      title: `Wahana/aktivitas sesuai (${rideHint})`,
      detail:
        "Cocokkan nama wahana pada kartu tiket visitor dengan pos jaga petugas saat ini.",
    },
    {
      num: "03",
      title: "Jumlah dan nama peserta sesuai",
      detail:
        "Cocokkan jumlah dewasa/anak yang tampil pada layar visitor dengan rombongan yang hadir.",
    },
    {
      num: "04",
      title: "Giliran, batch, atau sesi sudah dipanggil",
      detail:
        "Pastikan nomor giliran / batch / slot pengunjung sudah masuk status CALLED di Monitoring Antrean.",
    },
  ];

  return (
    <div className="space-y-5">
      {/* Info Banner (Figma 193:4086) */}
      <div className="bg-[#EDF6E8]/75 border border-[#DFE8DD] rounded-[14px] p-4">
        <h2 className="font-bold text-[17px] text-[#183F2A]">
          Tidak perlu scan QR atau klik validasi lagi
        </h2>
        <p className="text-[13.5px] text-[#263A2F] mt-0.5">
          Petugas cukup mencocokkan halaman konfirmasi Use Ticket di layar
          pengunjung secara visual.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Checklist Card (Figma 193:4089) */}
        <div className="lg:col-span-8 bg-white border border-[#DFE8DD] rounded-[16px] p-6 space-y-5">
          <h3 className="font-bold text-[20px] text-[#183F2A]">
            Apa yang perlu diperiksa?
          </h3>

          <div className="space-y-4">
            {checklistItems.map((item) => (
              <div
                key={item.num}
                className="flex items-start gap-4 p-3.5 rounded-2xl bg-[#F7F9F6] border border-[#DFE8DD]"
              >
                <span className="bg-[#EDF6E8] border border-[#A8C943]/60 text-[#183F2A] font-extrabold text-[14px] px-3 py-1 rounded-xl shrink-0">
                  {item.num}
                </span>
                <div>
                  <p className="font-bold text-[15.5px] text-[#183F2A]">
                    {item.title}
                  </p>
                  <p className="text-[13px] text-[#617368] mt-0.5">
                    {item.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Outcome Panel (Figma 193:4103) */}
        <div className="lg:col-span-4 bg-white border border-[#DFE8DD] rounded-[16px] p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <h3 className="font-bold text-[18px] text-[#183F2A]">
              Jika semuanya sesuai
            </h3>

            <div className="bg-[#EDF6E8] border border-[#A8C943]/60 rounded-[14px] p-4 space-y-1.5">
              <p className="font-bold text-[16px] text-[#183F2A]">
                Izinkan pengunjung masuk.
              </p>
              <p className="text-[13.5px] text-[#263A2F]">
                Tidak perlu klik tombol validasi lain pada dashboard.
              </p>
            </div>

            <div className="h-px bg-[#DFE8DD]" />

            <div className="space-y-1.5">
              <h4 className="font-bold text-[17px] text-[#183F2A]">
                Jika ada ketidaksesuaian
              </h4>
              <p className="text-[13.5px] text-[#263A2F]">
                Jangan izinkan masuk terlebih dahulu.
              </p>
              <p className="text-[13.5px] text-[#617368]">
                Catat kasus untuk tindak lanjut resmi supervisor.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onGoToCatatKendala}
              className="w-full h-[52px] bg-[#C94B3C] hover:bg-[#a83b2d] text-white font-bold text-[15px] rounded-[12px] cursor-pointer transition-colors"
            >
              Catat Kendala
            </button>
            <p className="text-center text-[12px] text-[#617368]">
              Tiket USED tidak direset otomatis.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
