"use client";

import React from "react";
import { VisitorLang } from "../../data/visitorI18n";

export function VisitorLangToggle({
  lang,
  onChange,
  variant = "light",
}: {
  lang: VisitorLang;
  onChange: (next: VisitorLang) => void;
  variant?: "light" | "glass";
}) {
  return (
    <div
      role="group"
      aria-label="Language selector"
      className={`inline-flex items-center rounded-full p-0.5 text-[11px] font-extrabold ${
        variant === "glass"
          ? "bg-white/90 text-[#263B29] shadow-sm backdrop-blur-xs border border-white/60"
          : "bg-[#E8EFD9] text-[#263B29]"
      }`}
    >
      <button
        type="button"
        onClick={() => onChange("id")}
        aria-pressed={lang === "id"}
        className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
          lang === "id"
            ? "bg-[#4D8B45] text-white"
            : "text-[#263B29]/75 hover:text-[#263B29]"
        }`}
      >
        ID
      </button>
      <button
        type="button"
        onClick={() => onChange("en")}
        aria-pressed={lang === "en"}
        className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
          lang === "en"
            ? "bg-[#4D8B45] text-white"
            : "text-[#263B29]/75 hover:text-[#263B29]"
        }`}
      >
        EN
      </button>
    </div>
  );
}
