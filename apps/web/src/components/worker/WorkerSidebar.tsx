"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { StaffProfilePublic } from "../../data/dbTypes";
import { WorkerNavTab, getWorkerAttractionMeta } from "./workerTypes";

interface WorkerSidebarProps {
  staff: StaffProfilePublic;
  canIssueQr: boolean;
  activeTab: WorkerNavTab;
  onSelectTab: (tab: WorkerNavTab) => void;
  onRequestLogout: () => void;
}

/**
 * Role-locked left navigation sidebar matching Figma 4:3 (193:2794 / 193:2859 / 193:2924).
 * - Wall Climbing omits "Buat Tiket" completely (4 tabs, Free Pass only).
 * - Ride selection is locked strictly to the logged-in worker's assignedAttractionId.
 */
export function WorkerSidebar({
  staff,
  canIssueQr,
  activeTab,
  onSelectTab,
  onRequestLogout,
}: WorkerSidebarProps) {
  const meta = getWorkerAttractionMeta(staff.assignedAttractionId);

  const navItems: { id: WorkerNavTab; label: string }[] = canIssueQr
    ? [
        { id: "beranda", label: "Beranda" },
        { id: "buat-tiket", label: "Buat Tiket" },
        { id: "monitoring", label: "Monitoring" },
        { id: "pemeriksaan", label: "Pemeriksaan" },
        { id: "riwayat", label: "Riwayat" },
      ]
    : [
        { id: "beranda", label: "Beranda" },
        { id: "monitoring", label: "Monitoring" },
        { id: "pemeriksaan", label: "Pemeriksaan" },
        { id: "riwayat", label: "Riwayat" },
      ];

  return (
    <aside className="w-full md:w-[232px] bg-[#4D8B45] text-white flex flex-col justify-between shrink-0 shadow-md">
      <div className="p-4">
        <div className="flex items-center justify-between md:block">
          <div>
            <Image
              src="/assets/worker/sqp-park-logo.png"
              alt="SQP Park"
              width={165}
              height={55}
              priority
              className="w-[165px] h-[55px] object-contain -ml-1"
            />
            <p className="mt-1.5 pl-1 text-[13px] leading-[18px] font-bold text-[#A8C943] uppercase">
              STAFF PORTAL
            </p>
          </div>

          <button
            type="button"
            onClick={onRequestLogout}
            className="md:hidden bg-white text-[#183F2A] font-bold text-[11.5px] px-3 py-1.5 rounded-xl cursor-pointer"
          >
            Keluar Akun
          </button>
        </div>

        <div className="hidden md:block h-px bg-[#38624B] my-4" />

        {/* Locked Ride Badge (No switching permitted) */}
        <div className="mt-3 md:mt-0 bg-[#38624B]/85 rounded-xl p-2.5 text-[11.5px] text-[#EDF6E8] leading-snug border border-white/10">
          <p className="font-bold text-[#F2C94C] uppercase text-[10px] tracking-wider">
            Wahana Terkunci (Role)
          </p>
          <p className="mt-0.5 font-extrabold text-white text-[13px]">
            {meta.attractionLabel}
          </p>
          <p className="text-[11px] text-[#DCECCF] mt-0.5">
            {canIssueQr
              ? staff.assignedAttractionId === "adventure-ropes"
                ? "Khusus Roll Glider POS QR"
                : "Khusus SQP Express POS QR"
              : "Free Pass Visitor (Tanpa QR POS)"}
          </p>
        </div>

        <div className="h-px bg-[#38624B] my-4 hidden md:block" />

        {/* Main Staff Menu */}
        <nav
          aria-label="Navigasi Portal Petugas"
          className="mt-3 md:mt-0 flex md:flex-col gap-2 overflow-x-auto pb-1"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`px-4 py-2.5 rounded-[11px] text-left text-[14.5px] transition-colors shrink-0 cursor-pointer ${
                activeTab === item.id
                  ? "bg-[#A8C943] text-[#183F2A] font-extrabold shadow-xs"
                  : "text-white font-semibold hover:bg-[#38624B]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Bottom Worker Identity & Keluar Akun (Figma 193:2815..2818) */}
      <div className="hidden md:block p-4 border-t border-[#38624B] space-y-3">
        <p className="font-bold text-[11px] tracking-wider text-[#A8C943] uppercase">
          PETUGAS WAHANA
        </p>
        <div className="flex items-center gap-2.5">
          <Image
            src={staff.avatarUrl || meta.workerAvatarSrc}
            alt={staff.fullName}
            width={40}
            height={40}
            className="w-10 h-10 rounded-full object-cover bg-white shrink-0"
          />
          <div className="min-w-0">
            <p className="font-bold text-[14px] text-white truncate">
              {staff.fullName}
            </p>
            <p className="text-[11.5px] text-[#E8EFD9] truncate">
              @{staff.username} · {meta.attractionLabel}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRequestLogout}
          className="w-full text-center bg-white hover:bg-[#EDF6E8] text-[#183F2A] font-bold text-[14px] py-2.5 rounded-[11px] border border-[#DFE8DD] transition-colors cursor-pointer"
        >
          Keluar Akun
        </button>

        <Link
          href="/"
          className="block text-center text-[12px] font-semibold text-[#E8EFD9] hover:text-white hover:underline pt-0.5"
        >
          ← Halaman Visitor
        </Link>
      </div>
    </aside>
  );
}
