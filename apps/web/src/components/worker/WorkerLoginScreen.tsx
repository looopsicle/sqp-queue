"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { isAttractionVisible } from "../../lib/featureFlags";

import { AttractionId } from "../../data/visitorData";

interface WorkerLoginScreenProps {
  isSubmitting: boolean;
  errorMessage: string | null;
  autoClockOutNotice?: string | null;
  onLogin: (
    identifier: string,
    password: string,
    selectedAttractionId?: AttractionId
  ) => void;
}

const DEMO_STAFF_ACCOUNTS = [
  {
    attractionId: "sqp-express",
    username: "kevin.sqp",
    rideLabel: "SQP Express (Mini Train)",
    permissions: "5 Menu · Buat QR POS + Scan OCR",
  },
  {
    attractionId: "adventure-ropes",
    username: "raka.rope",
    rideLabel: "Adventure Rope (Roll Glider)",
    permissions: "5 Menu · Buat QR Roll Glider + Scan OCR",
  },
  {
    attractionId: "wall-climbing",
    username: "sari.climb",
    rideLabel: "Wall Climbing (Free Pass)",
    permissions: "4 Menu · Buat Tiket disembunyikan",
  },
].filter((item) => isAttractionVisible(item.attractionId));

/**
 * Staff Portal login screen matching Figma 193:2 (LOGIN).
 * Enforces accessible autofill and includes a collapsible demo account helper.
 */
export function WorkerLoginScreen({
  isSubmitting,
  errorMessage,
  autoClockOutNotice,
  onLogin,
}: WorkerLoginScreenProps) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [selectedRide, setSelectedRide] = useState<AttractionId>("sqp-express");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLogin(identifier, password, selectedRide);
  };

  return (
    <div className="min-h-screen bg-[#F7F9F6] relative overflow-x-hidden flex flex-col items-center px-4 pb-10">
      {/* Top Green Backdrop (Figma 193:3 Rectangle 1, h=621px) */}
      <div
        className="absolute inset-x-0 top-0 h-[621px] bg-[#4D8B45] pointer-events-none"
        aria-hidden="true"
      />

      {/* Top Brand Header + Authentic SQP Park Logo (Figma 193:135..137) */}
      <header className="pt-[29px] relative z-10 flex flex-col items-center text-center w-full max-w-[473px]">
        <Image
          src="/assets/worker/sqp-park-logo.png"
          alt="SQP Park"
          width={228}
          height={76}
          priority
          className="w-[228px] h-[76px] object-contain"
        />
        <p className="mt-[21px] font-bold text-[20px] leading-[27px] text-[#A8C943] uppercase">
          VIRTUAL QUEUE
        </p>
        <h1 className="mt-[10px] font-bold text-[31px] leading-[42px] text-white uppercase">
          PORTAL PETUGAS
        </h1>
      </header>

      {/* Centered Login Card (Figma 193:4 Card / Login / centered, 473x511 at y=227) */}
      <main className="relative z-10 w-full max-w-[473px] mt-[22px]">
        <div className="w-full min-h-[511px] bg-white border border-[#DFE8DD] rounded-[16px] px-6 sm:px-[36px] pt-[32px] pb-[42px] shadow-xs flex flex-col justify-between">
          <div>
            <h2
              id="worker-login-heading"
              className="font-bold text-[28px] leading-[39px] text-[#183F2A] text-left"
            >
              Masuk sebagai Petugas
            </h2>
            <p className="mt-[16px] font-normal text-[16px] leading-[23px] text-[#617368] text-left">
              Gunakan akun petugas SQP yang terdaftar.
            </p>

            <form
              onSubmit={handleSubmit}
              aria-labelledby="worker-login-heading"
              className="mt-[47px]"
            >
              <div>
                <label
                  htmlFor="worker-login-identifier"
                  className="block font-semibold text-[15px] leading-[21px] text-[#617368] text-left"
                >
                  Username / Email *
                </label>
                <input
                  id="worker-login-identifier"
                  name="username"
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="kevin.sqp"
                  className="mt-[4px] w-full h-[47px] px-[14px] rounded-[9px] border border-[#DFE8DD] bg-white text-[#263A2F] font-normal text-[16px] leading-[23px] placeholder:text-[#263A2F]/60"
                />
              </div>

              <div className="mt-[22px]">
                <label
                  htmlFor="worker-login-password"
                  className="block font-semibold text-[15px] leading-[21px] text-[#617368] text-left"
                >
                  Password *
                </label>
                <div className="relative mt-[4px]">
                  <input
                    id="worker-login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    enterKeyHint="done"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-[47px] pl-[14px] pr-16 rounded-[9px] border border-[#DFE8DD] bg-white text-[#263A2F] font-normal text-[16px] leading-[23px] placeholder:text-[#263A2F]/60"
                  />
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    aria-label={
                      showPassword
                        ? "Sembunyikan password"
                        : "Tampilkan password"
                    }
                    aria-describedby="worker-login-password-toggle-warning"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-1 text-[12px] font-bold text-[#4D8B45] hover:underline cursor-pointer"
                  >
                    {showPassword ? "Tutup" : "Lihat"}
                  </button>
                  <span
                    id="worker-login-password-toggle-warning"
                    className="visually-hidden"
                  >
                    Warning: this will display your password on the screen.
                  </span>
                </div>
              </div>

              <div className="mt-[22px]">
                <span className="block font-semibold text-[15px] leading-[21px] text-[#617368] text-left">
                  Pilih Wahana Shift *
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {[
                    { id: "sqp-express" as const, label: "SQP Express" },
                    { id: "adventure-ropes" as const, label: "Adventure Ropes" },
                  ]
                    .filter((r) => isAttractionVisible(r.id))
                    .map((ride) => (
                      <button
                        key={ride.id}
                        type="button"
                        onClick={() => setSelectedRide(ride.id)}
                        className={`min-h-[42px] rounded-[9px] border px-2.5 text-[13px] font-bold transition-colors cursor-pointer ${
                          selectedRide === ride.id
                            ? "border-[#4D8B45] bg-[#EDF6E8] text-[#183F2A]"
                            : "border-[#DFE8DD] bg-[#F7F9F6] text-[#617368] hover:bg-[#EDF6E8]/60"
                        }`}
                      >
                        {ride.label}
                      </button>
                    ))}
                </div>
              </div>

              {autoClockOutNotice && !errorMessage && (
                <div
                  role="status"
                  className="mt-4 bg-[#FEF6E0] border border-[#F2C94C] text-[#9C6500] rounded-[9px] px-3.5 py-2.5 text-[12.5px] font-semibold text-left"
                >
                  {autoClockOutNotice}
                </div>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-4 bg-[#FDECE9] border border-[#C94B3C]/40 text-[#9B2C20] rounded-[9px] px-3.5 py-2.5 text-[13px] font-semibold text-left"
                >
                  {errorMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="mt-[36px] w-full h-[57px] bg-[#4D8B45] hover:bg-[#3e7237] disabled:opacity-60 text-white font-bold text-[17px] leading-[24px] rounded-[11px] transition-colors cursor-pointer"
              >
                {isSubmitting ? "Memverifikasi Akun..." : "Masuk"}
              </button>
            </form>
          </div>

          <p className="mt-[26px] text-[14px] leading-[20px] font-normal text-[#617368] text-left">
            Wahana dan menu ditampilkan sesuai hak akses
          </p>
        </div>

        {/* Outside Card: Collapsible Demo Accounts Helper + Visitor Return Link */}
        <details className="mt-4 bg-white/90 border border-[#DFE8DD] rounded-xl px-4 py-2.5 text-left">
          <summary className="text-[12.5px] font-bold text-[#4D8B45] cursor-pointer select-none">
            Demo Accounts (Password: sqpstaff123)
          </summary>
          <div className="mt-3 space-y-2">
            {DEMO_STAFF_ACCOUNTS.map((acct) => (
              <button
                key={acct.username}
                type="button"
                onClick={() => {
                  setIdentifier(acct.username);
                  setPassword("sqpstaff123");
                  setSelectedRide(acct.attractionId as AttractionId);
                }}
                className="w-full text-left p-2.5 rounded-xl border border-[#DFE8DD] bg-[#F7F9F6] hover:bg-[#EDF6E8] transition-colors cursor-pointer flex items-center justify-between gap-2"
              >
                <div>
                  <p className="font-bold text-[13px] text-[#183F2A]">
                    {acct.username}{" "}
                    <span className="font-normal text-[#617368]">
                      · {acct.rideLabel}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#617368]">
                    {acct.permissions}
                  </p>
                </div>
                <span className="text-[11px] font-bold text-[#4D8B45] shrink-0">
                  Isi →
                </span>
              </button>
            ))}
          </div>
        </details>

        <div className="mt-4 text-center">
          <Link
            href="/"
            className="text-[13px] font-bold text-[#4D8B45] hover:underline"
          >
            ← Kembali ke Halaman Visitor
          </Link>
        </div>
      </main>
    </div>
  );
}
