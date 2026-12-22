"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { StaffProfilePublic } from "../../data/dbTypes";
import { WorkerNavTab, getWorkerAttractionMeta } from "./workerTypes";

interface WorkerSidebarProps {
  staff: StaffProfilePublic;
  canIssueQr: boolean;
  activeTab: WorkerNavTab;
  shiftWarningLabel?: string | null;
  onSelectTab: (tab: WorkerNavTab) => void;
  onRequestSwitchRide: () => void;
  onRequestLogout: () => void;
}

function RailIcon({ id }: { id: WorkerNavTab }) {
  if (id === "beranda") {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5 shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5Z" />
      </svg>
    );
  }
  if (id === "buat-tiket") {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5 shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4V7Zm8 1v8m-4-4h8" />
      </svg>
    );
  }
  if (id === "monitoring") {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5 shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 18V8m5 10V5m5 13v-7m5 7V9" />
      </svg>
    );
  }
  if (id === "pemeriksaan") {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5 shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="m9 12 2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5 shrink-0">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
    </svg>
  );
}

/**
 * Worker Navigation:
 * - Mobile (< md): Compact sticky 68px vertical left side-rail with icons + short labels,
 *   plus a native <dialog> slide-over left drawer for Switch Ride, profile, shift status & Sign Out.
 * - Desktop (>= md): Full 232px left sidebar with active ride badge & Switch Ride button.
 */
export function WorkerSidebar({
  staff,
  canIssueQr,
  activeTab,
  shiftWarningLabel,
  onSelectTab,
  onRequestSwitchRide,
  onRequestLogout,
}: WorkerSidebarProps) {
  const meta = getWorkerAttractionMeta(staff.assignedAttractionId);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDialogElement | null>(null);
  const drawerSheetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dlg = drawerRef.current;
    if (!dlg) return;
    if (drawerOpen) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [drawerOpen]);

  const navItems: { id: WorkerNavTab; label: string; shortLabel: string }[] = canIssueQr
    ? [
        { id: "beranda", label: "Beranda", shortLabel: "Home" },
        { id: "buat-tiket", label: "Buat Tiket", shortLabel: "Tiket" },
        { id: "monitoring", label: "Monitoring", shortLabel: "Antrean" },
        { id: "pemeriksaan", label: "Pemeriksaan", shortLabel: "Periksa" },
        { id: "riwayat", label: "Riwayat", shortLabel: "Riwayat" },
      ]
    : [
        { id: "beranda", label: "Beranda", shortLabel: "Home" },
        { id: "monitoring", label: "Monitoring", shortLabel: "Antrean" },
        { id: "pemeriksaan", label: "Pemeriksaan", shortLabel: "Periksa" },
        { id: "riwayat", label: "Riwayat", shortLabel: "Riwayat" },
      ];

  const rideShortTag =
    staff.assignedAttractionId === "adventure-ropes"
      ? "ROP"
      : staff.assignedAttractionId === "wall-climbing"
        ? "CLM"
        : "EXP";

  return (
    <>
      {/* Mobile Left Vertical Side Rail (< md) */}
      <aside
        aria-label="Navigasi samping petugas"
        className="md:hidden sticky top-0 h-dvh w-[68px] shrink-0 bg-[#4D8B45] text-white flex flex-col items-center justify-between py-3 px-1.5 shadow-md z-30"
      >
        <div className="w-full flex flex-col items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Buka menu petugas dan ganti wahana"
            aria-expanded={drawerOpen}
            aria-controls="worker-mobile-drawer"
            className="w-11 h-11 rounded-2xl bg-white/15 hover:bg-white/25 flex flex-col items-center justify-center leading-none cursor-pointer"
          >
            <span className="text-[10px] font-extrabold text-[#F2C94C]">
              {rideShortTag}
            </span>
            <span className="text-[9px] font-bold text-white/90 mt-0.5">
              ⇄
            </span>
          </button>

          <div className="w-9 h-px bg-[#38624B]" />

          <nav
            aria-label="Menu utama petugas"
            className="w-full flex flex-col items-center gap-1.5"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`w-full py-2 px-1 rounded-xl flex flex-col items-center gap-1 text-[9.5px] leading-tight transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#A8C943] text-[#183F2A] font-extrabold shadow-xs"
                      : "text-white/90 font-semibold hover:bg-[#38624B]"
                  }`}
                >
                  <RailIcon id={item.id} />
                  <span className="truncate max-w-full">{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Menu akun dan keluar"
          className="w-11 h-11 rounded-xl bg-[#38624B] hover:bg-[#2c4f3c] flex flex-col items-center justify-center gap-0.5 cursor-pointer"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <span className="text-[8.5px] font-bold">Menu</span>
        </button>
      </aside>

      {/* Mobile Slide-Over Drawer (Native Modal <dialog>) */}
      <dialog
        ref={drawerRef}
        id="worker-mobile-drawer"
        aria-label="Menu Petugas"
        onCancel={(e) => {
          e.preventDefault();
          setDrawerOpen(false);
        }}
        onClick={(e) => {
          if (drawerSheetRef.current && !drawerSheetRef.current.contains(e.target as Node)) {
            setDrawerOpen(false);
          }
        }}
        className="md:hidden m-0 p-0 border-0 bg-transparent w-screen h-svh max-w-none max-h-none backdrop:bg-black/50"
      >
        <nav
          ref={drawerSheetRef}
          className="w-[min(280px,82dvw)] h-svh bg-[#4D8B45] text-white p-5 flex flex-col justify-between shadow-2xl overflow-y-auto"
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Image
                  src="/assets/worker/sqp-park-logo.png"
                  alt="SQP Park"
                  width={138}
                  height={46}
                  className="w-[138px] h-[46px] object-contain -ml-1"
                />
                <p className="mt-1 text-[11px] font-bold text-[#A8C943] uppercase tracking-wider">
                  STAFF PORTAL
                </p>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Tutup menu"
                onClick={() => setDrawerOpen(false)}
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center font-bold text-lg cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="bg-[#38624B]/90 rounded-xl p-3 border border-white/10 space-y-2">
              <p className="font-bold text-[#F2C94C] uppercase text-[10px] tracking-wider">
                Wahana Aktif (Shift)
              </p>
              <p className="font-extrabold text-white text-[14px]">
                {meta.attractionLabel}
              </p>
              {shiftWarningLabel && (
                <p className="text-[11px] font-semibold text-[#FDE68A]">
                  ⏱ {shiftWarningLabel}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onRequestSwitchRide();
                }}
                className="w-full py-2 rounded-lg bg-[#A8C943] hover:bg-[#97b838] text-[#183F2A] font-extrabold text-[12px] cursor-pointer"
              >
                ⇄ Pindah Wahana
              </button>
            </div>

            <div className="space-y-1.5">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    setDrawerOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left text-[14px] cursor-pointer ${
                    activeTab === item.id
                      ? "bg-[#A8C943] text-[#183F2A] font-extrabold"
                      : "text-white font-semibold hover:bg-[#38624B]"
                  }`}
                >
                  <RailIcon id={item.id} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#38624B] space-y-3">
            <div className="flex items-center gap-2.5">
              <Image
                src={staff.avatarUrl || meta.workerAvatarSrc}
                alt={staff.fullName}
                width={38}
                height={38}
                className="w-9 h-9 rounded-full object-cover bg-white shrink-0"
              />
              <div className="min-w-0">
                <p className="font-bold text-[13.5px] text-white truncate">
                  {staff.fullName}
                </p>
                <p className="text-[11px] text-[#E8EFD9] truncate">
                  @{staff.username}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                onRequestLogout();
              }}
              className="w-full text-center bg-white hover:bg-[#EDF6E8] text-[#183F2A] font-bold text-[13.5px] py-2.5 rounded-[11px] cursor-pointer"
            >
              Keluar Akun (Shift Out)
            </button>
            <Link
              href="/"
              className="block text-center text-[12px] font-semibold text-[#E8EFD9] hover:text-white hover:underline"
            >
              ← Halaman Visitor
            </Link>
          </div>
        </nav>
      </dialog>

      {/* Desktop Full Sidebar (>= md) */}
      <aside className="hidden md:flex md:w-[232px] bg-[#4D8B45] text-white flex-col justify-between shrink-0 shadow-md">
        <div className="p-4">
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

          <div className="h-px bg-[#38624B] my-4" />

          {/* Active Shift Ride Card + Switch Ride Trigger */}
          <div className="bg-[#38624B]/85 rounded-xl p-2.5 text-[11.5px] text-[#EDF6E8] leading-snug border border-white/10 space-y-2">
            <div>
              <p className="font-bold text-[#F2C94C] uppercase text-[10px] tracking-wider">
                Wahana Aktif (Shift)
              </p>
              <p className="mt-0.5 font-extrabold text-white text-[13px]">
                {meta.attractionLabel}
              </p>
              <p className="text-[11px] text-[#DCECCF] mt-0.5">
                {canIssueQr
                  ? staff.assignedAttractionId === "adventure-ropes"
                    ? "Kiddy Rope · Rope Course · Roll Glider"
                    : "SQP Express POS QR"
                  : "Free Pass Visitor"}
              </p>
              {shiftWarningLabel && (
                <p className="mt-1 text-[10.5px] font-semibold text-[#FDE68A]">
                  ⏱ {shiftWarningLabel}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onRequestSwitchRide}
              className="w-full py-1.5 rounded-lg bg-[#A8C943] hover:bg-[#97b838] text-[#183F2A] font-extrabold text-[11.5px] transition-colors cursor-pointer"
            >
              ⇄ Pindah Wahana
            </button>
          </div>

          <div className="h-px bg-[#38624B] my-4" />

          {/* Main Staff Menu */}
          <nav
            aria-label="Navigasi Portal Petugas"
            className="flex flex-col gap-2"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`px-4 py-2.5 rounded-[11px] text-left text-[14.5px] flex items-center gap-2.5 transition-colors shrink-0 cursor-pointer ${
                  activeTab === item.id
                    ? "bg-[#A8C943] text-[#183F2A] font-extrabold shadow-xs"
                    : "text-white font-semibold hover:bg-[#38624B]"
                }`}
              >
                <RailIcon id={item.id} />
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="p-4 border-t border-[#38624B] space-y-3">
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
    </>
  );
}
