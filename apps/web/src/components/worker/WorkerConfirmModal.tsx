"use client";

import React from "react";
import { ModalDialog } from "../ModalDialog";

interface WorkerConfirmModalProps {
  open: boolean;
  badgeText: string;
  badgeTone?: "warning" | "info" | "danger";
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  confirmVariant?: "primary" | "danger";
  isBusy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Reusable Figma 4:3 Worker confirmation & info modal built on native <dialog> (ModalDialog).
 * Covers: Keluar Staff Portal (193:4881), Buka/Jeda/Tutup Antrean (193:4890/4899/4908),
 * Kendala Dicatat (193:4917), and Perubahan Disimpan (193:4924).
 */
export function WorkerConfirmModal({
  open,
  badgeText,
  badgeTone = "warning",
  title,
  description,
  confirmLabel,
  cancelLabel,
  confirmVariant = "primary",
  isBusy = false,
  onConfirm,
  onCancel,
}: WorkerConfirmModalProps) {
  const badgeClasses =
    badgeTone === "danger"
      ? "bg-[#FDECE9] text-[#9B2C20]"
      : badgeTone === "info"
      ? "bg-[#EDF6E8] text-[#4D8B45]"
      : "bg-[#FEF6E0] text-[#9C6500]";

  const confirmClasses =
    confirmVariant === "danger"
      ? "bg-[#C94B3C] hover:bg-[#a83b2d] text-white"
      : "bg-[#4D8B45] hover:bg-[#3d7236] text-white";

  const titleId = `worker-confirm-title-${badgeText
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")}`;

  return (
    <ModalDialog
      open={open}
      onClose={onCancel}
      ariaLabelledBy={titleId}
      className="bg-white w-full max-w-[498px] rounded-[24px] p-6 md:p-7 text-center shadow-2xl border border-[#DFE8DD]"
    >
      <div className="space-y-3">
        <span
          className={`inline-block font-extrabold text-[11.5px] tracking-wider uppercase px-4 py-1.5 rounded-full ${badgeClasses}`}
        >
          {badgeText}
        </span>

        <h2
          id={titleId}
          className="font-bold text-[22px] text-[#183F2A] leading-snug"
        >
          {title}
        </h2>

        <p className="text-[14.5px] text-[#617368] leading-relaxed">
          {description}
        </p>
      </div>

      <div className="mt-6 space-y-2.5">
        <button
          type="button"
          autoFocus={!cancelLabel}
          disabled={isBusy}
          onClick={onConfirm}
          className={`w-full h-[50px] font-bold text-[15px] rounded-[12px] transition-colors cursor-pointer disabled:opacity-50 ${confirmClasses}`}
        >
          {isBusy ? "Memproses..." : confirmLabel}
        </button>

        {cancelLabel && (
          <button
            type="button"
            autoFocus={confirmVariant === "danger"}
            disabled={isBusy}
            onClick={onCancel}
            className="w-full h-[44px] bg-white hover:bg-[#F7F9F6] border border-[#DFE8DD] text-[#617368] font-bold text-[14px] rounded-[12px] cursor-pointer"
          >
            {cancelLabel}
          </button>
        )}
      </div>
    </ModalDialog>
  );
}
