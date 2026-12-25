"use client";

import React from "react";
import { VisitorTicket } from "../../data/visitorData";
import { VisitorCopy, VisitorLang } from "../../data/visitorI18n";
import { VisitorLangToggle } from "./VisitorLangToggle";

export function VisitorHaveTicketScreen({
  copy,
  lang,
  onLangChange,
  onHasTicket,
  onExploreFirst,
}: {
  copy: VisitorCopy;
  lang: VisitorLang;
  onLangChange: (next: VisitorLang) => void;
  onHasTicket: () => void;
  onExploreFirst: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 overflow-hidden overscroll-none touch-manipulation md:static md:inset-auto md:z-auto md:overflow-visible md:min-h-[calc(100vh-4rem)] md:py-8 flex items-stretch md:items-center justify-center bg-white md:bg-[#F5F8F3]">
      <section className="relative w-full max-w-[420px] h-full md:h-auto md:min-h-[820px] flex flex-col justify-between overflow-hidden bg-white px-7 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))] md:pt-6 md:pb-10 md:rounded-[34px] md:shadow-[0_18px_48px_rgba(38,59,41,0.14)] md:border md:border-[#E5ECE0]">
        {/* Top bar */}
        <div className="flex items-center justify-end">
          <VisitorLangToggle lang={lang} onChange={onLangChange} />
        </div>

        {/* Center Animals + Speech Bubble Stage (Figma 110:33171) */}
        <div className="relative flex flex-col items-center mt-2">
          {/* Have a Ticket? Bubble */}
          <div className="self-end mr-1 mb-1 relative bg-[#E8EFD9] border border-[#D4E3BD] text-[#4D8B45] px-5 py-2.5 rounded-[20px] shadow-xs">
            <span className="font-extrabold text-[18px]">
              {copy.onboarding.bubbleTitle}
            </span>
            <span
              aria-hidden="true"
              className="absolute -bottom-2 left-6 w-4 h-4 bg-[#E8EFD9] border-b border-r border-[#D4E3BD] rotate-45"
            />
          </div>

          {/* Park Meadow + Alpaca & Turtle Artwork */}
          <div className="relative w-full max-w-[330px] h-[200px] md:h-[250px] flex items-end justify-center mt-2">
            {/* Subtle Decorative Stars & Dots (Figma 256:4238..427:1011) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 330 220"
              className="pointer-events-none absolute inset-0 w-full h-[220px]"
            >
              <g fill="#E8EFD9">
                <path d="M36 30 L40 42 L52 46 L40 50 L36 62 L32 50 L20 46 L32 42 Z" />
                <path d="M292 42 L295 51 L304 54 L295 57 L292 66 L289 57 L280 54 L289 51 Z" />
                <path d="M58 106 L61 114 L69 117 L61 120 L58 128 L55 120 L47 117 L55 114 Z" />
                <path d="M276 118 L280 129 L291 133 L280 137 L276 148 L272 137 L261 133 L272 129 Z" />
              </g>
              <g fill="#D8E8BC">
                <path d="M168 14 L170.5 21 L177.5 23.5 L170.5 26 L168 33 L165.5 26 L158.5 23.5 L165.5 21 Z" />
                <path d="M22 148 L24.5 154.5 L31 157 L24.5 159.5 L22 166 L19.5 159.5 L13 157 L19.5 154.5 Z" />
                <path d="M304 86 L306.5 92 L312.5 94.5 L306.5 97 L304 103 L301.5 97 L295.5 94.5 L301.5 92 Z" />
                <circle cx="88" cy="52" r="3.5" />
                <circle cx="248" cy="76" r="3.5" />
              </g>
            </svg>
            {/* Soft Cream Sky Halo */}
            <div
              aria-hidden="true"
              className="absolute inset-x-4 top-2 bottom-10 rounded-t-[140px] bg-gradient-to-b from-[#F4F9EE] to-transparent"
            />
            <img
              src="/assets/visitor/onboarding-alpaca.png"
              alt={copy.onboarding.alpacaAlt}
              width={165}
              height={190}
              className="relative z-10 h-[196px] w-auto object-contain -mr-5 mb-4 drop-shadow-sm"
            />
            <img
              src="/assets/visitor/onboarding-turtle.png"
              alt={copy.onboarding.turtleAlt}
              width={175}
              height={175}
              className="relative z-20 h-[164px] w-auto object-contain -ml-3 mb-3 drop-shadow-md"
            />
            {/* Multi-Tuft Curved Park Grass Mounds (Figma 229:5775) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 340 72"
              className="absolute inset-x-0 bottom-0 z-30 w-full h-[60px]"
              preserveAspectRatio="none"
            >
              <path
                d="M0 44 C18 22 44 20 62 34 C78 14 108 12 126 28 C144 6 196 6 214 28 C232 12 262 14 278 34 C296 20 322 22 340 44 L340 72 L0 72 Z"
                fill="#A8C943"
              />
              <path
                d="M0 52 C22 34 48 34 66 46 C86 28 114 28 134 42 C156 24 184 24 206 42 C226 28 254 28 274 46 C292 34 318 34 340 52 L340 72 L0 72 Z"
                fill="#4D8B45"
              />
            </svg>
          </div>

          {/* Heading & Copy */}
          <h1 className="mt-7 text-center font-extrabold text-[36px] leading-[1.08] tracking-tight text-[#4D8B45]">
            {copy.onboarding.heading}
          </h1>
          <div
            aria-hidden="true"
            className="mt-3 w-[163px] h-[3px] rounded-full bg-[#A8C943]"
          />
          <p className="mt-3 max-w-[295px] text-center text-[13.5px] leading-snug text-[#6B665C] font-medium">
            {copy.onboarding.subtitle}
          </p>
        </div>

        {/* Bottom CTAs */}
        <div className="mt-8 w-full max-w-[305px] mx-auto space-y-3">
          <button
            type="button"
            onClick={onHasTicket}
            className="w-full min-h-[53px] rounded-full bg-[#4D8B45] hover:bg-[#3e7437] active:scale-[0.99] text-white font-bold text-[15.5px] shadow-[0_4px_12px_rgba(77,139,69,0.28)] transition-all cursor-pointer"
          >
            {copy.onboarding.hasTicketCta}
          </button>
          <button
            type="button"
            onClick={onExploreFirst}
            className="w-full min-h-[53px] rounded-full bg-[#E8EFD9] hover:bg-[#d9e5c5] active:scale-[0.99] text-[#263B29] font-bold text-[15.5px] transition-all cursor-pointer"
          >
            {copy.onboarding.exploreFirstCta}
          </button>
        </div>
      </section>
    </div>
  );
}

export function VisitorTicketReadyScreen({
  copy,
  lang,
  onLangChange,
  ticket,
  onViewTicket,
  onBack,
}: {
  copy: VisitorCopy;
  lang: VisitorLang;
  onLangChange: (next: VisitorLang) => void;
  ticket: VisitorTicket | undefined;
  onViewTicket: () => void;
  onBack: () => void;
}) {
  return (
    <div className="w-full min-h-screen md:min-h-[calc(100vh-4rem)] md:py-8 flex items-stretch md:items-center justify-center bg-white md:bg-[#F5F8F3]">
      <section className="relative w-full max-w-[420px] min-h-screen md:min-h-[820px] flex flex-col justify-between overflow-hidden bg-white px-6 pt-6 pb-9 md:rounded-[34px] md:shadow-[0_18px_48px_rgba(38,59,41,0.14)] md:border md:border-[#E5ECE0]">
        {/* Header Row */}
        <div>
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={onBack}
              aria-label={copy.ticketReady.backToHome}
              className="relative w-[46px] h-[46px] rounded-full flex items-center justify-center shadow-md hover:scale-105 active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <img
                src="/assets/visitor/back-circle.svg"
                alt=""
                className="absolute inset-0 w-full h-full"
              />
              <img
                src="/assets/visitor/back-arrow.svg"
                alt=""
                className="relative w-[14px] h-[21px] -ml-0.5"
              />
            </button>

            <div className="text-center flex-1">
              <h1 className="font-extrabold text-[22px] text-[#263B29] leading-tight">
                {copy.ticketReady.title}
              </h1>
              <p className="text-[12.5px] font-semibold text-[#6B665C] mt-0.5">
                {copy.ticketReady.subtitle}
              </p>
            </div>

            <div className="shrink-0">
              <VisitorLangToggle lang={lang} onChange={onLangChange} />
            </div>
          </div>

          {/* Headline & Ticket Badge */}
          <div className="mt-7 px-1">
            <h2 className="font-extrabold text-[36px] leading-[1.08] tracking-tight text-[#4D8B45]">
              {copy.ticketReady.headline}
            </h2>
            <div
              aria-hidden="true"
              className="mt-3 w-[163px] h-[3px] rounded-full bg-[#A8C943]"
            />
            <p className="mt-2.5 text-[14px] text-[#6B665C] font-medium leading-snug">
              {ticket
                ? `${ticket.attractionName} · ${ticket.guestSummaryMyTickets} (${ticket.receiptId})`
                : copy.ticketReady.summaryFallback}
            </p>
          </div>
        </div>

        {/* Celebration Visual Stage (Figma 128:293) */}
        <div className="relative w-full h-[300px] mt-4 flex items-end justify-center overflow-hidden">
          <img
            src="/assets/visitor/ticket-ready-confetti.png"
            alt=""
            aria-hidden="true"
            width={400}
            height={260}
            className="absolute inset-x-0 top-0 w-full h-[220px] object-contain pointer-events-none"
          />
          <img
            src="/assets/visitor/ticket-ready-people.png"
            alt={copy.ticketReady.celebrationAlt}
            width={380}
            height={250}
            className="relative z-10 w-full max-w-[360px] h-[240px] object-contain mb-3"
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 380 58"
            className="absolute inset-x-0 bottom-0 z-20 w-full h-[52px]"
            preserveAspectRatio="none"
          >
            <path
              d="M0 36 C22 14 52 14 72 28 C92 10 124 10 144 24 C166 6 214 6 236 24 C256 10 288 10 308 28 C328 14 358 14 380 36 L380 58 L0 58 Z"
              fill="#A8C943"
            />
            <path
              d="M0 44 C24 26 54 26 76 38 C98 22 128 22 150 34 C174 18 206 18 230 34 C252 22 282 22 304 38 C326 26 356 26 380 44 L380 58 L0 58 Z"
              fill="#4D8B45"
            />
          </svg>
        </div>

        {/* Bottom Primary CTA */}
        <div className="mt-5 w-full max-w-[305px] mx-auto">
          <button
            type="button"
            onClick={onViewTicket}
            className="w-full min-h-[53px] rounded-full bg-[#4D8B45] hover:bg-[#3e7437] active:scale-[0.99] text-white font-bold text-[16px] shadow-[0_4px_12px_rgba(77,139,69,0.28)] transition-all cursor-pointer"
          >
            {copy.ticketReady.viewMyTicket}
          </button>
        </div>
      </section>
    </div>
  );
}
