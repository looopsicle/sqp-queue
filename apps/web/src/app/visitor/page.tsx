"use client";

import React, { useEffect, useState } from "react";
import {
  ATTRACTIONS,
  AttractionId,
  INITIAL_HISTORY_TICKETS,
  INITIAL_TICKETS,
  SAMPLE_RECEIPT_PRESETS,
  SampleReceiptPreset,
  VisitorTicket,
} from "../../data/visitorData";
import {
  BrowserVlmCapabilities,
  VlmReceiptScanResult,
  detectBrowserVlmCapabilities,
  downsampleReceiptImage,
  scanReceiptWithBrowserVlm,
} from "../../utils/receiptVlmScanner";

type ActiveScreen =
  | "login"
  | "home"
  | "attraction-detail"
  | "ticket-queue"
  | "tickets"
  | "profile";

type AuthMode = "google" | "guest";

type ProfileSubView =
  | "main"
  | "account-data"
  | "edit-profile"
  | "change-password";

export type DeviceCategory = "mobile" | "tablet" | "desktop";

interface DeviceProfile {
  category: DeviceCategory;
  isTouch: boolean;
  width: number;
}

/**
 * Automatically detects whether the visitor is on a Mobile phone, Tablet, or Desktop
 * using viewport width, CSS pointer media queries (`pointer: coarse`), touch points, and User-Agent.
 */
function detectDeviceProfile(): DeviceProfile {
  if (typeof window === "undefined") {
    return { category: "mobile", isTouch: true, width: 390 };
  }

  const width = window.innerWidth;
  const coarsePointer =
    window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  const hasTouchPoints =
    typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isMobileUa = /Android.+Mobile|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    ua
  );
  const isTabletUa =
    /iPad|Android(?!.*Mobile)|Tablet|PlayBook|Silk/i.test(ua) ||
    ( coarsePointer && width >= 768 && width <= 1366 );

  const isTouch = coarsePointer || hasTouchPoints;

  let category: DeviceCategory = "desktop";
  if (width < 768 || isMobileUa) {
    category = "mobile";
  } else if (width < 1024 || isTabletUa) {
    category = "tablet";
  } else {
    category = "desktop";
  }

  return { category, isTouch, width };
}

export default function VisitorPortalApp() {
  // Automatic Device Profile (Mobile / Tablet / Desktop)
  const [device, setDevice] = useState<DeviceProfile>({
    category: "mobile",
    isTouch: true,
    width: 390,
  });

  useEffect(() => {
    const updateDevice = () => setDevice(detectDeviceProfile());
    updateDevice();
    window.addEventListener("resize", updateDevice);
    window.addEventListener("orientationchange", updateDevice);
    return () => {
      window.removeEventListener("resize", updateDevice);
      window.removeEventListener("orientationchange", updateDevice);
    };
  }, []);

  // Navigation & Auth State
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>("home");
  const [authMode, setAuthMode] = useState<AuthMode>("google");
  const [showGoogleOAuthChooser, setShowGoogleOAuthChooser] = useState(false);

  // Attraction & Ticket Selection
  const [selectedAttractionId, setSelectedAttractionId] =
    useState<AttractionId>("sqp-express");
  const [selectedTicketId, setSelectedTicketId] =
    useState<string>("tkt-sqp-express");
  const [ticketsTab, setTicketsTab] = useState<"my-tickets" | "my-history">(
    "my-tickets"
  );

  // Tickets & Receipt State
  const [activeReceiptId, setActiveReceiptId] =
    useState<string>("SQP261102103019");
  const [tickets, setTickets] = useState<VisitorTicket[]>(INITIAL_TICKETS);
  const [historyTickets, setHistoryTickets] = useState<VisitorTicket[]>(
    INITIAL_HISTORY_TICKETS
  );
  const [smartAlerts, setSmartAlerts] = useState<Record<AttractionId, boolean>>({
    "sqp-express": true,
    "wall-climbing": true,
    "adventure-ropes": true,
  });
  const [expandedDescription, setExpandedDescription] = useState<
    Record<AttractionId, boolean>
  >({
    "sqp-express": false,
    "wall-climbing": false,
    "adventure-ropes": false,
  });

  // Modals
  const [showUseTicketModal, setShowUseTicketModal] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showPasswordSuccessModal, setShowPasswordSuccessModal] =
    useState(false);
  const [showReceiptScannerModal, setShowReceiptScannerModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Receipt VLM Scanner State
  const [vlmCaps, setVlmCaps] = useState<BrowserVlmCapabilities>({
    hasWebGPU: true,
    hasWasm: true,
    recommendedModel: "HuggingFaceTB/SmolVLM-256M-Instruct + Tesseract WASM",
    ocrEngine: "Tesseract.js v6 WebAssembly + Perceptual Vision Matcher",
    quantization: "q4f16 (WebGPU) + WASM SIMD",
    estimatedSizeMb: 194,
    deviceBackend: "webgpu",
  });
  const [selectedPresetReceipt, setSelectedPresetReceipt] =
    useState<SampleReceiptPreset>(SAMPLE_RECEIPT_PRESETS[0]);
  const [uploadedReceiptPreview, setUploadedReceiptPreview] = useState<{
    name: string;
    dataUrl: string;
    width: number;
    height: number;
    signature: number[];
  } | null>(null);
  const [isScanningReceipt, setIsScanningReceipt] = useState(false);
  const [vlmStepText, setVlmStepText] = useState<string>("");
  const [lastScanResult, setLastScanResult] =
    useState<VlmReceiptScanResult | null>(null);

  useEffect(() => {
    setVlmCaps(detectBrowserVlmCapabilities());
  }, []);

  // User Profile State (Google user vs Guest — Guest never shows a Guest ID)
  const [profileSubView, setProfileSubView] = useState<ProfileSubView>("main");
  const [userProfile, setUserProfile] = useState({
    username: "Kevcak",
    fullName: "Kevin Cakrun",
    email: "kevinCakrun@gmail.com",
    phone: "+62 812-8890-4512",
  });
  const [editProfileDraft, setEditProfileDraft] = useState(userProfile);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  // Display name used on tickets (Guest mode uses "Guest" without any ID)
  const holderDisplayName =
    authMode === "guest" ? "Guest" : userProfile.username || "James";

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3400);
  };

  const currentAttraction = ATTRACTIONS[selectedAttractionId];
  const currentTicket =
    tickets.find((t) => t.id === selectedTicketId) ||
    tickets[0] ||
    historyTickets[0];

  const isMultiColumnLayout = false;

  // Navigation Helpers
  const openAttractionDetail = (attractionId: AttractionId) => {
    setSelectedAttractionId(attractionId);
    setActiveScreen("attraction-detail");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openTicketQueueView = (ticketId: string) => {
    const found = tickets.find((t) => t.id === ticketId);
    if (found) {
      setSelectedTicketId(found.id);
      setSelectedAttractionId(found.attractionId);
    }
    setActiveScreen("ticket-queue");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openTicketForAttraction = (attractionId: AttractionId) => {
    const found = tickets.find((t) => t.attractionId === attractionId);
    if (found) {
      setSelectedTicketId(found.id);
      setSelectedAttractionId(attractionId);
      setActiveScreen("ticket-queue");
    } else {
      const attr = ATTRACTIONS[attractionId];
      const newTkt: VisitorTicket = {
        id: `tkt-${attractionId}-${Date.now()}`,
        receiptId: activeReceiptId,
        attractionId,
        attractionName: attr.name,
        cardThumbImage: attr.cardImage,
        myTicketsIllustration: attr.ticketIllustration,
        myTicketsBg: attr.ticketCardBg,
        guestSummaryHome: "1 Person",
        guestSummaryMyTickets: "1 Ticket • 1 Guest",
        holderName: holderDisplayName,
        membersLabel: "1 Member",
        validDateLine1: "valid on 31 oct 2026",
        validDateLine2: "08.00 - 18.00",
        includes: [
          "1 guest admission",
          "Standard attraction access",
          "Valid on Selected Date",
        ],
        queueStatus: "not_joined",
        queuePosition: "A2N14",
        queueNodes: ["A2N10", "A2N11", "A2N12", "A2N13", "YOU"],
        estimatedBoardingTime: "16:45",
        joinedQueueAt: "15.30",
      };
      setTickets((prev) => [newTkt, ...prev]);
      setSelectedTicketId(newTkt.id);
      setSelectedAttractionId(attractionId);
      setActiveScreen("ticket-queue");
      triggerToast(`Claimed ticket for ${attr.name}!`);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleJoinQueue = (ticketId: string) => {
    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId
          ? {
              ...t,
              queueStatus: "in_queue",
              joinedQueueAt: "15.00",
            }
          : t
      )
    );
    const tkt = tickets.find((t) => t.id === ticketId);
    triggerToast(
      `Joined virtual queue for ${tkt?.attractionName ?? "Attraction"}! Position: ${
        tkt?.queuePosition ?? "B2N10"
      }`
    );
  };

  const handleConfirmUseTicket = () => {
    if (!currentTicket) return;
    setShowUseTicketModal(false);

    const usedTicket: VisitorTicket = {
      ...currentTicket,
      id: `hist-${currentTicket.id}-${Date.now()}`,
      queueStatus: "used",
      usedDateText: "25 Oct 2026",
    };

    setHistoryTickets((prev) => [usedTicket, ...prev]);
    setTickets((prev) => prev.filter((t) => t.id !== currentTicket.id));
    setTicketsTab("my-history");
    setActiveScreen("tickets");
    triggerToast(
      `Ticket for ${currentTicket.attractionName} marked as Used!`
    );
  };

  // Auth Handlers
  const handleSignInWithGoogleAccount = (account: {
    username: string;
    fullName: string;
    email: string;
  }) => {
    setAuthMode("google");
    setUserProfile((prev) => ({
      ...prev,
      username: account.username,
      fullName: account.fullName,
      email: account.email,
    }));
    setShowGoogleOAuthChooser(false);
    setActiveScreen("home");
    triggerToast(`Signed in with Google as ${account.fullName}`);
  };

  const handleContinueAsGuest = () => {
    setAuthMode("guest");
    setShowGoogleOAuthChooser(false);
    setActiveScreen("home");
    triggerToast("Continuing as Guest");
  };

  // Receipt VLM Scan Handlers
  const handleReceiptFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const scaled = await downsampleReceiptImage(file, 1024);
      const uploadedObj = {
        name: file.name,
        dataUrl: scaled.dataUrl,
        width: scaled.width,
        height: scaled.height,
        signature: scaled.signature,
      };
      setUploadedReceiptPreview(uploadedObj);
      setIsScanningReceipt(true);
      setLastScanResult(null);
      const result = await scanReceiptWithBrowserVlm({
        uploadedImage: uploadedObj,
        holderDisplayName: authMode === "guest" ? "Guest" : "James",
        onStep: (step) => setVlmStepText(step),
      });
      setLastScanResult(result);
    } catch {
      triggerToast("Could not read receipt image file.");
    } finally {
      setIsScanningReceipt(false);
      setVlmStepText("");
    }
  };

  const handleRunVlmReceiptScan = async () => {
    setIsScanningReceipt(true);
    setLastScanResult(null);
    try {
      const result = await scanReceiptWithBrowserVlm({
        preset: uploadedReceiptPreview ? undefined : selectedPresetReceipt,
        uploadedImage: uploadedReceiptPreview || undefined,
        holderDisplayName: authMode === "guest" ? "Guest" : "James",
        onStep: (step) => setVlmStepText(step),
      });
      setLastScanResult(result);
    } finally {
      setIsScanningReceipt(false);
      setVlmStepText("");
    }
  };

  const handleApplyScannedReceiptTickets = () => {
    if (!lastScanResult) return;
    setActiveReceiptId(lastScanResult.receiptId);
    setTickets(lastScanResult.tickets);
    if (lastScanResult.tickets[0]) {
      setSelectedTicketId(lastScanResult.tickets[0].id);
      setSelectedAttractionId(lastScanResult.tickets[0].attractionId);
    }
    setShowReceiptScannerModal(false);
    setTicketsTab("my-tickets");
    setActiveScreen("tickets");
    triggerToast(
      `Loaded ${lastScanResult.tickets.length} tickets from Receipt ${lastScanResult.receiptId}!`
    );
  };

  // ============================================================================
  // 0. LOGIN / WELCOME PREVIEW SCREEN (Google OAuth Preview + Guest without ID)
  // ============================================================================
  const renderLoginScreen = () => (
    <div className="min-h-screen w-full max-w-[402px] mx-auto bg-white pb-8">
      <div className="relative w-full overflow-hidden bg-white">
        {/* Top Park Photo */}
        <div className="relative h-[300px] w-full overflow-hidden">
          <img
            src="/assets/visitor/hero-bg.png"
            alt="Scientia Square Park"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/10 to-transparent" />
          <div className="absolute top-8 left-6 right-6 text-white">
            <span className="inline-block bg-[#4D8B45]/90 backdrop-blur-xs text-[#FFFFFF] font-bold text-[11px] uppercase tracking-wider px-3 py-1 rounded-full">
              Scientia Square Park
            </span>
            <h1 className="font-extrabold text-[28px] leading-tight mt-2 drop-shadow-md">
              Let&apos;s Explore SQP!
            </h1>
            <p className="text-[14px] text-white/95 font-medium mt-0.5 drop-shadow">
              Virtual Queue &amp; Digital Attraction Passes
            </p>
          </div>

          {/* Convex Cream Arch at Bottom of Hero Image */}
          <div className="absolute -bottom-8 left-[-12%] right-[-12%] h-16 bg-[#FFFFFF] rounded-t-[50%]" />
        </div>

        {/* Login Sheet Body */}
        <div className="relative px-7 pt-2 pb-9 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#4D8B45] text-[#F2C94C] font-extrabold text-[20px] flex items-center justify-center mx-auto shadow-md">
            SQP
          </div>

          <h2 className="font-extrabold text-[26px] text-[#263B29] mt-3">
            Welcome!
          </h2>
          <p className="text-[14px] text-[#6B665C] mt-1 max-w-[260px] mx-auto leading-snug">
            Sign in to manage your virtual queue and attraction tickets, or
            continue directly as a guest.
          </p>

          {/* Primary Action 1: Continue with Google (OAuth Preview) */}
          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={() => setShowGoogleOAuthChooser(true)}
              className="w-full h-[54px] bg-white hover:bg-[#F8FAF6] active:scale-[0.99] border-2 border-[#D8E7D2] rounded-[18px] px-4 flex items-center justify-center gap-3 shadow-xs transition-all cursor-pointer"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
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
              <div className="text-left">
                <p className="font-bold text-[14px] text-[#263B29] leading-tight">
                  Continue with Google
                </p>
                <p className="text-[11px] text-[#6B665C]">
                  Sync tickets &amp; queue alerts across devices
                </p>
              </div>
            </button>

            {/* Primary Action 2: Continue as Guest (No Guest ID shown) */}
            <button
              type="button"
              onClick={handleContinueAsGuest}
              className="w-full h-[54px] bg-[#4D8B45] hover:bg-[#3d7236] active:scale-[0.99] text-white rounded-[18px] px-4 flex items-center justify-center gap-3 shadow-sm transition-all cursor-pointer"
            >
              <svg
                className="w-5 h-5 text-[#F2C94C] shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                />
              </svg>
              <div className="text-left">
                <p className="font-bold text-[15px] text-white leading-tight">
                  Continue as Guest
                </p>
                <p className="text-[11px] text-[#E8EFD9]">
                  Instant park access • Scan receipt to load tickets
                </p>
              </div>
            </button>
          </div>

          {/* Scan Receipt Shortcut on Login */}
          <div className="mt-5 pt-4 border-t border-[#E8EFD9]">
            <button
              type="button"
              onClick={() => setShowReceiptScannerModal(true)}
              className="inline-flex items-center gap-2 text-[13px] font-bold text-[#4D8B45] hover:underline cursor-pointer"
            >
              <span>Have a printed park receipt? Scan Receipt with AI</span>
              <span>→</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  // ============================================================================
  // 1. HOME SCREEN — Figma visitor home layout
  // ============================================================================
  const renderHomeScreen = () => (
    <div className="w-full bg-white pb-8">
      {/* Hero */}
      <section className="relative h-[270px] w-full overflow-hidden">
        <img
          src="/assets/visitor/hero-bg.png"
          alt="Scientia Square Park"
          className="h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/10" />

        <div className="absolute left-6 top-[58px] right-20 z-10 text-white">
          <h1 className="text-[27px] font-bold leading-[1.12] tracking-tight drop-shadow">
            Let&apos;s Explore SQP!
          </h1>
          <p className="mt-1 text-[15px] font-medium leading-[1.3] drop-shadow">
            Discover fun, nature,
            <br />
            and adventure
          </p>
        </div>

        {/* Profile shortcut shown in the Figma hero */}
        <button
          type="button"
          onClick={() => {
            setProfileSubView("main");
            setActiveScreen("profile");
          }}
          aria-label="Open profile"
          className="absolute right-6 top-[54px] z-20 grid h-9 w-9 place-items-center rounded-full bg-white shadow-sm transition-transform active:scale-95"
        >
          <img
            src="/assets/visitor/nav-profile.svg"
            alt=""
            className="h-6 w-6"
          />
        </button>

        <div className="absolute -bottom-8 left-[-10%] right-[-10%] z-10 h-16 rounded-t-[50%] bg-white" />
      </section>

      {/* Your tickets — horizontal card rail */}
      <section className="relative z-20 mt-[-2px]">
        <div className="mb-4 flex items-center justify-between px-[27px]">
          <button
            type="button"
            onClick={() => {
              setTicketsTab("my-tickets");
              setActiveScreen("tickets");
            }}
            className="text-[13px] font-bold text-black"
          >
            Your Ticket
          </button>
        </div>

        {tickets.length === 0 ? (
          <div className="mx-5 rounded-[18px] bg-[#E8EFD9] px-5 py-6 text-center">
            <p className="text-[15px] font-bold text-[#263B29]">
              No active tickets yet
            </p>
            <p className="mt-1 text-[12px] text-[#666666]">
              Explore the attractions and claim your ticket.
            </p>
          </div>
        ) : (
          <div className="flex gap-4 overflow-x-auto px-[19px] pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tickets.map((tkt) => (
              <button
                key={tkt.id}
                type="button"
                onClick={() => openTicketQueueView(tkt.id)}
                className="w-[216px] shrink-0 overflow-hidden rounded-[17px] bg-[#E8EFD9] text-left transition-transform active:scale-[0.99]"
              >
                <div className="relative h-[199px] w-full overflow-hidden">
                  <img
                    src={tkt.cardThumbImage}
                    alt={tkt.attractionName}
                    className="h-full w-full object-cover"
                  />
                  {tkt.queueStatus === "in_queue" && (
                    <span className="absolute right-2 top-2 rounded-full bg-[#F2C94C] px-2.5 py-1 text-[10px] font-bold text-[#263B29]">
                      {tkt.queuePosition}
                    </span>
                  )}
                </div>
                <div className="px-[17px] pb-5 pt-4">
                  <h3 className="truncate text-[15px] font-bold leading-tight text-[#263B29]">
                    {tkt.attractionName}
                  </h3>
                  <p className="mt-1 text-[11px] text-[#53624F]">
                    {tkt.guestSummaryHome}
                  </p>
                  <span className="mt-3 inline-flex rounded-full bg-[#4D8B45] px-4 py-2 text-[10px] font-semibold text-white">
                    View Ticket
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Explore attractions */}
      <section className="mt-7 px-[27px]">
        <h2 className="mb-5 text-[13px] font-bold text-black">
          Explore Attractions
        </h2>

        <div className="space-y-5">
          {(
            ["sqp-express", "adventure-ropes", "wall-climbing"] as AttractionId[]
          ).map((attrId) => {
            const attr = ATTRACTIONS[attrId];

            return (
              <button
                key={attr.id}
                type="button"
                onClick={() => openAttractionDetail(attr.id)}
                className="group relative block h-[207px] w-full overflow-hidden rounded-[19px] border-[3px] border-[#E8EFD9] bg-[#E8EFD9] text-left"
              >
                <img
                  src={attr.cardImage}
                  alt={attr.name}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />

                <span className="absolute right-1.5 top-1.5 max-w-[150px] truncate rounded-full bg-white px-2.5 py-1 text-[9px] font-medium text-[#263B29] shadow-sm">
                  {attr.stripWaitLabel}
                </span>

                <div className="absolute bottom-0 left-0 right-0 flex min-h-[79px] items-center justify-between gap-2 rounded-t-[16px] bg-white px-3.5 py-2.5 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[14px] font-bold leading-tight text-[#263B29]">
                      {attr.name}
                    </h3>
                    <div className="mt-1.5 space-y-1 text-[10px] text-[#53624F]">
                      <div className="flex items-center gap-1.5">
                        <img
                          src="/assets/visitor/icon-clock.svg"
                          alt=""
                          className="h-3 w-3"
                        />
                        <span className="truncate">{attr.shortHours}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <img
                          src="/assets/visitor/icon-price-tag.svg"
                          alt=""
                          className="h-3 w-3"
                        />
                        <span className="truncate">{attr.shortPrice}</span>
                      </div>
                    </div>
                  </div>

                  <span className="shrink-0 rounded-full bg-[#4D8B45] px-3.5 py-2 text-[10px] font-medium text-white">
                    View detail
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );

  // ============================================================================
  // 2. ATTRACTION DETAIL SCREEN (Exact Figma Nodes 93:32996, 443:6687, 453:6801)
  // ============================================================================
  const renderAttractionDetailScreen = () => {
    const attr = currentAttraction;
    const isExpanded = expandedDescription[attr.id];
    const alertEnabled = smartAlerts[attr.id];

    return (
      <div className="w-full pb-8">
        {/* Top Hero Image + Back Button */}
        <div className="relative w-full h-[270px] overflow-hidden">
          <img
            src={attr.heroImage}
            alt={attr.name}
            className="w-full h-full object-cover"
          />

          <button
            type="button"
            onClick={() => setActiveScreen("home")}
            aria-label="Back to Home"
            className="absolute top-5 left-5 w-[46px] h-[46px] flex items-center justify-center rounded-full shadow-md hover:scale-105 active:scale-95 transition-transform cursor-pointer z-20"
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
        </div>

        {/* Overlapping Fresh Lime (#A8C943) Rounded Top Banner */}
        <div className="relative z-10 -mt-6 w-full bg-[#A8C943] rounded-t-[28px] pt-2.5 pb-7 flex items-center justify-center">
          <div className="flex items-center gap-3 text-[#263B29] font-bold text-[15px]">
            <span>{attr.waitMinutes} min wait</span>
            <span className="h-4 w-[1.5px] bg-[#263B29]/60" />
            <span>{attr.inQueueCount} in queue</span>
          </div>
        </div>

        {/* Overlapping Warm Cream (#FFFFFF) Main Sheet */}
        <div className="relative z-20 -mt-4 bg-[#FFFFFF] rounded-t-[28px] px-5 lg:px-8 pt-5">
          {/* Header Row: Avatar + Title & Category Pill + Operational Pill */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              <img
                src={attr.avatarImage}
                alt={attr.name}
                className="w-[56px] h-[56px] rounded-full object-cover shrink-0 shadow-xs"
              />
              <div>
                <h1 className="font-bold text-[20px] md:text-[24px] text-[#263B29] leading-tight">
                  {attr.name}
                </h1>
                <span className="inline-block mt-1 bg-[#E8EFD9] text-[#263B29] font-semibold text-[11.5px] px-3 py-1 rounded-full">
                  {attr.category}
                </span>
              </div>
            </div>

            <span className="mt-1 bg-[#E8EFD9] text-[#4D8B45] font-semibold text-[12px] px-3 py-1 rounded-full inline-flex items-center gap-1.5 shrink-0">
              <span className="w-2 h-2 rounded-full bg-[#4D8B45]" />
              {attr.status}
            </span>
          </div>

          {/* Description Section */}
          <div className="mt-4">
            <h2 className="font-bold text-[16px] text-[#263B29] mb-1">
              Description
            </h2>
            <p className="text-[13px] text-[#6B665C] leading-relaxed">
              {attr.id === "sqp-express" && !isExpanded ? (
                <>
                  Nikmati petualangan seru bersama keluarga dengan SQP Express!
                  Kereta mini klasik ini siap mengajak kamu berkeliling{" "}
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedDescription((prev) => ({
                        ...prev,
                        [attr.id]: true,
                      }))
                    }
                    className="text-[#F28C28] font-semibold hover:underline cursor-pointer"
                  >
                    read more...
                  </button>
                </>
              ) : (
                <>
                  {attr.description}{" "}
                  {attr.id === "sqp-express" && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDescription((prev) => ({
                          ...prev,
                          [attr.id]: false,
                        }))
                      }
                      className="text-[#F28C28] font-semibold hover:underline cursor-pointer"
                    >
                      show less
                    </button>
                  )}
                </>
              )}
            </p>
          </div>

          {/* Smart Alerts Card (#E8EFD9) */}
          <div className="mt-4 bg-[#E8EFD9] rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <img
                src="/assets/visitor/icon-bell.svg"
                alt=""
                className="w-[23px] h-[27px] shrink-0"
              />
              <div>
                <h3 className="font-bold text-[14px] text-[#263B29]">
                  Smart Alerts
                </h3>
                <p className="text-[11.5px] text-[#6B665C]">
                  Notify me when under 20 min
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={alertEnabled}
              onClick={() => {
                const nextVal = !alertEnabled;
                setSmartAlerts((prev) => ({ ...prev, [attr.id]: nextVal }));
                triggerToast(
                  nextVal
                    ? `Smart Alerts enabled for ${attr.name}`
                    : `Smart Alerts turned off for ${attr.name}`
                );
              }}
              className={`w-[58px] h-[30px] rounded-full p-1 transition-colors flex items-center cursor-pointer ${
                alertEnabled ? "bg-[#558B2F]" : "bg-[#6B665C]/40"
              }`}
            >
              <span
                className={`w-[22px] h-[22px] rounded-full bg-white shadow-xs transition-transform ${
                  alertEnabled ? "translate-x-[28px]" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Requirements & Safety / Hours / Price */}
          <div
            className={`mt-4 ${
              isMultiColumnLayout
                ? "grid grid-cols-1 md:grid-cols-2 gap-5 items-start"
                : "space-y-4"
            }`}
          >
            <div>
              <h2 className="font-bold text-[16px] text-[#263B29] mb-2">
                Requirements
              </h2>
              <div className="bg-[#E8EFD9] rounded-[18px] px-4 py-1 divide-y divide-[#263B29]/10">
                {attr.requirements.map((req, idx) => (
                  <div
                    key={idx}
                    className="py-3 flex items-start gap-3 text-[12.5px]"
                  >
                    <div
                      className={`flex items-center gap-2.5 shrink-0 ${
                        req.value || req.bullets ? "w-[130px]" : "flex-1"
                      }`}
                    >
                      <img
                        src={req.icon}
                        alt=""
                        className="w-[20px] h-[20px] object-contain shrink-0"
                      />
                      <span className="font-bold text-[#263B29]">
                        {req.label}{" "}
                        {!req.bullets &&
                          attr.id === "wall-climbing" &&
                          req.value && (
                            <span className="font-normal text-[#6B665C]">
                              {req.value}
                            </span>
                          )}
                      </span>
                    </div>

                    {req.value && attr.id !== "wall-climbing" && (
                      <div className="flex-1 text-[#6B665C] leading-snug">
                        {req.value}
                      </div>
                    )}

                    {req.bullets && (
                      <ul className="flex-1 list-disc list-inside text-[#263B29] space-y-0.5 leading-snug">
                        {req.bullets.map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3.5">
              {/* Safety Information Section */}
              {attr.safetyBullets.length > 0 && (
                <div>
                  {attr.showSafetyHeading && (
                    <h2 className="font-bold text-[16px] text-[#263B29] mb-2">
                      Safety Information
                    </h2>
                  )}
                  <div className="bg-[#E8EFD9] rounded-[18px] p-4 flex items-center gap-3.5">
                    <img
                      src={attr.safetyIcon}
                      alt=""
                      className="w-[24px] h-[24px] shrink-0"
                    />
                    {attr.safetyBullets.length === 1 ? (
                      <p className="text-[12.5px] text-[#263B29] leading-snug">
                        {attr.safetyBullets[0]}
                      </p>
                    ) : (
                      <ul className="list-disc list-inside text-[12.5px] text-[#263B29] space-y-1 leading-snug">
                        {attr.safetyBullets.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {/* Operating Hours Horizontal Card */}
              <div className="bg-[#E8EFD9] rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 shrink-0">
                  <img
                    src="/assets/visitor/icon-calendar.svg"
                    alt=""
                    className="w-[24px] h-[24px]"
                  />
                  <span className="font-bold text-[14px] text-[#263B29]">
                    Operating Hours
                  </span>
                </div>
                <div className="text-[11.5px] text-[#263B29] text-left space-y-0.5">
                  {attr.operatingHours.map((oh, idx) => (
                    <p key={idx}>
                      <span className="font-bold">{oh.label}</span> {oh.value}
                    </p>
                  ))}
                </div>
              </div>

              {/* Price Horizontal Card */}
              <div className="bg-[#E8EFD9] rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 shrink-0">
                  <img
                    src="/assets/visitor/icon-price-tag.svg"
                    alt=""
                    className="w-[25px] h-[25px]"
                  />
                  <span className="font-bold text-[14px] text-[#263B29]">
                    Price
                  </span>
                </div>

                {attr.priceSummary ? (
                  <div className="flex-1 text-center">
                    <span className="font-bold text-[16px] text-[#263B29]">
                      {attr.priceSummary}
                    </span>
                  </div>
                ) : (
                  <div className="text-[11.5px] text-[#263B29] space-y-1.5">
                    {attr.priceTiers?.map((tier, idx) => (
                      <div key={idx} className="flex items-start gap-2">
                        <span className="font-bold w-[76px] shrink-0">
                          {tier.name}
                        </span>
                        <div>
                          {tier.items.map((it, i) => (
                            <p key={i}>{it}</p>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Primary Pill CTA Button */}
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={() => openTicketForAttraction(attr.id)}
              className="w-full max-w-[290px] h-[48px] bg-[#4D8B45] hover:bg-[#3d7236] active:scale-[0.99] text-white font-bold text-[16px] rounded-full shadow-md transition-all cursor-pointer"
            >
              {attr.ctaLabel}
            </button>
          </div>
        </div>
      </div>
    );
  };

  // ============================================================================
  // 3. TICKET & VIRTUAL QUEUE SCREEN (Exact Figma Nodes 38:2105 & 435:3469)
  // ============================================================================
  const renderTicketQueueScreen = () => {
    const tkt = currentTicket;
    const attr = ATTRACTIONS[tkt.attractionId];
    const isInQueue = tkt.queueStatus === "in_queue";

    return (
      <div className="relative min-h-screen w-full overflow-hidden bg-[#263B29]">
        {/* Full-screen attraction backdrop from the supplied asset set */}
        <img
          src={attr.heroImage}
          alt=""
          className="absolute inset-0 h-full w-full scale-110 object-cover blur-[5px]"
        />
        <div className="absolute inset-0 bg-[#10251A]/55 backdrop-blur-[2px]" />

        <button
          type="button"
          onClick={() => setActiveScreen("tickets")}
          aria-label="Back to tickets"
          className="absolute left-5 top-6 z-30 grid h-[46px] w-[46px] place-items-center rounded-full shadow-md"
        >
          <img
            src="/assets/visitor/back-circle.svg"
            alt=""
            className="absolute inset-0 h-full w-full"
          />
          <img
            src="/assets/visitor/back-arrow.svg"
            alt=""
            className="relative h-[21px] w-[14px] -ml-0.5"
          />
        </button>

        <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[402px] flex-col items-center justify-center px-[25px] pb-8 pt-24">
          {isInQueue && (
            <div className="mb-5 w-full px-7">
              <div className="relative flex items-center justify-between">
                {tkt.queueNodes.slice(-3).map((node, index, nodes) => (
                  <div key={`${node}-${index}`} className="relative z-10 flex flex-col items-center">
                    <span className="rounded-full bg-[#FFF4DC] px-3 py-1.5 text-[10px] font-medium text-black shadow-sm">
                      {node}
                    </span>
                    <span
                      className={`mt-2 h-5 w-5 rounded-full ${
                        index === nodes.length - 1
                          ? "h-8 w-8 -mt-0.5 bg-[#F2C94C]"
                          : "bg-[#D9DDE0]"
                      }`}
                    />
                  </div>
                ))}
                <div className="absolute left-0 right-0 top-[39px] h-[4px] bg-white" />
              </div>
            </div>
          )}

          <div className="w-full max-w-[346px]">
            {isInQueue && (
              <div className="flex items-center justify-center gap-3 rounded-t-[28px] bg-[#A8C943] py-3 text-[13px] font-medium text-[#263B29]">
                <span>{attr.waitMinutes} min wait</span>
                <span className="h-4 w-px bg-[#263B29]/60" />
                <span>{attr.inQueueCount} in queue</span>
              </div>
            )}

            <div
              className={`overflow-hidden rounded-[28px] bg-[#4D8B45] text-white shadow-[0_14px_35px_rgba(0,0,0,0.25)] ${
                isInQueue ? "-mt-0 rounded-t-[28px]" : ""
              }`}
            >
              <div className="px-5 pb-5 pt-8">
                {!isInQueue ? (
                  <>
                    <div className="mb-4 flex h-[48px] items-center">
                      <img
                        src={attr.ticketIllustration}
                        alt=""
                        className="h-full w-auto object-contain"
                      />
                    </div>
                    <h1 className="text-[23px] font-bold uppercase leading-tight">
                      {tkt.attractionName}
                    </h1>
                    <p className="mt-2 text-[15px] font-medium">Includes</p>
                    <ul className="mt-2 list-disc space-y-1 pl-6 text-[14px] leading-snug text-white/90">
                      {tkt.includes.map((item, index) => (
                        <li key={index}>{item}</li>
                      ))}
                    </ul>
                    <div className="mt-7 grid grid-cols-2 gap-3 text-[14px] italic text-white">
                      <span>{tkt.membersLabel}</span>
                      <span className="leading-snug">
                        {tkt.validDateLine1}
                        <br />
                        {tkt.validDateLine2}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-center">
                      <h1 className="text-[24px] font-medium">Your Position</h1>
                      <p className="mt-4 text-[40px] font-bold leading-none text-[#F2C94C]">
                        {tkt.queuePosition}
                      </p>
                    </div>

                    <div className="mt-5">
                      <p className="text-[15px] font-semibold">
                        Estimated Boarding Time
                      </p>
                      <p className="mt-1 text-[25px] font-bold text-[#F2C94C]">
                        {tkt.estimatedBoardingTime}
                      </p>
                      <p className="mt-1 text-[13px] text-white/85">
                        Please arrive 10 minutes before boarding
                      </p>
                    </div>

                    <div className="mt-8 flex items-center justify-between gap-3 text-[14px] italic text-white">
                      <span>{tkt.membersLabel}</span>
                      <span>You joined queue at {tkt.joinedQueueAt}</span>
                    </div>
                  </>
                )}

                <p className="mt-7 text-center text-[13px] font-medium text-[#F2C94C]">
                  Redeem this ticket before boarding
                </p>
              </div>

              <div className="relative flex items-center px-0">
                <span className="-ml-3 h-6 w-6 shrink-0 rounded-full bg-[#263B29]/80" />
                <div className="w-full border-t border-dashed border-white/90" />
                <span className="-mr-3 h-6 w-6 shrink-0 rounded-full bg-[#263B29]/80" />
              </div>

              <div className="px-6 pb-7 pt-6">
                {!isInQueue ? (
                  <button
                    type="button"
                    onClick={() => handleJoinQueue(tkt.id)}
                    className="h-[96px] w-full rounded-[30px] bg-[#F2C94C] text-[30px] font-bold text-[#263B29] shadow-sm transition-transform active:scale-[0.98]"
                  >
                    Join Queue
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowUseTicketModal(true)}
                    className="h-[96px] w-full rounded-[30px] bg-[#F2C94C] text-[30px] font-bold text-[#263B29] shadow-sm transition-transform active:scale-[0.98]"
                  >
                    Confirm
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ============================================================================
  // 4. MY TICKETS & MY HISTORY SCREEN
  // ============================================================================
  // 4. MY TICKETS & MY HISTORY SCREEN (Exact Figma Nodes 392:103086 & 424:528)
  // ============================================================================
  const renderTicketsAndHistoryScreen = () => {
    const isMyTickets = ticketsTab === "my-tickets";

    return (
      <div className="min-h-screen w-full bg-white px-0 pb-8 pt-14">
        <div className="mx-auto flex h-[52px] w-[254px] items-center rounded-full bg-[#E5E5E5] p-1">
          <button
            type="button"
            onClick={() => setTicketsTab("my-tickets")}
            className={`h-full flex-1 rounded-full text-[16px] font-medium transition-colors ${
              isMyTickets ? "bg-[#4D8B45] text-white" : "text-[#263B29]"
            }`}
          >
            My Tickets
          </button>
          <button
            type="button"
            onClick={() => setTicketsTab("my-history")}
            className={`h-full flex-1 rounded-full text-[16px] font-medium transition-colors ${
              !isMyTickets ? "bg-[#4D8B45] text-white" : "text-[#263B29]"
            }`}
          >
            My History
          </button>
        </div>

        <h1 className="mb-5 mt-8 px-[35px] text-[38px] font-bold uppercase leading-[1.35] tracking-tight text-black">
          MY
          <br />
          {isMyTickets ? "TICKETS" : "HISTORY"}
        </h1>

        {isMyTickets ? (
          <div className="space-y-0">
            {tickets.length === 0 ? (
              <div className="mx-5 rounded-[22px] border border-[#4D8B45] bg-[#E8EFD9] px-5 py-8 text-center">
                <p className="text-[17px] font-bold text-[#263B29]">
                  No active tickets
                </p>
                <p className="mt-1 text-[13px] text-[#666666]">
                  Explore attractions to get started.
                </p>
              </div>
            ) : (
              tickets.map((tkt, idx) => (
                <div
                  key={tkt.id}
                  className={`relative flex min-h-[126px] items-center justify-between gap-3 border-2 border-[#4D8B45] bg-[#E8EFD9] px-[34px] py-5 ${
                    idx === 0
                      ? "rounded-t-[30px]"
                      : "-mt-[1px] rounded-t-[30px]"
                  } ${idx === tickets.length - 1 ? "rounded-b-none" : ""}`}
                >
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[22px] font-bold leading-tight text-[#263B29]">
                      {tkt.attractionName}
                    </h2>
                    <div className="mt-4 flex items-center gap-1.5 text-[15px] text-[#77736B]">
                      <svg
                        className="h-5 w-5 shrink-0 -rotate-45"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z"
                        />
                      </svg>
                      <span className="truncate">
                        {tkt.guestSummaryMyTickets}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openTicketQueueView(tkt.id)}
                    className="shrink-0 rounded-full bg-[#4D8B45] px-5 py-3 text-[14px] font-medium text-white"
                  >
                    View Ticket
                  </button>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-0">
            {historyTickets.map((hTkt, idx) => (
              <div
                key={hTkt.id}
                className={`relative min-h-[140px] border-2 border-[#4D8B45] bg-white px-[45px] py-5 ${
                  idx === 0
                    ? "rounded-t-[30px]"
                    : "-mt-[1px] rounded-t-[30px]"
                }`}
              >
                <h2 className="pr-[95px] text-[21px] font-bold leading-tight text-[#263B29]">
                  {hTkt.attractionName}
                </h2>

                <div className="mt-3 flex items-center gap-1.5 text-[15px] text-[#77736B]">
                  <svg
                    className="h-5 w-5 shrink-0 -rotate-45"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 00-2-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z"
                    />
                  </svg>
                  <span>{hTkt.guestSummaryMyTickets}</span>
                </div>

                <div className="mt-4 flex items-center gap-1.5 text-[15px] text-[#77736B]">
                  <img
                    src="/assets/visitor/icon-calendar-days.svg"
                    alt=""
                    className="h-5 w-5"
                  />
                  <span>{hTkt.usedDateText || "25 Oct 2026"}</span>
                </div>

                <span className="absolute right-[35px] top-5 inline-flex items-center gap-1 rounded-full bg-[#E8EFD9] px-3 py-2 text-[14px] font-medium text-[#4D8B45]">
                  <img
                    src="/assets/visitor/icon-check.svg"
                    alt=""
                    className="h-4 w-4"
                  />
                  Used
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // ============================================================================
  // 5. PROFILE SCREEN — Figma profile layout
  // ============================================================================
  const renderProfileScreen = () => (
    <div className="min-h-screen w-full max-w-[402px] mx-auto bg-white pb-8">
      <div className="relative w-full h-[300px] overflow-hidden">
        <img
          src="/assets/visitor/profile-hero.png"
          alt="Profile Hero"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/10" />

        <button
          type="button"
          onClick={() => setActiveScreen("home")}
          aria-label="Back to Home"
          className="absolute top-5 left-5 w-[46px] h-[46px] flex items-center justify-center rounded-full shadow-md hover:scale-105 transition-transform cursor-pointer z-20"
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

        <h1 className="absolute top-6 left-0 right-0 text-center font-bold text-[26px] text-white drop-shadow-md z-10">
          Profile
        </h1>

        <div className="absolute -bottom-9 left-[-15%] right-[-15%] h-20 bg-[#FFFFFF] rounded-t-[50%] z-10" />
      </div>

      <div className="relative z-20 -mt-28 px-5">
        <div className="w-[104px] h-[104px] rounded-full p-1.5 bg-white shadow-md mx-auto">
          <img
            src="/assets/visitor/figma/profile-placeholder.png"
            alt={authMode === "guest" ? "Guest" : userProfile.username}
            className="w-full h-full rounded-full object-cover"
          />
        </div>

        {/* User Name & Subtitle (Guest Mode shows ONLY "Guest" — NO Guest ID) */}
        <div className="text-center mt-2">
          <h2 className="font-extrabold text-[24px] text-[#111111]">
            {authMode === "guest" ? "Guest" : userProfile.username}
          </h2>
          <p className="text-[13px] text-[#6B665C] mt-0.5">
            {authMode === "guest"
              ? "Visiting Scientia Square Park"
              : userProfile.email}
          </p>

          <div className="mt-3">
            <span className="inline-block bg-[#EDF6E9] text-[#263B29] font-semibold text-[12px] px-10 py-1.5 rounded-full">
              {authMode === "guest" ? "Guest Session" : "Manage Account"}
            </span>
          </div>
        </div>

        {profileSubView === "main" && (
          <div className="mt-6 space-y-3.5">
            {authMode === "google" ? (
              <button
                type="button"
                onClick={() => {
                  setEditProfileDraft(userProfile);
                  setProfileSubView("account-data");
                }}
                className="w-full bg-white hover:bg-[#EDF6E9]/40 border border-[#D8E7D2] rounded-[20px] p-3.5 flex items-center justify-between transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-[44px] h-[44px] rounded-[14px] bg-[#EDF6E9] flex items-center justify-center shrink-0">
                    <img
                      src="/assets/visitor/icon-account-data.svg"
                      alt=""
                      className="w-[21px] h-[21px]"
                    />
                  </div>
                  <div>
                    <p className="font-bold text-[15px] text-[#263B29]">
                      Account Data
                    </p>
                    <p className="text-[12px] text-[#6B665C]">
                      Change personal information
                    </p>
                  </div>
                </div>
                <img
                  src="/assets/visitor/icon-chevron-green.svg"
                  alt=""
                  className="w-[18px] h-[18px]"
                />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowGoogleOAuthChooser(true)}
                className="w-full bg-white hover:bg-[#EDF6E9]/40 border border-[#D8E7D2] rounded-[20px] p-3.5 flex items-center justify-between transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-[44px] h-[44px] rounded-[14px] bg-[#EDF6E9] flex items-center justify-center shrink-0">
                    <svg className="w-5 h-5" viewBox="0 0 24 24">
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
                  </div>
                  <div>
                    <p className="font-bold text-[15px] text-[#263B29]">
                      Sign in with Google
                    </p>
                    <p className="text-[12px] text-[#6B665C]">
                      Save your tickets to your Google account
                    </p>
                  </div>
                </div>
                <img
                  src="/assets/visitor/icon-chevron-green.svg"
                  alt=""
                  className="w-[18px] h-[18px]"
                />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setTicketsTab("my-history");
                setActiveScreen("tickets");
              }}
              className="w-full bg-white hover:bg-[#EDF6E9]/40 border border-[#D8E7D2] rounded-[20px] p-3.5 flex items-center justify-between transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-[44px] h-[44px] rounded-[14px] bg-[#EDF6E9] flex items-center justify-center shrink-0">
                  <img
                    src="/assets/visitor/icon-calendar-days.svg"
                    alt=""
                    className="w-[21px] h-[21px]"
                  />
                </div>
                <div>
                  <p className="font-bold text-[15px] text-[#263B29]">
                    My History
                  </p>
                  <p className="text-[12px] text-[#6B665C]">
                    See your history
                  </p>
                </div>
              </div>
              <img
                src="/assets/visitor/icon-chevron-green.svg"
                alt=""
                className="w-[18px] h-[18px]"
              />
            </button>

            <button
              type="button"
              onClick={() => setShowLogoutModal(true)}
              className="w-full bg-white hover:bg-[#FFF5F5] border border-[#E8EFD9] rounded-[20px] p-3.5 flex items-center justify-between transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-[44px] h-[44px] rounded-[14px] bg-[#FDECE9] flex items-center justify-center shrink-0">
                  <img
                    src="/assets/visitor/icon-logout.svg"
                    alt=""
                    className="w-[21px] h-[21px]"
                  />
                </div>
                <div>
                  <p className="font-bold text-[15px] text-[#C94B3C]">
                    {authMode === "guest" ? "Exit Guest Session" : "Logout"}
                  </p>
                  <p className="text-[12px] text-[#6B665C]">
                    {authMode === "guest"
                      ? "Return to sign-in options"
                      : "Exit your account"}
                  </p>
                </div>
              </div>
              <img
                src="/assets/visitor/icon-chevron-red.svg"
                alt=""
                className="w-[18px] h-[18px]"
              />
            </button>
          </div>
        )}

        {profileSubView === "account-data" && (
          <div className="mt-6 bg-white rounded-[24px] p-5 border border-[#D8E7D2] space-y-4">
            <div className="flex items-center justify-between border-b border-[#E8EFD9] pb-3">
              <h3 className="font-bold text-[16px] text-[#263B29]">
                Account Data
              </h3>
              <button
                type="button"
                onClick={() => setProfileSubView("main")}
                className="text-[13px] font-bold text-[#4D8B45] cursor-pointer"
              >
                ← Back
              </button>
            </div>

            <div className="divide-y divide-[#E8EFD9] text-[14px]">
              <div className="py-2.5">
                <p className="text-[11px] font-bold uppercase text-[#6B665C]">
                  Username
                </p>
                <p className="font-bold text-[#263B29] mt-0.5">
                  {userProfile.username}
                </p>
              </div>
              <div className="py-2.5">
                <p className="text-[11px] font-bold uppercase text-[#6B665C]">
                  Email
                </p>
                <p className="font-bold text-[#263B29] mt-0.5">
                  {userProfile.email}
                </p>
              </div>
              <div className="py-2.5">
                <p className="text-[11px] font-bold uppercase text-[#6B665C]">
                  Phone Number
                </p>
                <p className="font-bold text-[#263B29] mt-0.5">
                  {userProfile.phone}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEditProfileDraft(userProfile);
                  setProfileSubView("edit-profile");
                }}
                className="bg-[#4D8B45] text-white font-bold text-[13px] py-2.5 rounded-full cursor-pointer"
              >
                Edit Account Data
              </button>
              <button
                type="button"
                onClick={() => setProfileSubView("change-password")}
                className="bg-[#E8EFD9] text-[#263B29] font-bold text-[13px] py-2.5 rounded-full cursor-pointer"
              >
                Change Password
              </button>
            </div>
          </div>
        )}

        {profileSubView === "edit-profile" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setUserProfile(editProfileDraft);
              setProfileSubView("account-data");
              triggerToast("Account profile updated!");
            }}
            className="mt-6 bg-white rounded-[24px] p-5 border border-[#D8E7D2] space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#E8EFD9] pb-2">
              <h3 className="font-bold text-[16px] text-[#263B29]">
                Edit Account Data
              </h3>
              <button
                type="button"
                onClick={() => setProfileSubView("account-data")}
                className="text-[12px] font-bold text-[#6B665C] cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[#263B29] mb-1">
                Username
              </label>
              <input
                type="text"
                value={editProfileDraft.username}
                onChange={(e) =>
                  setEditProfileDraft({
                    ...editProfileDraft,
                    username: e.target.value,
                  })
                }
                className="w-full px-3.5 py-2 rounded-[12px] border border-[#D8E7D2] bg-[#F8FAF6] text-[#263B29] font-semibold text-[14px]"
                required
              />
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[#263B29] mb-1">
                Email
              </label>
              <input
                type="email"
                value={editProfileDraft.email}
                onChange={(e) =>
                  setEditProfileDraft({
                    ...editProfileDraft,
                    email: e.target.value,
                  })
                }
                className="w-full px-3.5 py-2 rounded-[12px] border border-[#D8E7D2] bg-[#F8FAF6] text-[#263B29] font-semibold text-[14px]"
                required
              />
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[#263B29] mb-1">
                Phone Number
              </label>
              <input
                type="text"
                value={editProfileDraft.phone}
                onChange={(e) =>
                  setEditProfileDraft({
                    ...editProfileDraft,
                    phone: e.target.value,
                  })
                }
                className="w-full px-3.5 py-2 rounded-[12px] border border-[#D8E7D2] bg-[#F8FAF6] text-[#263B29] font-semibold text-[14px]"
              />
            </div>

            <button
              type="submit"
              className="w-full bg-[#4D8B45] text-white font-bold text-[14px] py-2.5 rounded-full cursor-pointer"
            >
              Save Changes
            </button>
          </form>
        )}

        {profileSubView === "change-password" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPasswordForm({
                currentPassword: "",
                newPassword: "",
                confirmPassword: "",
              });
              setShowPasswordSuccessModal(true);
            }}
            className="mt-6 bg-white rounded-[24px] p-5 border border-[#D8E7D2] space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#E8EFD9] pb-2">
              <h3 className="font-bold text-[16px] text-[#263B29]">
                Change Password
              </h3>
              <button
                type="button"
                onClick={() => setProfileSubView("account-data")}
                className="text-[12px] font-bold text-[#6B665C] cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[#263B29] mb-1">
                Current Password
              </label>
              <input
                type="password"
                placeholder="••••••••"
                value={passwordForm.currentPassword}
                onChange={(e) =>
                  setPasswordForm({
                    ...passwordForm,
                    currentPassword: e.target.value,
                  })
                }
                className="w-full px-3.5 py-2 rounded-[12px] border border-[#D8E7D2] bg-[#F8FAF6] text-[#263B29]"
                required
              />
            </div>

            <div>
              <label className="block text-[12px] font-bold text-[#263B29] mb-1">
                New Password
              </label>
              <input
                type="password"
                placeholder="••••••••"
                value={passwordForm.newPassword}
                onChange={(e) =>
                  setPasswordForm({
                    ...passwordForm,
                    newPassword: e.target.value,
                  })
                }
                className="w-full px-3.5 py-2 rounded-[12px] border border-[#D8E7D2] bg-[#F8FAF6] text-[#263B29]"
                required
              />
            </div>

            <button
              type="submit"
              className="w-full bg-[#4D8B45] text-white font-bold text-[14px] py-2.5 rounded-full cursor-pointer"
            >
              Update Password
            </button>
          </form>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full bg-white text-[#263B29]">
      {/* Notification toast — compact bell-style visual using supplied icon */}
      {toastMessage && (
        <div className="fixed left-1/2 top-5 z-[80] flex w-[calc(100%-32px)] max-w-[360px] -translate-x-1/2 items-center gap-3 rounded-2xl border border-[#D8E7D2] bg-white px-4 py-3 shadow-[0_8px_28px_rgba(38,59,41,0.18)]">
          <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#E8EFD9]">
            <img
              src="/assets/visitor/icon-bell.svg"
              alt=""
              className="h-5 w-5"
            />
            <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[#F2C94C] ring-2 ring-white" />
          </span>
          <p className="flex-1 text-[13px] font-semibold leading-snug text-[#263B29]">
            {toastMessage}
          </p>
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#4D8B45]" />
        </div>
      )}

      <main className="min-h-screen w-full">
        <div className="mx-auto min-h-screen w-full max-w-[402px] overflow-x-hidden bg-white shadow-[0_0_28px_rgba(38,59,41,0.06)]">
          {activeScreen === "login" && renderLoginScreen()}
          {activeScreen === "home" && renderHomeScreen()}
          {activeScreen === "attraction-detail" &&
            renderAttractionDetailScreen()}
          {activeScreen === "ticket-queue" && renderTicketQueueScreen()}
          {activeScreen === "tickets" && renderTicketsAndHistoryScreen()}
          {activeScreen === "profile" && renderProfileScreen()}
        </div>
      </main>

      {/* ====================================================================
          MODALS
      ==================================================================== */}

      {/* 1. "Confirm This Ticket?" Confirmation Modal */}
      {showUseTicketModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="use-ticket-title"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[#FFFFFF] w-full max-w-[366px] rounded-[36px] px-6 py-8 text-center shadow-[0_12px_32px_rgba(0,0,0,0.3)]">
            <h2
              id="use-ticket-title"
              className="font-extrabold text-[22px] text-[#263B29]"
            >
              Confirm This Ticket?
            </h2>
            <p className="font-normal text-[14.5px] text-[#263B29]/90 mt-3 leading-snug px-2">
              Are you sure you want to confirm this ticket?
              <br />
              This action cannot be undone
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={handleConfirmUseTicket}
                className="h-[52px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[16px] rounded-full transition-colors cursor-pointer"
              >
                Yes, Confirm
              </button>
              <button
                type="button"
                onClick={() => setShowUseTicketModal(false)}
                className="h-[52px] bg-[#E8EFD9] hover:bg-[#d8e4c2] text-[#263B29] font-bold text-[16px] rounded-full transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Google OAuth Account Chooser Preview Modal */}
      {showGoogleOAuthChooser && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white w-full max-w-[380px] rounded-[28px] p-6 shadow-2xl text-[#263B29]">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200">
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5" viewBox="0 0 24 24">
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
                <span className="text-[13px] font-semibold text-gray-600">
                  Sign in with Google (Preview)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowGoogleOAuthChooser(false)}
                className="text-gray-400 hover:text-gray-700 font-bold text-[16px] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="mt-4">
              <h3 className="font-bold text-[18px] text-gray-900">
                Choose an account
              </h3>
              <p className="text-[12.5px] text-gray-500 mt-0.5">
                to continue to{" "}
                <span className="font-semibold text-[#4D8B45]">
                  Scientia Square Park Queue
                </span>
              </p>

              <div className="mt-4 space-y-2">
                {[
                  {
                    username: "Kevcak",
                    fullName: "Kevin Cakrun",
                    email: "kevinCakrun@gmail.com",
                  },
                  {
                    username: "James",
                    fullName: "James Wijaya",
                    email: "james.wijaya@gmail.com",
                  },
                ].map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    onClick={() => handleSignInWithGoogleAccount(acct)}
                    className="w-full p-3 rounded-2xl border border-gray-200 hover:bg-[#EDF6E9]/50 flex items-center gap-3 text-left transition-colors cursor-pointer"
                  >
                    <img
                      src="/assets/visitor/profile-avatar.png"
                      alt=""
                      className="w-10 h-10 rounded-full object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[14px] text-gray-900 truncate">
                        {acct.fullName}
                      </p>
                      <p className="text-[12px] text-gray-500 truncate">
                        {acct.email}
                      </p>
                    </div>
                  </button>
                ))}
              </div>

              <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleContinueAsGuest}
                  className="text-[12.5px] font-bold text-[#4D8B45] hover:underline cursor-pointer"
                >
                  Or continue as Guest (no ID shown)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. In-Browser Receipt VLM Scanner Modal */}
      {showReceiptScannerModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-[#FFFFFF] w-full max-w-xl rounded-[32px] p-6 shadow-2xl border-2 border-[#4D8B45]/25 my-8">
            <div className="flex items-start justify-between gap-3 border-b border-[#E8EFD9] pb-3.5">
              <div>
                <span className="inline-flex items-center gap-1.5 bg-[#4D8B45] text-white text-[10.5px] font-bold px-2.5 py-0.5 rounded-full">
                  <span>In-Browser VLM</span>
                  <span>•</span>
                  <span>{vlmCaps.deviceBackend.toUpperCase()}</span>
                </span>
                <h2 className="font-extrabold text-[20px] text-[#263B29] mt-1">
                  Scan Park Receipt to Load Tickets
                </h2>
                <p className="text-[12px] text-[#6B665C]">
                  Model:{" "}
                  <code className="font-bold">{vlmCaps.recommendedModel}</code>{" "}
                  (~{vlmCaps.estimatedSizeMb} MB {vlmCaps.quantization})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowReceiptScannerModal(false)}
                className="w-8 h-8 rounded-full bg-[#E8EFD9] text-[#263B29] font-bold flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-[12.5px] font-bold text-[#263B29]">
                  1. Select a Sample SQP Receipt or Capture Photo:
                </label>
                <label className="bg-[#E8EFD9] hover:bg-[#d8e5c3] text-[#4D8B45] font-bold text-[11.5px] px-3 py-1 rounded-full cursor-pointer">
                  <span>
                    📷 {device.isTouch ? "Open Camera" : "Upload Image"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture={device.isTouch ? "environment" : undefined}
                    onChange={handleReceiptFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {SAMPLE_RECEIPT_PRESETS.map((preset) => {
                  const isSelected =
                    !uploadedReceiptPreview &&
                    selectedPresetReceipt.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setUploadedReceiptPreview(null);
                        setSelectedPresetReceipt(preset);
                        setLastScanResult(null);
                      }}
                      className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? "bg-[#4D8B45] text-white border-[#4D8B45]"
                          : "bg-white text-[#263B29] border-[#D8E7D2] hover:bg-[#E8EFD9]/50"
                      }`}
                    >
                      <p className="font-extrabold text-[11px] truncate">
                        {preset.receiptId}
                      </p>
                      <p
                        className={`text-[10.5px] truncate mt-0.5 ${
                          isSelected ? "text-[#E8EFD9]" : "text-[#6B665C]"
                        }`}
                      >
                        {preset.title}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="bg-white rounded-2xl p-4 border border-dashed border-[#6B665C]/40 font-mono text-[11.5px] text-[#263B29] shadow-inner">
                {uploadedReceiptPreview ? (
                  <div className="flex items-start gap-4">
                    <img
                      src={uploadedReceiptPreview.dataUrl}
                      alt="Uploaded Receipt"
                      className="w-24 h-32 object-cover rounded-xl border border-[#D8E7D2] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[12.5px] truncate">
                        Uploaded: {uploadedReceiptPreview.name}
                      </p>
                      <p className="text-[11px] text-[#6B665C] mt-0.5">
                        Processed Resolution: {uploadedReceiptPreview.width}×
                        {uploadedReceiptPreview.height}px
                      </p>
                      {lastScanResult && (
                        <div className="mt-2 pt-2 border-t border-dashed border-gray-200 space-y-0.5 text-[11px]">
                          <p className="font-bold text-[#4D8B45]">
                            {lastScanResult.kiosk}
                          </p>
                          <p>Order Ref: {lastScanResult.orderRef}</p>
                          <p>Order Number: {lastScanResult.receiptId}</p>
                          <p>Date: {lastScanResult.timestamp}</p>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-start gap-4">
                    {selectedPresetReceipt.imageUrl && (
                      <img
                        src={selectedPresetReceipt.imageUrl}
                        alt={selectedPresetReceipt.title}
                        className="w-24 h-32 object-cover rounded-xl border border-[#D8E7D2] shrink-0 mx-auto sm:mx-0"
                      />
                    )}
                    <div className="flex-1 w-full">
                      <div className="text-center border-b border-dashed border-gray-300 pb-2">
                        <p className="font-bold text-[12.5px]">SQP Park</p>
                        <p className="text-[10.5px] text-gray-500">
                          (021) 5961820 • https://scientiasquarepark.com
                        </p>
                        <p className="font-bold text-[11.5px] text-[#263B29] mt-0.5">
                          {selectedPresetReceipt.kiosk}
                        </p>
                      </div>
                      <div className="py-2 space-y-1.5">
                        {selectedPresetReceipt.items.map((it, i) => (
                          <div key={i}>
                            <div className="flex justify-between font-bold">
                              <span>{it.name}</span>
                              {it.promoNote && (
                                <span className="text-[10.5px] font-normal">
                                  {it.promoNote}
                                </span>
                              )}
                            </div>
                            <div className="flex justify-between text-gray-700">
                              <span>
                                {it.qty} x {it.unitPrice} =
                              </span>
                              <span className="font-bold">{it.subtotal}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="border-t border-dashed border-gray-300 pt-1.5 space-y-0.5 text-[11px]">
                        <div className="flex justify-between font-bold">
                          <span>TOTAL ({selectedPresetReceipt.paymentMethod})</span>
                          <span>{selectedPresetReceipt.totalAmount}</span>
                        </div>
                        <div className="flex justify-between text-gray-500">
                          <span>Total Tax</span>
                          <span>{selectedPresetReceipt.taxAmount}</span>
                        </div>
                        <div className="pt-1.5 mt-1 border-t border-dashed border-gray-200 text-center space-y-0.5">
                          <p className="font-bold text-[#4D8B45]">
                            Order Ref: {selectedPresetReceipt.orderRef}
                          </p>
                          <p className="font-extrabold text-[#263B29]">
                            Order Number: {selectedPresetReceipt.receiptId}
                          </p>
                          <p className="text-[10.5px] text-gray-500">
                            {selectedPresetReceipt.timestamp}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={isScanningReceipt}
                onClick={handleRunVlmReceiptScan}
                className="w-full h-[46px] bg-[#F2C94C] hover:bg-[#e5ba38] disabled:opacity-60 text-[#263B29] font-extrabold text-[14.5px] rounded-full shadow-xs cursor-pointer transition-all"
              >
                {isScanningReceipt
                  ? vlmStepText || "Scanning SQP Receipt..."
                  : "Scan Receipt & Extract Tickets"}
              </button>

              {lastScanResult && (
                <div className="bg-[#E8EFD9] rounded-2xl p-4 space-y-3 border border-[#4D8B45]/30">
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <div>
                      <p className="font-extrabold text-[13px] text-[#263B29]">
                        ✓ Order Number: {lastScanResult.receiptId}
                      </p>
                      <p className="text-[11px] font-semibold text-[#6B665C]">
                        Order Ref: {lastScanResult.orderRef} •{" "}
                        {lastScanResult.kiosk}
                      </p>
                    </div>
                    <span className="text-[11px] font-bold text-[#4D8B45]">
                      {lastScanResult.inferenceTimeMs} ms •{" "}
                      {(lastScanResult.confidence * 100).toFixed(1)}% conf
                    </span>
                  </div>

                  {/* Extracted Tickets Summary Cards */}
                  <div className="space-y-1.5">
                    {lastScanResult.tickets.map((t) => (
                      <div
                        key={t.id}
                        className="bg-white rounded-xl px-3.5 py-2.5 flex items-center justify-between border border-[#4D8B45]/20"
                      >
                        <div>
                          <p className="font-extrabold text-[13.5px] text-[#263B29]">
                            {t.attractionName} ({t.guestSummaryMyTickets})
                          </p>
                          <p className="text-[11px] text-[#6B665C]">
                            Order Number: <span className="font-bold">{t.receiptId}</span>{" "}
                            • {t.validDateLine1}
                          </p>
                        </div>
                        <span className="bg-[#E8EFD9] text-[#4D8B45] font-bold text-[11px] px-2.5 py-1 rounded-full">
                          Ready
                        </span>
                      </div>
                    ))}
                  </div>

                  <pre className="bg-[#263B29] text-[#A8C943] p-3 rounded-xl text-[10.5px] overflow-x-auto max-h-36">
                    {lastScanResult.rawJsonPromptOutput}
                  </pre>

                  <button
                    type="button"
                    onClick={handleApplyScannedReceiptTickets}
                    className="w-full h-[46px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[14px] rounded-full shadow-sm cursor-pointer"
                  >
                    Load {lastScanResult.tickets.length}{" "}
                    {lastScanResult.tickets.length === 1 ? "Ticket" : "Tickets"}{" "}
                    into My Tickets
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. Logout Confirmation Modal */}
      {showLogoutModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[#FFFFFF] w-full max-w-[360px] rounded-[36px] p-7 text-center shadow-xl">
            <h2 className="font-bold text-[22px] text-[#263B29]">
              {authMode === "guest" ? "Exit Guest Session?" : "Logout?"}
            </h2>
            <p className="text-[14px] text-[#6B665C] mt-2">
              {authMode === "guest"
                ? "Return to the Scientia Square Park sign-in screen?"
                : `Are you sure you want to log out of ${userProfile.username}?`}
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowLogoutModal(false);
                  setActiveScreen("login");
                }}
                className="h-[48px] bg-[#C94B3C] text-white font-bold text-[15px] rounded-full cursor-pointer"
              >
                Yes, Exit
              </button>
              <button
                type="button"
                onClick={() => setShowLogoutModal(false)}
                className="h-[48px] bg-[#E8EFD9] text-[#263B29] font-bold text-[15px] rounded-full cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Password Updated Modal */}
      {showPasswordSuccessModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[#FFFFFF] w-full max-w-[350px] rounded-[36px] p-7 text-center shadow-xl">
            <h2 className="font-bold text-[21px] text-[#263B29]">
              Password Updated!
            </h2>
            <p className="text-[14px] text-[#6B665C] mt-2">
              Your account password has been changed successfully.
            </p>
            <button
              type="button"
              onClick={() => {
                setShowPasswordSuccessModal(false);
                setProfileSubView("account-data");
              }}
              className="mt-5 w-full max-w-[200px] py-2.5 bg-[#4D8B45] text-white font-bold text-[15px] rounded-full cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
