"use client";

import React from "react";
import { VisitorCopy, VisitorLang } from "../../data/visitorI18n";
import { VisitorLangToggle } from "./VisitorLangToggle";

interface VisitorWelcomeScreenProps {
  copy: VisitorCopy;
  lang: VisitorLang;
  onLangChange: (next: VisitorLang) => void;
  isLoading: boolean;
  onContinueAsGuest: () => void;
}

function WelcomeParkFoliageFooter() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[68px] md:h-[96px] overflow-hidden"
    >
      <svg
        viewBox="0 0 402 96"
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        <path
          d="M0 32 C16 14 34 18 46 31 C60 6 88 4 104 24 C122 10 148 16 160 39 C171 54 185 64 202 64 C219 64 233 52 246 38 C261 20 287 18 302 33 C319 10 347 11 362 30 C376 16 392 19 402 32 L402 96 L0 96 Z"
          fill="#74D9B3"
        />
        <path
          d="M0 44 C18 28 38 33 50 47 C64 21 94 18 112 39 C129 24 153 31 164 51 C175 65 188 73 202 73 C217 73 230 63 243 49 C259 31 285 28 301 44 C318 22 347 22 364 42 C378 29 393 32 402 44 L402 96 L0 96 Z"
          fill="#00A878"
        />
        {[
          [22, 68, 3.2],
          [56, 78, 2.4],
          [82, 58, 3.0],
          [116, 72, 2.8],
          [148, 66, 2.3],
          [258, 66, 2.4],
          [290, 57, 2.8],
          [326, 72, 3.0],
          [358, 62, 2.5],
          [384, 74, 3.1],
        ].map(([cx, cy, r], idx) => (
          <circle key={`dot-${idx}`} cx={cx} cy={cy} r={r} fill="#075D43" />
        ))}
        {[
          [38, 56, 5.5],
          [72, 36, 5.0],
          [104, 62, 6.0],
          [134, 46, 5.2],
          [268, 54, 5.2],
          [306, 40, 5.5],
          [340, 62, 6.0],
          [372, 48, 5.0],
        ].map(([x, y, s], idx) => (
          <path
            key={`spark-${idx}`}
            d={`M${x} ${y - s} L${x + s * 0.32} ${y - s * 0.32} L${x + s} ${y} L${x + s * 0.32} ${y + s * 0.32} L${x} ${y + s} L${x - s * 0.32} ${y + s * 0.32} L${x - s} ${y} L${x - s * 0.32} ${y - s * 0.32} Z`}
            fill="#F4C52E"
          />
        ))}
      </svg>
    </div>
  );
}

export function VisitorWelcomeScreen({
  copy,
  lang,
  onLangChange,
  isLoading,
  onContinueAsGuest,
}: VisitorWelcomeScreenProps) {
  return (
    <div className="fixed inset-0 z-40 overflow-hidden overscroll-none touch-manipulation md:static md:inset-auto md:z-auto md:overflow-visible md:min-h-[calc(100vh-4rem)] md:py-8 flex items-stretch md:items-center justify-center bg-white md:bg-[#F5F8F3]">
      <section className="relative w-full max-w-[420px] h-full md:h-auto md:min-h-[820px] flex flex-col overflow-hidden bg-white md:rounded-[34px] md:shadow-[0_18px_48px_rgba(38,59,41,0.14)] md:border md:border-[#E5ECE0]">
        {/* Top Hero Image */}
        <div className="relative h-[44%] min-h-[210px] max-h-[360px] md:h-[365px] md:max-h-none w-full shrink-0 overflow-hidden bg-[#D9ECD6]">
          <img
            src="/assets/visitor/welcome-hero-full.jpg"
            alt={copy.welcome.heroAlt}
            fetchPriority="high"
            width={420}
            height={365}
            className="h-full w-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/10" />

          {/* Language Toggle Pill */}
          <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-20 md:top-4">
            <VisitorLangToggle
              lang={lang}
              onChange={onLangChange}
              variant="glass"
            />
          </div>
        </div>

        {/* Overlapping White Rounded Auth Sheet */}
        <div className="relative z-10 -mt-9 flex-1 rounded-t-[36px] bg-white px-7 pt-6 pb-[max(72px,calc(62px+env(safe-area-inset-bottom)))] md:pt-9 md:pb-28 flex flex-col items-center justify-center text-center shadow-[0_-6px_20px_rgba(0,0,0,0.06)]">
          <img
            src="/assets/visitor/sqp-park-logo.png"
            alt={copy.welcome.logoAlt}
            width={173}
            height={48}
            className="h-[44px] md:h-[48px] w-auto object-contain"
          />

          <h1 className="mt-4 md:mt-5 font-extrabold text-[28px] md:text-[32px] leading-[1.15] tracking-tight text-[#4D8B45]">
            {copy.welcome.title}
          </h1>

          <p className="mt-2 max-w-[270px] text-[13.5px] md:text-[14px] leading-snug text-[#263B29]/90 font-medium">
            {lang === "id"
              ? "Masuk langsung dengan akun tamu sementara (aktif 48 jam) tanpa login Google."
              : "Enter immediately with a temporary 48-hour guest pass — no login required."}
          </p>

          {/* 1-Tap Temporary Guest Entry */}
          <div className="mt-6 md:mt-8 w-full max-w-[307px] space-y-2.5">
            <button
              type="button"
              disabled={isLoading}
              onClick={onContinueAsGuest}
              className="w-full min-h-[52px] md:min-h-[54px] rounded-full bg-[#4D8B45] hover:bg-[#3d7236] active:scale-[0.99] px-5 text-[16px] font-extrabold text-white shadow-[0_4px_10px_rgba(77,139,69,0.28)] transition-all cursor-pointer disabled:opacity-60"
            >
              {isLoading
                ? copy.welcome.signingInGuest
                : copy.welcome.guestButton}
            </button>
            <p className="text-[11.5px] text-[#6B665C]">
              {lang === "id"
                ? "Pindai QR dari petugas untuk klaim tiket langsung ke sesi tamu ini."
                : "Scan a staff QR code anytime to attach tickets to this guest session."}
            </p>
          </div>
        </div>

        {/* Bottom Park Foliage Decoration */}
        <WelcomeParkFoliageFooter />
      </section>
    </div>
  );
}
