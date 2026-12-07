"use client";

import React from "react";
import { VisitorCopy } from "../../data/visitorI18n";

interface AdventureRopesQueuesHubProps {
  copy: VisitorCopy;
  isRaining?: boolean;
  onBack: () => void;
  onSelectSubActivity: (activity: {
    id: "kiddy-rope" | "rope-course" | "roll-glider";
    name: string;
    code: string;
  }) => void;
}

export function AdventureRopesQueuesHub({
  copy,
  isRaining = false,
  onBack,
  onSelectSubActivity,
}: AdventureRopesQueuesHubProps) {
  return (
    <div className="w-full min-h-dvh md:min-h-[calc(100dvh-4rem)] bg-white flex flex-col pb-32">
      {/* Layer 1: Top Roll Glider Photo Header (Figma 351:8899) */}
      <div className="relative w-full h-[182px] overflow-hidden shrink-0">
        <img
          src="/assets/visitor/welcome-hero-full.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover object-top scale-105 blur-[2px]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/15 to-black/25" />

        <div className="relative z-10 max-w-[440px] mx-auto px-5 pt-7 flex items-center justify-center min-h-[46px]">
          <button
            type="button"
            onClick={onBack}
            aria-label={copy.queue.backAria}
            className="absolute left-5 w-[46px] h-[46px] flex items-center justify-center rounded-full shadow-md hover:scale-105 transition-transform cursor-pointer"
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

          <h1 className="font-extrabold text-[30px] text-white tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
            {copy.ropesHub.title}
          </h1>
        </div>
      </div>

      {/* Layer 2: Overlapping Pale-Sage Intro Arch */}
      <div className="relative z-10 -mt-9 w-full bg-[#E2E9D7] rounded-t-[32px] pt-4 pb-11 px-6">
        <p className="max-w-[360px] mx-auto text-center text-[13px] leading-[1.38] text-[#1E241E] font-medium">
          {copy.ropesHub.intro}
        </p>
      </div>

      {/* Layer 3: Overlapping Pure White Main Sheet */}
      <div className="relative z-20 -mt-6 flex-1 bg-white rounded-t-[32px] pt-6 px-5">
        <div className="max-w-[400px] mx-auto">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-bold text-[19px] text-[#111111]">
              {copy.ropesHub.registeredActivities}
            </h2>
            <span className="bg-[#A8C944] text-[#1E241E] font-medium text-[13px] px-4 py-1.5 rounded-full shrink-0">
              {copy.ropesHub.queuesBadge}
            </span>
          </div>

          <div
            role={isRaining ? "alert" : "note"}
            className={`mt-4 rounded-[18px] px-4 py-3 text-[12.5px] font-semibold border ${
              isRaining
                ? "bg-[#FCE8E6] border-[#F5C2BE] text-[#B42318]"
                : "bg-[#FEF6E0] border-[#F2C94C]/60 text-[#7A5200]"
            }`}
          >
            <span className="font-extrabold">
              {copy.queue.rainNoticeTitle}:{" "}
            </span>
            {copy.queue.rainWarning}
          </div>

          <div className="mt-6 space-y-3.5">
            {copy.ropesHub.activities.map((activity) => (
              <button
                key={activity.id}
                type="button"
                onClick={() => onSelectSubActivity(activity)}
                className="w-full min-h-[108px] flex items-stretch overflow-hidden rounded-tl-[24px] rounded-bl-[6px] rounded-tr-[42px] rounded-br-[24px] text-left shadow-[0_2px_8px_rgba(38,59,41,0.06)] hover:shadow-[0_6px_18px_rgba(38,59,41,0.12)] hover:scale-[1.01] active:scale-[0.99] transition-all cursor-pointer"
              >
                <div className="w-1/2 bg-[#E7EFD8] px-4 sm:px-5 py-4 flex flex-col justify-center">
                  <p className="font-extrabold text-[20px] sm:text-[22px] text-[#1E2E22] leading-tight">
                    {activity.name}
                  </p>
                  <p className="text-[11.5px] sm:text-[12px] text-[#4C5C4E] font-medium mt-1 leading-snug">
                    {copy.ropesHub.tapToView}
                  </p>
                </div>

                <div className="w-1/2 bg-[#A8C944] px-2.5 py-3 flex items-center justify-center">
                  <img
                    src="/assets/visitor/ropes-course-scene.png"
                    alt=""
                    aria-hidden="true"
                    width={192}
                    height={66}
                    className="w-full max-w-[176px] h-auto object-contain"
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
