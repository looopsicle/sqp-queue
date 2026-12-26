"use client";

import React from "react";
import { AttractionId } from "../../data/visitorData";
import { RideOperationalStatus } from "../../data/dbTypes";
import {
  WorkerBuatTiketSubView,
  WorkerNavTab,
  WorkerPemeriksaanSubView,
  getWorkerAttractionMeta,
} from "./workerTypes";

interface WorkerTopBarProps {
  attractionId: AttractionId;
  activeTab: WorkerNavTab;
  buatTiketSubView: WorkerBuatTiketSubView;
  pemeriksaanSubView: WorkerPemeriksaanSubView;
  operationalStatus: RideOperationalStatus;
  onNavigateBack?: () => void;
  onOpenMobileMenu?: () => void;
}

/**
 * Top app bar for the Worker Staff Portal matching Figma 4:3 headers.
 */
export function WorkerTopBar({
  attractionId,
  activeTab,
  buatTiketSubView,
  pemeriksaanSubView,
  operationalStatus,
  onNavigateBack,
  onOpenMobileMenu,
}: WorkerTopBarProps) {
  const meta = getWorkerAttractionMeta(attractionId);

  let title = `Beranda Petugas`;
  let subtitle = meta.operationalSubtitle;

  if (activeTab === "buat-tiket") {
    if (buatTiketSubView === "result") {
      title = "QR Klaim Tiket";
      subtitle = "Tiket berhasil diterbitkan dan siap diklaim visitor via QR";
    } else if (buatTiketSubView === "edit") {
      title = "Cari & Edit Tiket Visitor";
      subtitle =
        "Perubahan hanya diperbolehkan pada tiket AVAILABLE atau CLAIMED (belum USED/EXPIRED)";
    } else if (buatTiketSubView === "daftar") {
      title = `Daftar QR Terbit — ${meta.attractionLabel}`;
      subtitle = "Rekap tiket QR tersimpan di PostgreSQL beserta batas kadaluarsa WIB";
    } else {
      title = `Buat Tiket — ${meta.attractionLabel}`;
      subtitle =
        buatTiketSubView === "scan"
          ? "Scan struk POS via kamera/foto (OCR Hybrid) atau beralih ke Input Manual"
          : "Transaksi dari struk POS; pembayaran tetap dilakukan di kasir POS SQP";
    }
  } else if (activeTab === "monitoring") {
    title = "Monitoring Antrean";
    subtitle = `Pemanggilan antrean otomatis oleh sistem · ${meta.attractionLabel}`;
  } else if (activeTab === "pemeriksaan") {
    if (pemeriksaanSubView === "kendala") {
      title = "Catat Kendala Tiket";
      subtitle =
        "Catatan pemeriksaan untuk penanganan supervisor (status PENDING_SUPERVISOR)";
    } else {
      title = "Pemeriksaan Pengunjung";
      subtitle = "Periksa konfirmasi Use Ticket pada layar pengunjung";
    }
  } else if (activeTab === "riwayat") {
    title = "Riwayat & Laporan";
    subtitle = `Rekap operasional ${meta.attractionLabel}`;
  }

  const showBackButton =
    Boolean(onNavigateBack) &&
    ((activeTab === "buat-tiket" &&
      (buatTiketSubView === "result" ||
        buatTiketSubView === "edit" ||
        buatTiketSubView === "daftar")) ||
      (activeTab === "pemeriksaan" && pemeriksaanSubView === "kendala"));

  const statusClasses =
    operationalStatus === "BUKA"
      ? "bg-[#EDF6E8] text-[#4D8B45] border-[#A8C943]/50"
      : operationalStatus === "JEDA"
      ? "bg-[#FEF6E0] text-[#9C6500] border-[#F2C94C]/60"
      : "bg-[#FDECE9] text-[#9B2C20] border-[#C94B3C]/40";

  return (
    <header className="sticky top-0 z-20 bg-white border-b border-[#DFE8DD] px-4 md:px-7 py-3 md:py-4 flex items-center justify-between gap-2.5 md:gap-3">
      <div className="flex items-center gap-2.5 md:gap-3 min-w-0">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Buka menu petugas dan ganti wahana"
            className="md:hidden w-10 h-10 rounded-xl bg-[#EDF6E8] hover:bg-[#dceccf] border border-[#DFE8DD] text-[#183F2A] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.2}
              className="h-5 w-5"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 6h16M4 12h16M4 18h16"
              />
            </svg>
          </button>
        )}
        {showBackButton && onNavigateBack && (
          <button
            type="button"
            onClick={onNavigateBack}
            className="bg-[#F7F9F6] hover:bg-[#EDF6E8] border border-[#DFE8DD] text-[#183F2A] font-bold text-[13px] md:text-[13.5px] px-3 md:px-4 py-2 rounded-xl cursor-pointer shrink-0"
          >
            ←
            <span className="hidden sm:inline"> Kembali</span>
          </button>
        )}
        <div className="min-w-0">
          <h1 className="font-bold text-[18px] md:text-[24px] text-[#183F2A] leading-tight truncate">
            {title}
          </h1>
          <p className="hidden sm:block text-[12.5px] md:text-[13.5px] text-[#617368] mt-0.5 truncate">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
        <span
          className={`border font-extrabold text-[11.5px] md:text-[12px] px-3 py-1 rounded-full ${statusClasses}`}
        >
          {operationalStatus}
        </span>
        <span className="hidden sm:inline-block bg-[#EDF6E8] text-[#183F2A] font-bold text-[12px] md:text-[13px] px-3 md:px-4 py-1 md:py-1.5 rounded-full">
          {meta.headerBadgeLabel}
        </span>
      </div>
    </header>
  );
}
