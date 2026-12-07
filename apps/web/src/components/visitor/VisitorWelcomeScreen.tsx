"use client";

import React, { useEffect, useRef, useState } from "react";
import { VisitorCopy, VisitorLang } from "../../data/visitorI18n";
import { VisitorLangToggle } from "./VisitorLangToggle";

interface VisitorWelcomeScreenProps {
  copy: VisitorCopy;
  lang: VisitorLang;
  onLangChange: (next: VisitorLang) => void;
  googleOAuthEnabled: boolean;
  isLoading: boolean;
  onOpenGoogleChooser: () => void;
  onGoogleIdToken: (idToken: string) => void;
  onContinueAsGuest: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, unknown>
          ) => void;
        };
      };
    };
  }
}

function GoogleMarkSvg() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.13-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function WelcomeParkFoliageFooter() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[96px] overflow-hidden"
    >
      <svg
        viewBox="0 0 402 96"
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        {/* Back Foliage Layer (#74D9B3): Left cluster 606:7439 + Right cluster 606:7404 with center dip */}
        <path
          d="M0 32 C16 14 34 18 46 31 C60 6 88 4 104 24 C122 10 148 16 160 39 C171 54 185 64 202 64 C219 64 233 52 246 38 C261 20 287 18 302 33 C319 10 347 11 362 30 C376 16 392 19 402 32 L402 96 L0 96 Z"
          fill="#74D9B3"
        />
        {/* Front Foliage Layer (#00A878): Asymmetrical bush mounds */}
        <path
          d="M0 44 C18 28 38 33 50 47 C64 21 94 18 112 39 C129 24 153 31 164 51 C175 65 188 73 202 73 C217 73 230 63 243 49 C259 31 285 28 301 44 C318 22 347 22 364 42 C378 29 393 32 402 44 L402 96 L0 96 Z"
          fill="#00A878"
        />
        {/* Deep Forest Dots (#075D43) in left & right clusters */}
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
        {/* 4-point Golden Sparkles (#F4C52E) */}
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
  googleOAuthEnabled,
  isLoading,
  onOpenGoogleChooser,
  onGoogleIdToken,
  onContinueAsGuest,
}: VisitorWelcomeScreenProps) {
  const publicGoogleClientId =
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || "";
  const useLiveGsi = Boolean(googleOAuthEnabled && publicGoogleClientId);
  const gsiContainerRef = useRef<HTMLDivElement | null>(null);
  const [gsiReady, setGsiReady] = useState(false);

  useEffect(() => {
    if (!useLiveGsi || !publicGoogleClientId) return;

    let cancelled = false;
    const renderGsi = () => {
      if (cancelled || !gsiContainerRef.current) return;
      const gsi = window.google?.accounts?.id;
      if (!gsi) return;
      gsi.initialize({
        client_id: publicGoogleClientId,
        callback: (res) => {
          if (res.credential) {
            onGoogleIdToken(res.credential);
          }
        },
      });
      gsiContainerRef.current.replaceChildren();
      gsi.renderButton(gsiContainerRef.current, {
        theme: "outline",
        size: "large",
        shape: "pill",
        width: 307,
        text: "continue_with",
        locale: lang === "id" ? "id" : "en",
      });
      setGsiReady(true);
    };

    if (window.google?.accounts?.id) {
      renderGsi();
      return;
    }

    const scriptId = "sqp-google-gsi-client";
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", renderGsi);
    return () => {
      cancelled = true;
      script?.removeEventListener("load", renderGsi);
    };
  }, [useLiveGsi, publicGoogleClientId, lang, onGoogleIdToken]);

  return (
    <div className="w-full min-h-screen md:min-h-[calc(100vh-4rem)] md:py-8 flex items-stretch md:items-center justify-center bg-white md:bg-[#F5F8F3]">
      <section className="relative w-full max-w-[420px] min-h-screen md:min-h-[820px] flex flex-col overflow-hidden bg-white md:rounded-[34px] md:shadow-[0_18px_48px_rgba(38,59,41,0.14)] md:border md:border-[#E5ECE0]">
        {/* Top Hero Image (Figma 606:7386) */}
        <div className="relative h-[340px] sm:h-[365px] w-full shrink-0 overflow-hidden bg-[#D9ECD6]">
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
          <div className="absolute top-4 right-4 z-20">
            <VisitorLangToggle
              lang={lang}
              onChange={onLangChange}
              variant="glass"
            />
          </div>
        </div>

        {/* Overlapping White Rounded Auth Sheet (Figma 606:7385) */}
        <div className="relative z-10 -mt-10 flex-1 rounded-t-[36px] bg-white px-7 pt-9 pb-28 flex flex-col items-center text-center shadow-[0_-6px_20px_rgba(0,0,0,0.06)]">
          {/* Authentic SQP Park Logo */}
          <img
            src="/assets/visitor/sqp-park-logo.png"
            alt={copy.welcome.logoAlt}
            width={173}
            height={48}
            className="h-[48px] w-auto object-contain"
          />

          <h1 className="mt-5 font-extrabold text-[32px] leading-[1.15] tracking-tight text-[#4D8B45]">
            {copy.welcome.title}
          </h1>

          <p className="mt-2 max-w-[230px] text-[14px] leading-snug text-[#263B29]/90 font-medium">
            {copy.welcome.subtitle}
          </p>

          {/* Action Buttons (Google OAuth + Guest — No OTP) */}
          <div className="mt-7 w-full max-w-[307px] space-y-3.5">
            {useLiveGsi && (
              <div
                ref={gsiContainerRef}
                className={gsiReady ? "flex justify-center" : "hidden"}
              />
            )}

            {(!useLiveGsi || !gsiReady) && (
              <button
                type="button"
                disabled={isLoading}
                onClick={onOpenGoogleChooser}
                className="w-full min-h-[58px] rounded-[16px] bg-white border border-[#E5E8E2] shadow-[0_2px_8px_rgba(0,0,0,0.12)] hover:bg-[#F7FAF4] active:scale-[0.99] px-5 flex items-center justify-center gap-3 text-[15px] font-semibold text-[#5E635B] transition-all cursor-pointer disabled:opacity-60"
              >
                <GoogleMarkSvg />
                <span>{copy.welcome.googleButton}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isLoading}
              onClick={onContinueAsGuest}
              className="w-full min-h-[46px] rounded-full bg-[#F2C94C] hover:bg-[#e3b93b] active:scale-[0.99] px-5 text-[15.5px] font-extrabold text-white shadow-[0_4px_8px_rgba(0,0,0,0.16)] transition-all cursor-pointer disabled:opacity-60"
            >
              {isLoading
                ? copy.welcome.signingInGuest
                : copy.welcome.guestButton}
            </button>
          </div>
        </div>

        {/* Bottom Park Foliage Decoration */}
        <WelcomeParkFoliageFooter />
      </section>
    </div>
  );
}
