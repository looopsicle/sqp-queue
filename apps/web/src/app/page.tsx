"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ATTRACTIONS,
  AttractionId,
  SAMPLE_RECEIPT_PRESETS,
  SampleReceiptPreset,
  VisitorTicket,
  getLocalizedAttraction,
} from "../data/visitorData";
import {
  DbAccountPublic,
  RideOperationalStatus,
  RideOperationalSummary,
  WorkerQrTicketRecord,
} from "../data/dbTypes";
import {
  VISITOR_COPY,
  VisitorLang,
} from "../data/visitorI18n";
import { VisitorLangToggle } from "../components/visitor/VisitorLangToggle";
import {
  BrowserVlmCapabilities,
  VlmReceiptScanResult,
  detectBrowserVlmCapabilities,
  downsampleReceiptImage,
  scanReceiptWithBrowserVlm,
} from "../utils/receiptVlmScanner";
import {
  decodeQrFromImageData,
  decodeUploadedQrImage,
  extractClaimCodeFromQrPayload,
} from "../utils/qrTicketCodec";
import { QrMatrixSvg } from "../components/QrMatrixSvg";
import { ModalDialog } from "../components/ModalDialog";
import { VisitorWelcomeScreen } from "../components/visitor/VisitorWelcomeScreen";
import {
  VisitorHaveTicketScreen,
  VisitorTicketReadyScreen,
} from "../components/visitor/VisitorOnboardingScreens";
import { HomeTicketCarousel } from "../components/visitor/HomeTicketCarousel";
import { AdventureRopesQueuesHub } from "../components/visitor/AdventureRopesQueuesHub";
import {
  HIDE_ACCOUNT_DATA,
  HIDE_MOBILE_NAVBAR,
  HIDE_NAVBAR_SCAN_QR,
  isAttractionVisible,
} from "../lib/featureFlags";
import {
  BrowserNotifPermissionState,
  acquireQueueWakeLock,
  detectNotificationPlatform,
  getBrowserNotificationPermission,
  playCallChime,
  registerServiceWorkerAndSubscribePush,
  releaseQueueWakeLock,
  requestBrowserNotificationPermission,
  sendBrowserCallNotification,
  triggerCallVibration,
  unlockCallChimeAudio,
} from "../lib/visitorCallAlert";

type ActiveScreen =
  | "login"
  | "onboarding"
  | "ticket-ready"
  | "home"
  | "attraction-detail"
  | "ropes-queues"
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

const DEFAULT_VLM_CAPS: BrowserVlmCapabilities = {
  hasWebGPU: true,
  hasWasm: true,
  recommendedModel: "HuggingFaceTB/SmolVLM-256M-Instruct + Tesseract WASM",
  ocrEngine: "Tesseract.js v6 WebAssembly + Perceptual Vision Matcher",
  quantization: "q4f16 (WebGPU) + WASM SIMD",
  estimatedSizeMb: 194,
  deviceBackend: "webgpu",
};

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
  const isMobileUa =
    /Android.+Mobile|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isTabletUa =
    /iPad|Android(?!.*Mobile)|Tablet|PlayBook|Silk/i.test(ua) ||
    (coarsePointer && width >= 768 && width <= 1366);

  const isTouch = coarsePointer || hasTouchPoints;

  let category: DeviceCategory = "desktop";
  if (width < 768 || isMobileUa) {
    category = "mobile";
  } else if (width < 1024 || isTabletUa) {
    category = "tablet";
  }

  return { category, isTouch, width };
}

const VISITOR_NAV_STORAGE_KEY = "sqp_visitor_nav_state";

const VALID_ACTIVE_SCREENS = new Set<ActiveScreen>([
  "login",
  "onboarding",
  "ticket-ready",
  "home",
  "attraction-detail",
  "ropes-queues",
  "ticket-queue",
  "tickets",
  "profile",
]);

const VALID_ATTRACTION_IDS = new Set<AttractionId>([
  "sqp-express",
  "wall-climbing",
  "adventure-ropes",
]);

interface PersistedVisitorNavState {
  activeScreen: ActiveScreen;
  selectedAttractionId: AttractionId;
  selectedTicketId: string;
  readyTicketId: string | null;
  ticketsTab: "my-tickets" | "my-history";
  selectedRopesSubActivity: {
    id: "kiddy-rope" | "rope-course" | "roll-glider";
    name: string;
    code: string;
  } | null;
  profileSubView: ProfileSubView;
}

function readPersistedVisitorNavState(): Partial<PersistedVisitorNavState> | null {
  if (typeof window === "undefined") return null;
  let stored: Partial<PersistedVisitorNavState> = {};
  try {
    const raw = window.sessionStorage.getItem(VISITOR_NAV_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedVisitorNavState>;
      if (parsed && typeof parsed === "object") {
        stored = parsed;
      }
    }
  } catch {
    stored = {};
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get("view") as ActiveScreen | null;
    if (viewParam && VALID_ACTIVE_SCREENS.has(viewParam)) {
      stored.activeScreen = viewParam;
    }
    const attrParam = params.get("attraction") as AttractionId | null;
    if (attrParam && VALID_ATTRACTION_IDS.has(attrParam)) {
      stored.selectedAttractionId = attrParam;
    }
    const ticketParam = params.get("ticket");
    if (ticketParam) {
      stored.selectedTicketId = ticketParam;
    }
    const tabParam = params.get("tab");
    if (tabParam === "my-tickets" || tabParam === "my-history") {
      stored.ticketsTab = tabParam;
    }
  } catch {
    // Ignore URL parsing errors
  }

  return Object.keys(stored).length > 0 ? stored : null;
}

function writePersistedVisitorNavState(state: PersistedVisitorNavState): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      VISITOR_NAV_STORAGE_KEY,
      JSON.stringify(state)
    );
  } catch {
    // Ignore storage quota/privacy errors
  }

  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("claim") || url.searchParams.has("qr")) {
      return;
    }
    if (state.activeScreen === "home") {
      url.searchParams.delete("view");
      url.searchParams.delete("ticket");
      url.searchParams.delete("attraction");
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("view", state.activeScreen);
      if (
        (state.activeScreen === "ticket-queue" ||
          state.activeScreen === "ropes-queues") &&
        state.selectedTicketId
      ) {
        url.searchParams.set("ticket", state.selectedTicketId);
      } else {
        url.searchParams.delete("ticket");
      }
      if (state.activeScreen === "attraction-detail") {
        url.searchParams.set("attraction", state.selectedAttractionId);
      } else {
        url.searchParams.delete("attraction");
      }
      if (state.activeScreen === "tickets") {
        url.searchParams.set("tab", state.ticketsTab);
      } else {
        url.searchParams.delete("tab");
      }
    }
    const nextSearch = url.searchParams.toString();
    const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ""}${url.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState({}, "", nextUrl);
    }
  } catch {
    // Ignore history errors
  }
}

function buildCompactThreeQueueNodes(ticket: VisitorTicket): string[] {
  const nodes = Array.isArray(ticket.queueNodes)
    ? ticket.queueNodes.filter(Boolean)
    : [];
  if (nodes.length === 0) {
    return ["YOU"];
  }
  if (nodes.length <= 3) {
    return nodes;
  }
  const youIdx = nodes.indexOf("YOU");
  if (youIdx === -1) {
    return nodes.slice(-3);
  }
  if (youIdx === 0) {
    return nodes.slice(0, 3);
  }
  if (youIdx === nodes.length - 1) {
    return nodes.slice(-3);
  }
  return nodes.slice(youIdx - 1, youIdx + 2);
}

export default function VisitorPortalApp() {
  // Language Preference (EN / ID)
  const [lang, setLang] = useState<VisitorLang>("en");
  const copy = VISITOR_COPY[lang];
  const langRef = useRef<VisitorLang>(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const handleLanguageChange = useCallback((nextLang: VisitorLang) => {
    setLang(nextLang);
    try {
      window.localStorage.setItem("sqp_visitor_lang", nextLang);
    } catch {
      // Ignore storage error
    }
  }, []);

  // Device Profile (for camera vs file input behavior and multi-column desktop/tablet grid)
  const [device, setDevice] = useState<DeviceProfile>({
    category: "mobile",
    isTouch: true,
    width: 390,
  });

  // Navigation & Auth Session State (Pure Temporary Guest Mode — No Google OAuth)
  const [sessionChecked, setSessionChecked] = useState(false);
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>("login");
  const [authMode, setAuthMode] = useState<AuthMode>("guest");
  const [isAuthLoading, setIsAuthLoading] = useState(false);

  // Database Synced Account & Worker QR State
  const [currentAccountId, setCurrentAccountId] = useState<string>("");
  const [availableWorkerQrs, setAvailableWorkerQrs] = useState<
    WorkerQrTicketRecord[]
  >([]);
  const [isSyncingDb, setIsSyncingDb] = useState<boolean>(false);
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);
  const [isFinishingRopesEarly, setIsFinishingRopesEarly] = useState(false);
  const [rideStatuses, setRideStatuses] = useState<
    Record<AttractionId, RideOperationalStatus>
  >({
    "sqp-express": "BUKA",
    "adventure-ropes": "BUKA",
    "wall-climbing": "BUKA",
  });
  const [rideStatusSummaries, setRideStatusSummaries] = useState<
    Partial<Record<AttractionId, RideOperationalSummary>>
  >({});
  const [adventureRopesRainSuspended, setAdventureRopesRainSuspended] =
    useState(false);

  // Attraction, Ticket, & Sub-Activity Selection
  const [selectedAttractionId, setSelectedAttractionId] =
    useState<AttractionId>("sqp-express");
  const [selectedTicketId, setSelectedTicketId] = useState<string>("");
  const [readyTicketId, setReadyTicketId] = useState<string | null>(null);
  const [selectedRopesSubActivity, setSelectedRopesSubActivity] = useState<{
    id: "kiddy-rope" | "rope-course" | "roll-glider";
    name: string;
    code: string;
  } | null>(null);
  const [ticketsTab, setTicketsTab] = useState<"my-tickets" | "my-history">(
    "my-tickets"
  );

  // Tickets & Preferences
  const [tickets, setTickets] = useState<VisitorTicket[]>([]);
  const [historyTickets, setHistoryTickets] = useState<VisitorTicket[]>([]);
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

  // Modals (all rendered via native <dialog> ModalDialog.tsx)
  const [showClaimWallModal, setShowClaimWallModal] = useState(false);
  const [pendingJoinQueueTicketId, setPendingJoinQueueTicketId] = useState<
    string | null
  >(null);
  const [pendingJoinPartySize, setPendingJoinPartySize] = useState<number>(1);
  const [isLeavingQueue, setIsLeavingQueue] = useState(false);
  const [showIosPushGuideModal, setShowIosPushGuideModal] = useState(false);
  const lastBackSwipeAtRef = useRef<number>(0);
  const historyGuardSeededRef = useRef<boolean>(false);
  const lastHistoryPushKeyRef = useRef<string>("");
  const handlingPopStateRef = useRef<boolean>(false);
  const [showUseTicketModal, setShowUseTicketModal] = useState(false);
  const [showProfileSavedModal, setShowProfileSavedModal] = useState(false);
  const [showPasswordSuccessModal, setShowPasswordSuccessModal] =
    useState(false);
  const [showReceiptScannerModal, setShowReceiptScannerModal] = useState(false);
  const [scannerMode, setScannerMode] = useState<"qr-claim" | "pos-ocr">(
    "qr-claim"
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [calledAlertTicket, setCalledAlertTicket] =
    useState<VisitorTicket | null>(null);
  const [browserNotifPermission, setBrowserNotifPermission] =
    useState<BrowserNotifPermissionState>("default");
  const notifiedCallKeysRef = useRef<Set<string>>(new Set());
  const notifiedMissedKeysRef = useRef<Set<string>>(new Set());

  // Worker QR Claim Scanner State
  const [qrCodeInput, setQrCodeInput] = useState<string>("");
  const [qrScanError, setQrScanError] = useState<string | null>(null);
  const [qrScanMethodNote, setQrScanMethodNote] = useState<string>("");
  const [isClaimingQr, setIsClaimingQr] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const autoClaimStartedRef = useRef<string | null>(null);

  // Receipt VLM Scanner State
  const [vlmCaps, setVlmCaps] =
    useState<BrowserVlmCapabilities>(DEFAULT_VLM_CAPS);

  useEffect(() => {
    const updateDevice = () => setDevice(detectDeviceProfile());
    const initTimer = window.setTimeout(() => {
      updateDevice();
      setVlmCaps(detectBrowserVlmCapabilities());
      setBrowserNotifPermission(getBrowserNotificationPermission());
      try {
        const storedCalled = window.sessionStorage.getItem("sqp_notified_calls");
        if (storedCalled) {
          const parsed = JSON.parse(storedCalled) as unknown;
          if (Array.isArray(parsed)) {
            notifiedCallKeysRef.current = new Set(
              parsed.filter((item): item is string => typeof item === "string")
            );
          }
        }
        const storedMissed = window.sessionStorage.getItem("sqp_notified_missed");
        if (storedMissed) {
          const parsed = JSON.parse(storedMissed) as unknown;
          if (Array.isArray(parsed)) {
            notifiedMissedKeysRef.current = new Set(
              parsed.filter((item): item is string => typeof item === "string")
            );
          }
        }
        const storedLang = window.localStorage.getItem("sqp_visitor_lang");
        if (storedLang === "id" || storedLang === "en") {
          setLang(storedLang);
        }
      } catch {
        // Ignore storage error
      }
    }, 0);
    window.addEventListener("resize", updateDevice);
    window.addEventListener("orientationchange", updateDevice);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener("resize", updateDevice);
      window.removeEventListener("orientationchange", updateDevice);
    };
  }, []);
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

  // Profile & Edit Form State (following forms guide: blur/submit validation, input error clearing)
  const [profileSubView, setProfileSubView] = useState<ProfileSubView>("main");
  const [userProfile, setUserProfile] = useState({
    username: "Kevcak",
    fullName: "Kevin Cakrun",
    email: "kevinCakrun@gmail.com",
    phone: "+62 812-8890-4512",
  });
  const [editProfileDraft, setEditProfileDraft] = useState(userProfile);
  const [editFieldErrors, setEditFieldErrors] = useState<{
    username?: string;
    email?: string;
  }>({});
  const editUsernameRef = useRef<HTMLInputElement | null>(null);
  const editEmailRef = useRef<HTMLInputElement | null>(null);

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const newPasswordInputRef = useRef<HTMLInputElement | null>(null);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const holderDisplayName =
    userProfile.fullName?.trim() || copy.profile.guestName;

  const triggerToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  const stopQrCamera = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    setIsCameraActive(false);
  }, []);

  const applyAccountPayload = useCallback(
    (
      data: {
        authenticated?: boolean;
        authMode?: AuthMode | null;
        googleOAuthEnabled?: boolean;
        account?: DbAccountPublic | null;
        accounts?: DbAccountPublic[];
        activeTickets?: VisitorTicket[];
        historyTickets?: VisitorTicket[];
        rideStatuses?: Record<AttractionId, RideOperationalSummary>;
      },
      options?: { persistAccountId?: boolean }
    ) => {
      if (data.rideStatuses) {
        setRideStatusSummaries(data.rideStatuses);
        setRideStatuses({
          "sqp-express":
            data.rideStatuses["sqp-express"]?.operationalStatus ?? "BUKA",
          "adventure-ropes":
            data.rideStatuses["adventure-ropes"]?.operationalStatus ?? "BUKA",
          "wall-climbing":
            data.rideStatuses["wall-climbing"]?.operationalStatus ?? "BUKA",
        });
        setAdventureRopesRainSuspended(
          Boolean(data.rideStatuses["adventure-ropes"]?.weatherSuspended)
        );
      }
      if (data.account) {
        setCurrentAccountId(data.account.id);
        setAuthMode(data.account.isGuest ? "guest" : "google");
        if (options?.persistAccountId !== false) {
          try {
            if (data.account.isGuest) {
              window.localStorage.removeItem("sqp_active_account_id");
            } else {
              window.localStorage.setItem(
                "sqp_active_account_id",
                data.account.id
              );
            }
          } catch {
            // Ignore storage error
          }
        }
        setUserProfile({
          username: data.account.username,
          fullName: data.account.fullName || copy.profile.guestName,
          email: data.account.email,
          phone: data.account.phone,
        });
      }
      if (data.activeTickets) {
        setTickets(data.activeTickets);
        setSelectedTicketId((prev) => {
          if (
            prev &&
            (data.activeTickets?.some((t) => t.id === prev) ||
              data.historyTickets?.some((t) => t.id === prev))
          ) {
            return prev;
          }
          return data.activeTickets?.[0]?.id || "";
        });
      }
      if (data.historyTickets) {
        setHistoryTickets(data.historyTickets);
      }
    },
    [copy.profile.guestName]
  );

  const syncAvailableWorkerQrs = useCallback(async () => {
    try {
      const res = await fetch("/api/db/worker-qr", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { qrs?: WorkerQrTicketRecord[] };
      if (data.qrs) {
        setAvailableWorkerQrs(data.qrs);
      }
    } catch {
      // Ignore transient network hiccup
    }
  }, []);

  const openScannerModal = useCallback(
    (mode: "qr-claim" | "pos-ocr" = "qr-claim") => {
      setScannerMode(mode);
      setQrScanError(null);
      setShowReceiptScannerModal(true);
      void syncAvailableWorkerQrs();
    },
    [syncAvailableWorkerQrs]
  );

  const closeScannerModal = useCallback(() => {
    stopQrCamera();
    setShowReceiptScannerModal(false);
  }, [stopQrCamera]);

  const syncAccountFromDb = useCallback(
    async (accountIdToLoad: string) => {
      if (!accountIdToLoad) return;
      setIsSyncingDb(true);
      try {
        const res = await fetch(
          `/api/db/accounts?accountId=${encodeURIComponent(accountIdToLoad)}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          applyAccountPayload(data);
        }
      } catch {
        // Keep current client state
      } finally {
        setIsSyncingDb(false);
      }
    },
    [applyAccountPayload]
  );

  // Initial Persistent Session Bootstrap + Deep-Link ?claim= Handling
  useEffect(() => {
    let cancelled = false;

    const bootstrapSession = async () => {
      let savedNonGuestId = "";
      try {
        const raw = window.localStorage.getItem("sqp_active_account_id") || "";
        if (raw && !raw.startsWith("guest-") && raw !== "acc-guest") {
          savedNonGuestId = raw;
        }
      } catch {
        savedNonGuestId = "";
      }

      let claimCodeFromUrl: string | null = null;
      try {
        const params = new URLSearchParams(window.location.search);
        const rawClaimParam = params.get("claim") || params.get("qr");
        if (rawClaimParam) {
          claimCodeFromUrl =
            extractClaimCodeFromQrPayload(rawClaimParam) ||
            rawClaimParam.trim().toUpperCase();
        }
      } catch {
        claimCodeFromUrl = null;
      }

      try {
        const query = savedNonGuestId
          ? `?accountId=${encodeURIComponent(savedNonGuestId)}`
          : "";
        const sessionRes = await fetch(`/api/db/visitor-session${query}`, {
          credentials: "include",
          cache: "no-store",
        });

        if (cancelled) return;

        let activeAccountId = "";
        let isAuthed = false;
        let loadedActiveTickets: VisitorTicket[] = [];
        let loadedHistoryTickets: VisitorTicket[] = [];

        if (sessionRes.ok) {
          const sessionData = await sessionRes.json();
          applyAccountPayload(sessionData, { persistAccountId: false });
          if (sessionData.authenticated && sessionData.account?.id) {
            isAuthed = true;
            activeAccountId = sessionData.account.id;
            loadedActiveTickets = Array.isArray(sessionData.activeTickets)
              ? (sessionData.activeTickets as VisitorTicket[])
              : [];
            loadedHistoryTickets = Array.isArray(sessionData.historyTickets)
              ? (sessionData.historyTickets as VisitorTicket[])
              : [];
          }
        }

        if (
          claimCodeFromUrl &&
          autoClaimStartedRef.current !== claimCodeFromUrl
        ) {
          autoClaimStartedRef.current = claimCodeFromUrl;

          // Ensure unauthenticated deep-link scans get an isolated persistent Guest session
          if (!isAuthed || !activeAccountId) {
            const guestRes = await fetch("/api/db/visitor-session/guest", {
              method: "POST",
              credentials: "include",
            });
            if (guestRes.ok) {
              const guestData = await guestRes.json();
              applyAccountPayload(guestData);
              activeAccountId = guestData.account?.id || "";
              isAuthed = Boolean(activeAccountId);
            }
          }

          if (isAuthed && activeAccountId) {
            setIsClaimingQr(true);
            const claimRes = await fetch("/api/db/tickets", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "claim-qr",
                accountId: activeAccountId,
                claimCode: claimCodeFromUrl,
              }),
            });
            const claimData = await claimRes.json();
            if (!cancelled) {
              if (claimRes.ok) {
                applyAccountPayload(claimData);
                if (claimData.workerQrs) {
                  setAvailableWorkerQrs(claimData.workerQrs);
                }
                if (claimData.ticket) {
                  setSelectedTicketId(claimData.ticket.id);
                  setSelectedAttractionId(claimData.ticket.attractionId);
                  setReadyTicketId(claimData.ticket.id);
                }
                setActiveScreen("ticket-ready");
                // Non-blocking: only show turn-alert prompt when user joins a queue or taps Enable Turn Alerts
              } else {
                await syncAccountFromDb(activeAccountId);
                await syncAvailableWorkerQrs();
                setActiveScreen("home");
                setQrCodeInput(claimCodeFromUrl);
                setQrScanError(
                  claimData.error ||
                    VISITOR_COPY[langRef.current].scanner.errors.claimFailed
                );
                setScannerMode("qr-claim");
                setShowReceiptScannerModal(true);
              }
              setIsClaimingQr(false);
            }
            try {
              window.history.replaceState({}, "", window.location.pathname);
            } catch {
              // Ignore history error
            }
            if (!cancelled) setSessionChecked(true);
            return;
          }
        }

        if (!cancelled) {
          if (isAuthed) {
            const savedNav = readPersistedVisitorNavState();
            const allTickets = [...loadedActiveTickets, ...loadedHistoryTickets];
            const restoredAttraction =
              savedNav?.selectedAttractionId &&
              VALID_ATTRACTION_IDS.has(savedNav.selectedAttractionId) &&
              isAttractionVisible(savedNav.selectedAttractionId)
                ? savedNav.selectedAttractionId
                : "sqp-express";
            const hasSavedTicket = Boolean(
              savedNav?.selectedTicketId &&
                allTickets.some((t) => t.id === savedNav.selectedTicketId)
            );
            const hasReadyTicket = Boolean(
              savedNav?.readyTicketId &&
                loadedActiveTickets.some((t) => t.id === savedNav.readyTicketId)
            );
            const restoredProfileSubView: ProfileSubView =
              !HIDE_ACCOUNT_DATA && savedNav?.profileSubView
                ? savedNav.profileSubView
                : "main";
            const restoredTab: "my-tickets" | "my-history" =
              savedNav?.ticketsTab === "my-history" ? "my-history" : "my-tickets";

            setSelectedAttractionId(restoredAttraction);
            setTicketsTab(restoredTab);
            setProfileSubView(restoredProfileSubView);
            if (hasSavedTicket && savedNav?.selectedTicketId) {
              setSelectedTicketId(savedNav.selectedTicketId);
            }
            if (hasReadyTicket && savedNav?.readyTicketId) {
              setReadyTicketId(savedNav.readyTicketId);
            }
            if (savedNav?.selectedRopesSubActivity) {
              setSelectedRopesSubActivity(savedNav.selectedRopesSubActivity);
            }

            let nextScreen: ActiveScreen =
              savedNav?.activeScreen && VALID_ACTIVE_SCREENS.has(savedNav.activeScreen)
                ? savedNav.activeScreen
                : "home";
            if (nextScreen === "login" || nextScreen === "onboarding") {
              nextScreen = "home";
            } else if (
              (nextScreen === "ticket-queue" || nextScreen === "ropes-queues") &&
              !hasSavedTicket
            ) {
              nextScreen = "tickets";
            } else if (nextScreen === "ticket-ready" && !hasReadyTicket) {
              nextScreen = "tickets";
            }
            setActiveScreen(nextScreen);
          } else {
            setActiveScreen("login");
          }
          setSessionChecked(true);
          void syncAvailableWorkerQrs();
        }
      } catch {
        if (!cancelled) {
          setActiveScreen("login");
          setSessionChecked(true);
        }
      }
    };

    void bootstrapSession();
    return () => {
      cancelled = true;
    };
  }, [applyAccountPayload, syncAccountFromDb, syncAvailableWorkerQrs]);

  useEffect(() => {
    return () => {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!sessionChecked || !currentAccountId || activeScreen === "login") {
      return;
    }
    writePersistedVisitorNavState({
      activeScreen,
      selectedAttractionId,
      selectedTicketId,
      readyTicketId,
      ticketsTab,
      selectedRopesSubActivity,
      profileSubView: HIDE_ACCOUNT_DATA ? "main" : profileSubView,
    });
  }, [
    sessionChecked,
    currentAccountId,
    activeScreen,
    selectedAttractionId,
    selectedTicketId,
    readyTicketId,
    ticketsTab,
    selectedRopesSubActivity,
    profileSubView,
  ]);

  // Android Back-Swipe / Accidental Tab Exit Guard & In-App History Stack
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !sessionChecked ||
      !currentAccountId ||
      activeScreen === "login"
    ) {
      return;
    }
    if (!historyGuardSeededRef.current) {
      historyGuardSeededRef.current = true;
      window.history.replaceState({ sqpGuard: "base" }, "", window.location.href);
      window.history.pushState({ sqpGuard: "root" }, "", window.location.href);
    }
  }, [sessionChecked, currentAccountId, activeScreen]);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !sessionChecked ||
      !currentAccountId ||
      activeScreen === "login"
    ) {
      return;
    }
    if (handlingPopStateRef.current) {
      handlingPopStateRef.current = false;
      return;
    }
    const navKey = `${activeScreen}|${selectedRopesSubActivity?.id ?? ""}|${selectedTicketId}`;
    if (activeScreen !== "home" && navKey !== lastHistoryPushKeyRef.current) {
      lastHistoryPushKeyRef.current = navKey;
      window.history.pushState(
        {
          sqpNav: activeScreen,
          subId: selectedRopesSubActivity?.id ?? null,
        },
        "",
        window.location.href
      );
    } else if (activeScreen === "home") {
      lastHistoryPushKeyRef.current = navKey;
    }
  }, [sessionChecked, currentAccountId, activeScreen, selectedRopesSubActivity, selectedTicketId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      if (!currentAccountId || activeScreen === "login") return;
      if (showReceiptScannerModal) {
        closeScannerModal();
        window.history.pushState({ sqpGuard: "root" }, "", window.location.href);
        return;
      }
      if (activeScreen === "ticket-queue" && selectedRopesSubActivity) {
        handlingPopStateRef.current = true;
        setSelectedRopesSubActivity(null);
        setActiveScreen("ropes-queues");
        return;
      }
      if (activeScreen === "ticket-queue" || activeScreen === "ropes-queues") {
        handlingPopStateRef.current = true;
        setSelectedRopesSubActivity(null);
        setActiveScreen("tickets");
        return;
      }
      if (activeScreen !== "home") {
        handlingPopStateRef.current = true;
        setActiveScreen("home");
        return;
      }
      const nowMs = Date.now();
      if (nowMs - lastBackSwipeAtRef.current > 2500) {
        lastBackSwipeAtRef.current = nowMs;
        window.history.pushState({ sqpGuard: "root" }, "", window.location.href);
        triggerToast(
          lang === "id"
            ? "Geser kembali sekali lagi untuk keluar dari SQP Queue"
            : "Swipe back again to exit SQP Queue"
        );
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentAccountId, activeScreen, selectedRopesSubActivity, showReceiptScannerModal, lang, triggerToast]);

  // Register Service Worker & sync Wake Lock while waiting in queue
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(() => {
        if (getBrowserNotificationPermission() === "granted") {
          void registerServiceWorkerAndSubscribePush();
        }
      }).catch(() => undefined);
    }
  }, [currentAccountId]);

  useEffect(() => {
    const hasActiveQueue = tickets.some((t) => {
      if (t.queueStatus === "in_queue") return true;
      if (t.subQueues) {
        return Object.values(t.subQueues).some((sq) => sq.queueStatus === "in_queue");
      }
      return false;
    });
    if (hasActiveQueue) {
      void acquireQueueWakeLock();
    } else {
      void releaseQueueWakeLock();
    }
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasActiveQueue) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [tickets]);

  // Background Live Sync with Worker operational status (BUKA / JEDA / TUTUP), queue calls & ticket expiry
  useEffect(() => {
    if (!sessionChecked || !currentAccountId || activeScreen === "login") {
      return;
    }
    let inFlight = false;
    const syncOnce = async () => {
      if (inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        const res = await fetch(
          `/api/db/accounts?accountId=${encodeURIComponent(currentAccountId)}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          applyAccountPayload(await res.json(), { persistAccountId: false });
        }
      } catch {
        // Ignore transient offline hiccup
      } finally {
        inFlight = false;
      }
    };

    const timer = window.setInterval(() => {
      void syncOnce();
    }, 2500);
    const onActive = () => {
      if (document.visibilityState === "visible") {
        void syncOnce();
      }
    };
    document.addEventListener("visibilitychange", onActive);
    window.addEventListener("focus", onActive);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onActive);
      window.removeEventListener("focus", onActive);
    };
  }, [sessionChecked, currentAccountId, activeScreen, applyAccountPayload]);

  // Trigger in-app alert, chime, vibration, and browser notification when staff/admin calls the visitor
  useEffect(() => {
    const calledTickets = tickets.filter(
      (t) => t.queueStatus === "in_queue" && t.queueCallStatus === "CALLED"
    );
    document.title =
      calledTickets.length > 0
        ? lang === "id"
          ? "🔔 Giliran Anda! — SQP Park"
          : "🔔 It's Your Turn! — SQP Park"
        : "SQP Park — Virtual Queue";

    const missedTicket = tickets.find((t) => {
      if (t.queueStatus !== "not_joined" || t.queueCallStatus !== "MISSED") {
        return false;
      }
      const key = `${t.id}:${t.calledAt || "missed"}`;
      return !notifiedMissedKeysRef.current.has(key);
    });
    if (missedTicket) {
      const missedKey = `${missedTicket.id}:${missedTicket.calledAt || "missed"}`;
      notifiedMissedKeysRef.current.add(missedKey);
      try {
        window.sessionStorage.setItem(
          "sqp_notified_missed",
          JSON.stringify(Array.from(notifiedMissedKeysRef.current))
        );
      } catch {
        // Ignore storage error
      }
      triggerToast(
        lang === "id"
          ? `Giliran ${missedTicket.attractionName} terlewat. Tiket Anda belum terpakai — silakan Gabung Antrean lagi.`
          : `Your ${missedTicket.attractionName} turn was missed. Your ticket is still unused — please Join Queue again.`
      );
    }

    const nextToNotify = calledTickets.find((t) => {
      const key = `${t.id}:${t.calledAt || "called"}`;
      return !notifiedCallKeysRef.current.has(key);
    });

    const syncTimer = window.setTimeout(() => {
      setCalledAlertTicket((prev) => {
        if (nextToNotify) return nextToNotify;
        if (
          prev &&
          !tickets.some(
            (t) =>
              t.id === prev.id &&
              t.queueStatus === "in_queue" &&
              t.queueCallStatus === "CALLED"
          )
        ) {
          return null;
        }
        return prev;
      });
      setShowUseTicketModal((prev) =>
        prev && !tickets.some((t) => t.queueStatus === "in_queue")
          ? false
          : prev
      );
    }, 0);

    if (!nextToNotify) {
      return () => window.clearTimeout(syncTimer);
    }

    const callKey = `${nextToNotify.id}:${nextToNotify.calledAt || "called"}`;
    notifiedCallKeysRef.current.add(callKey);
    try {
      window.sessionStorage.setItem(
        "sqp_notified_calls",
        JSON.stringify(Array.from(notifiedCallKeysRef.current))
      );
    } catch {
      // Ignore storage error
    }

    const ticketCode =
      nextToNotify.calledTicketNumber || nextToNotify.queuePosition;
    const notifTitle =
      lang === "id"
        ? `Giliran Anda Dipanggil — ${nextToNotify.attractionName}`
        : `It's Your Turn — ${nextToNotify.attractionName}`;
    const notifBody =
      lang === "id"
        ? `Tiket ${ticketCode} dipanggil. Silakan menuju pintu masuk wahana sekarang.`
        : `Ticket ${ticketCode} is called. Please head to the ride entrance now.`;

    playCallChime();
    triggerCallVibration();
    sendBrowserCallNotification(notifTitle, notifBody, callKey);
    return () => window.clearTimeout(syncTimer);
  }, [tickets, lang, triggerToast]);

  const currentAttraction = getLocalizedAttraction(selectedAttractionId, lang);
  const currentTicket =
    tickets.find((t) => t.id === selectedTicketId) ||
    historyTickets.find((t) => t.id === selectedTicketId) ||
    tickets[0] ||
    historyTickets[0];
  const readyTicket =
    tickets.find((t) => t.id === readyTicketId) || currentTicket;

  const isMultiColumnLayout =
    device.category === "desktop" || device.category === "tablet";

  // Navigation Helpers
  const openAttractionDetail = (attractionId: AttractionId) => {
    setSelectedAttractionId(attractionId);
    setActiveScreen("attraction-detail");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openTicketQueueView = (ticketId: string) => {
    const activeFound = tickets.find((t) => t.id === ticketId);
    const historyFound = historyTickets.find((t) => t.id === ticketId);
    const found = activeFound || historyFound;
    if (found) {
      setSelectedTicketId(found.id);
      setSelectedAttractionId(found.attractionId);
      setSelectedRopesSubActivity(null);
      if (
        found.attractionId === "adventure-ropes" &&
        found.queueStatus !== "used" &&
        found.ropesScope !== "roll-glider-only"
      ) {
        setActiveScreen("ropes-queues");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
    }
    setActiveScreen("ticket-queue");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openTicketForAttraction = (attractionId: AttractionId) => {
    const found = tickets.find((t) => t.attractionId === attractionId);
    if (found) {
      openTicketQueueView(found.id);
      return;
    }

    if (attractionId === "sqp-express" || attractionId === "adventure-ropes") {
      openScannerModal("qr-claim");
      triggerToast(
        lang === "id"
          ? `Pindai QR dari petugas untuk klaim tiket ${ATTRACTIONS[attractionId].name}.`
          : `Scan a staff QR to claim your ${ATTRACTIONS[attractionId].name} ticket.`
      );
      return;
    }

    // Wall Climbing Free Pass -> Figma 492:6899 confirmation modal
    setShowClaimWallModal(true);
  };

  const handleConfirmClaimWallClimbing = async () => {
    setShowClaimWallModal(false);
    const attr = ATTRACTIONS["wall-climbing"];
    const newTkt: VisitorTicket = {
      id: `tkt-wall-climbing-${Date.now()}`,
      receiptId: `FREE-${String(Date.now()).slice(-6)}`,
      attractionId: "wall-climbing",
      attractionName: attr.name,
      cardThumbImage: attr.cardImage,
      myTicketsIllustration: attr.ticketIllustration,
      myTicketsBg: attr.ticketCardBg,
      guestSummaryHome: copy.tickets.wallClaimHomeSummary,
      guestSummaryMyTickets: copy.tickets.wallClaimListSummary,
      holderName: holderDisplayName,
      membersLabel: copy.tickets.wallClaimMembers,
      validDateLine1: copy.tickets.wallClaimValidToday,
      validDateLine2: "08.00 - 18.00",
      includes: copy.tickets.wallClaimIncludes,
      queueStatus: "not_joined",
      queuePosition: "-",
      queueNodes: ["YOU"],
      estimatedBoardingTime: "16:45",
      joinedQueueAt: "15.30",
    };

    try {
      const res = await fetch("/api/db/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add-tickets",
          accountId: currentAccountId,
          tickets: [newTkt],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        applyAccountPayload(data);
        const createdId = data.activeTickets?.[0]?.id || newTkt.id;
        setSelectedTicketId(createdId);
        setReadyTicketId(createdId);
      } else {
        setTickets((prev) => [newTkt, ...prev]);
        setSelectedTicketId(newTkt.id);
        setReadyTicketId(newTkt.id);
      }
    } catch {
      setTickets((prev) => [newTkt, ...prev]);
      setSelectedTicketId(newTkt.id);
      setReadyTicketId(newTkt.id);
    }

    setSelectedAttractionId("wall-climbing");
    setActiveScreen("ticket-ready");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleRequestJoinQueue = (ticketId: string) => {
    const tkt = tickets.find((t) => t.id === ticketId);
    if (!tkt) return;

    if (tkt.isExpired) {
      triggerToast(copy.queue.expiredWarning);
      return;
    }

    const opStatus = rideStatuses[tkt.attractionId];
    if (opStatus === "JEDA") {
      triggerToast(copy.queue.pausedWarning(tkt.attractionName));
      return;
    }
    if (opStatus === "TUTUP") {
      triggerToast(copy.queue.closedWarning(tkt.attractionName));
      return;
    }

    const activeSubId =
      tkt.attractionId === "adventure-ropes"
        ? selectedRopesSubActivity?.id ?? "roll-glider"
        : undefined;
    const subState =
      activeSubId && tkt.subQueues ? tkt.subQueues[activeSubId] : undefined;
    setPendingJoinPartySize(subState ? subState.defaultPartySize : (tkt.totalParticipants ?? 1));
    setPendingJoinQueueTicketId(ticketId);
  };

  const handleConfirmJoinQueue = async () => {
    const ticketId = pendingJoinQueueTicketId;
    if (!ticketId) return;
    unlockCallChimeAudio();
    setPendingJoinQueueTicketId(null);

    const tkt = tickets.find((t) => t.id === ticketId);
    if (!tkt) return;
    const isRopes = tkt.attractionId === "adventure-ropes";
    const subId = isRopes
      ? selectedRopesSubActivity?.id ?? "roll-glider"
      : undefined;

    try {
      const res = await fetch("/api/db/tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: currentAccountId,
          ticketId,
          action: "join_queue",
          ...(subId ? { subActivityId: subId, partySize: pendingJoinPartySize } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        triggerToast(data.error || copy.errors.joinQueueFailed);
        await syncAccountFromDb(currentAccountId);
        return;
      }
      applyAccountPayload(data);
      const assignedPos =
        subId && data.ticket?.subQueues?.[subId]?.queuePosition
          ? data.ticket.subQueues[subId].queuePosition
          : data.ticket?.queuePosition ?? tkt.queuePosition;
      const label =
        subId && selectedRopesSubActivity
          ? selectedRopesSubActivity.name
          : tkt.attractionName;
      triggerToast(
        lang === "id"
          ? `Berhasil masuk antrean ${label}! Posisi: ${assignedPos}`
          : `Joined virtual queue for ${label}! Position: ${assignedPos}`
      );
      if (getBrowserNotificationPermission() === "default") {
        const plat = detectNotificationPlatform();
        if (plat.needsIosHomeScreenInstall) {
          setShowIosPushGuideModal(true);
        }
      }
    } catch {
      triggerToast(copy.errors.dbConnectFailed);
    }
  };

  const handleLeaveQueue = async (ticketId: string) => {
    const tkt = tickets.find((t) => t.id === ticketId);
    if (!tkt) return;
    setIsLeavingQueue(true);
    const subId =
      tkt.attractionId === "adventure-ropes"
        ? selectedRopesSubActivity?.id ?? "roll-glider"
        : undefined;
    try {
      const res = await fetch("/api/db/tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: currentAccountId,
          ticketId,
          action: "leave_queue",
          ...(subId ? { subActivityId: subId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        triggerToast(data.error || copy.errors.dbConnectFailed);
        return;
      }
      applyAccountPayload(data);
      triggerToast(
        lang === "id"
          ? "Anda telah keluar dari antrean."
          : "You left the virtual queue."
      );
    } catch {
      triggerToast(copy.errors.dbConnectFailed);
    } finally {
      setIsLeavingQueue(false);
    }
  };

  const handleConfirmUseTicket = async () => {
    if (!currentTicket) return;
    setShowUseTicketModal(false);

    const isRopesSubCourse =
      currentTicket.attractionId === "adventure-ropes" &&
      Boolean(selectedRopesSubActivity);
    const subCourse = selectedRopesSubActivity;

    try {
      const res = await fetch("/api/db/tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: currentAccountId,
          ticketId: currentTicket.id,
          action: isRopesSubCourse ? "complete_sub_activity" : "use_ticket",
          ...(isRopesSubCourse && subCourse
            ? { subActivityId: subCourse.id }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        triggerToast(data.error || copy.errors.dbConnectFailed);
        return;
      }
      applyAccountPayload(data);

      const updatedTicket: VisitorTicket | undefined = data.ticket;
      if (isRopesSubCourse && updatedTicket?.queueStatus !== "used") {
        setSelectedRopesSubActivity(null);
        setActiveScreen("ropes-queues");
        triggerToast(
          lang === "id"
            ? `${subCourse?.name ?? "Wahana"} selesai di-redeem! Wahana lain tetap tersedia.`
            : `${subCourse?.name ?? "Activity"} redeemed! Your other courses remain available.`
        );
        return;
      }
    } catch {
      triggerToast(copy.errors.dbConnectFailed);
      return;
    }

    setSelectedRopesSubActivity(null);
    setTicketsTab("my-history");
    setActiveScreen("tickets");
    triggerToast(
      lang === "id"
        ? `Tiket ${currentTicket.attractionName} berhasil di-redeem!`
        : `Ticket for ${currentTicket.attractionName} redeemed!`
    );
  };

  const handleFinishRopesEarly = async () => {
    if (!currentTicket) return;
    setIsFinishingRopesEarly(true);
    try {
      const res = await fetch("/api/db/tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: currentAccountId,
          ticketId: currentTicket.id,
          action: "finish_ropes_early",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        triggerToast(data.error || copy.errors.dbConnectFailed);
        return;
      }
      applyAccountPayload(data);
      setSelectedRopesSubActivity(null);
      setTicketsTab("my-history");
      setActiveScreen("tickets");
      triggerToast(
        lang === "id"
          ? "Adventure Ropes selesai & dipindahkan ke Riwayat!"
          : "Adventure Ropes finished and saved to My History!"
      );
    } catch {
      triggerToast(copy.errors.dbConnectFailed);
    } finally {
      setIsFinishingRopesEarly(false);
    }
  };

  // Pure Temporary Guest Session Handler (Google OAuth removed per IT Lead security policy)
  const handleContinueAsGuest = async () => {
    setIsAuthLoading(true);
    try {
      const res = await fetch("/api/db/visitor-session/guest", {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) {
        triggerToast(data.error || copy.errors.guestSessionFailed);
        return;
      }
      applyAccountPayload(data);
      setActiveScreen("home");
      triggerToast(
        lang === "id"
          ? data.returningDevice
            ? "Perangkat tamu dikenali — tiket dipulihkan!"
            : `Masuk sebagai ${data.account?.fullName || "Tamu"}`
          : data.returningDevice
            ? "Welcome back! Your guest tickets are restored."
            : `Signed in as ${data.account?.fullName || "Guest"}`
      );
    } catch {
      triggerToast(copy.errors.serverConnectFailed);
    } finally {
      setIsAuthLoading(false);
    }
  };

  // Worker QR Claim Handlers (SQP Express & Roll Glider)
  const handleClaimWorkerQrCode = async (rawCode?: string) => {
    const rawInput = rawCode ?? qrCodeInput;
    const code = extractClaimCodeFromQrPayload(rawInput) ?? "";
    if (!code) {
      setQrScanError(copy.scanner.errors.enterQrFirst);
      return;
    }
    setQrScanError(null);
    setIsClaimingQr(true);
    try {
      const res = await fetch("/api/db/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "claim-qr",
          accountId: currentAccountId,
          claimCode: code,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQrScanError(data.error || copy.scanner.errors.claimFailed);
        return;
      }

      applyAccountPayload(data);
      if (data.workerQrs) {
        setAvailableWorkerQrs(data.workerQrs);
      }
      if (data.ticket) {
        setSelectedTicketId(data.ticket.id);
        setSelectedAttractionId(data.ticket.attractionId);
        setReadyTicketId(data.ticket.id);
      }
      stopQrCamera();
      setQrCodeInput("");
      setQrScanMethodNote("");
      setShowReceiptScannerModal(false);
      setActiveScreen("ticket-ready");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setQrScanError(copy.scanner.errors.dbConnectFailed);
    } finally {
      setIsClaimingQr(false);
    }
  };

  const handleQrImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrScanError(null);
    setQrScanMethodNote(copy.scanner.statusNotes.scanningQrImage);
    try {
      const decoded = await decodeUploadedQrImage(file);
      if (decoded.claimCode) {
        setQrCodeInput(decoded.claimCode);
        setQrScanMethodNote(
          copy.scanner.statusNotes.detectedMethod(
            decoded.method,
            decoded.claimCode
          )
        );
        await handleClaimWorkerQrCode(decoded.claimCode);
      } else {
        setQrScanMethodNote("");
        setQrScanError(copy.scanner.errors.qrNotReadable);
      }
    } catch {
      setQrScanMethodNote("");
      setQrScanError(copy.scanner.errors.qrFileReadFailed);
    }
  };

  const handleStartLiveQrCamera = async () => {
    setQrScanError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setQrScanError(copy.scanner.errors.cameraUnavailable);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      cameraStreamRef.current = stream;
      setIsCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => undefined);
        }
      }, 60);

      type BarcodeDetectorCtor = new (opts: { formats: string[] }) => {
        detect: (src: ImageBitmapSource) => Promise<{ rawValue?: string }[]>;
      };
      const win = window as unknown as {
        BarcodeDetector?: BarcodeDetectorCtor;
      };
      const detector =
        typeof win.BarcodeDetector === "function"
          ? new win.BarcodeDetector({ formats: ["qr_code"] })
          : null;

      setQrScanMethodNote(copy.scanner.statusNotes.cameraActive);

      const scanCanvas = document.createElement("canvas");
      const scanCtx = scanCanvas.getContext("2d", {
        willReadFrequently: true,
      });

      const scanFrame = async () => {
        if (!cameraStreamRef.current || !videoRef.current) return;
        try {
          if (
            videoRef.current.readyState >= 2 &&
            videoRef.current.videoWidth > 0 &&
            videoRef.current.videoHeight > 0
          ) {
            const vw = videoRef.current.videoWidth;
            const vh = videoRef.current.videoHeight;
            const scale = Math.min(1, 720 / Math.max(vw, vh));
            const cw = Math.max(1, Math.round(vw * scale));
            const ch = Math.max(1, Math.round(vh * scale));
            if (scanCanvas.width !== cw || scanCanvas.height !== ch) {
              scanCanvas.width = cw;
              scanCanvas.height = ch;
            }

            let rawPayload: string | null = null;
            if (scanCtx) {
              scanCtx.drawImage(videoRef.current, 0, 0, cw, ch);
              const imageData = scanCtx.getImageData(0, 0, cw, ch);
              rawPayload = decodeQrFromImageData(imageData);
            }

            if (!rawPayload && detector) {
              const found = await detector.detect(videoRef.current);
              rawPayload =
                found.find((f) => Boolean(f.rawValue))?.rawValue ?? null;
            }

            if (rawPayload) {
              const extractedCode =
                extractClaimCodeFromQrPayload(rawPayload) ||
                rawPayload.trim().toUpperCase();
              setQrCodeInput(extractedCode);
              setQrScanMethodNote(
                copy.scanner.statusNotes.detectedCamera(extractedCode)
              );
              stopQrCamera();
              await handleClaimWorkerQrCode(extractedCode);
              return;
            }
          }
        } catch {
          // Continue polling
        }
        if (cameraStreamRef.current) {
          window.setTimeout(scanFrame, 280);
        }
      };
      window.setTimeout(scanFrame, 350);
    } catch {
      setQrScanError(copy.scanner.errors.cameraDenied);
    }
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
        holderDisplayName,
        lang,
        onStep: (step) => setVlmStepText(step),
      });
      setLastScanResult(result);
    } catch {
      triggerToast(copy.scanner.errors.receiptReadFailed);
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
        holderDisplayName,
        lang,
        onStep: (step) => setVlmStepText(step),
      });
      setLastScanResult(result);
    } finally {
      setIsScanningReceipt(false);
      setVlmStepText("");
    }
  };

  const handleApplyScannedReceiptTickets = async () => {
    if (!lastScanResult) return;
    try {
      const res = await fetch("/api/db/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add-tickets",
          accountId: currentAccountId,
          tickets: lastScanResult.tickets,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        applyAccountPayload(data);
        if (data.activeTickets?.[0]) {
          setSelectedTicketId(data.activeTickets[0].id);
          setSelectedAttractionId(data.activeTickets[0].attractionId);
          setReadyTicketId(data.activeTickets[0].id);
        }
      } else {
        setTickets((prev) => [...lastScanResult.tickets, ...prev]);
        const first = lastScanResult.tickets[0];
        if (first) {
          setSelectedTicketId(first.id);
          setReadyTicketId(first.id);
        }
      }
    } catch {
      setTickets((prev) => [...lastScanResult.tickets, ...prev]);
      const first = lastScanResult.tickets[0];
      if (first) {
        setSelectedTicketId(first.id);
        setReadyTicketId(first.id);
      }
    }

    setShowReceiptScannerModal(false);
    setActiveScreen("ticket-ready");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const validateUsername = (val: string): string | undefined => {
    if (val.trim().length < 3) return copy.profile.validationUsername;
    return undefined;
  };

  const validateEmail = (val: string): string | undefined => {
    const trimmed = val.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return copy.profile.validationEmail;
    }
    return undefined;
  };

  const bottomNavTab: "home" | "tickets" | "profile" =
    activeScreen === "tickets"
      ? "tickets"
      : activeScreen === "profile"
      ? "profile"
      : "home";

  const showFloatingNav =
    sessionChecked &&
    activeScreen !== "login" &&
    activeScreen !== "onboarding" &&
    activeScreen !== "ticket-ready";

  // ============================================================================
  // 1. HOME SCREEN (Figma 28:3584 — Warm Cream #FFF4DC Canvas, Profile Icon, Ticket Carousel)
  // ============================================================================
  const renderHomeScreen = () => (
    <div className="w-full min-h-dvh md:min-h-[calc(100dvh-4rem)] pb-28 md:pb-14 bg-[#FFF4DC]">
      {/* Top Hero Banner with Top-Left Title, Mobile-Only Profile + Lang, Convex Warm Cream Curve */}
      <div className="w-full md:max-w-6xl md:mx-auto md:px-8 md:pt-7">
        <div className="relative w-full overflow-hidden md:rounded-[28px] md:shadow-sm">
          <div className="relative w-full h-[268px] md:h-[320px]">
            <img
              src="/assets/visitor/hero-bg.png"
              alt="Scientia Square Park"
              fetchPriority="high"
              width={1200}
              height={330}
              className="w-full h-full object-cover object-[center_28%]"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/15 to-black/25" />

            {/* Top Bar inside Hero: Hero Headline + Mobile-Only Profile Icon & Lang Toggle */}
            <div className="absolute top-6 left-5 right-5 md:top-9 md:left-9 md:right-9 flex items-start justify-between gap-3 z-10 text-white">
              <div>
                <h1 className="font-extrabold text-[28px] md:text-[38px] leading-[1.12] tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
                  {copy.home.heroTitle}
                </h1>
                <p className="font-medium text-[15px] md:text-[18px] text-white/95 leading-[1.28] mt-1.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
                  {copy.home.heroSubtitleLine1}
                  <br />
                  {copy.home.heroSubtitleLine2}
                </p>
              </div>

              <div className="flex md:hidden items-center gap-2 shrink-0">
                <VisitorLangToggle
                  lang={lang}
                  onChange={handleLanguageChange}
                  variant="glass"
                />
                <button
                  type="button"
                  aria-label={copy.home.profileAria}
                  onClick={() => {
                    setProfileSubView("main");
                    setActiveScreen("profile");
                  }}
                  className="w-[40px] h-[40px] rounded-full bg-white/95 hover:bg-white text-[#4D8B45] shadow-md flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
                >
                  <svg
                    className="w-6 h-6"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2m0 3.5a3.25 3.25 0 1 1-3.25 3.25A3.25 3.25 0 0 1 12 5.5m0 14a7.7 7.7 0 0 1-5.8-2.64c.03-1.92 3.87-2.98 5.8-2.98s5.77 1.06 5.8 2.98A7.7 7.7 0 0 1 12 19.5" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Convex Warm Cream Arch at Bottom of Hero (Mobile only) */}
            <div className="md:hidden absolute -bottom-7 left-[-10%] right-[-10%] h-14 bg-[#FFF4DC] rounded-t-[50%] z-10" />
          </div>
        </div>
      </div>

      {/* Main Content Layout: 1-column Mobile, Full-Width Stacked Desktop */}
      <div className="relative z-20 -mt-1 md:mt-8 max-w-6xl mx-auto px-5 md:px-8 space-y-7 md:space-y-9">
        {/* Section 1: Your Ticket */}
        <section>
          <div className="flex items-center justify-between gap-2 mb-3 md:mb-4">
            <h2 className="font-bold text-[17px] md:text-[20px] text-[#1E1E1E]">
              {copy.home.yourTicketHeading}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openScannerModal("qr-claim")}
                className="inline-flex md:hidden items-center gap-1 bg-[#E8EFD9] hover:bg-[#dce7c6] text-[#4D8B45] font-bold text-[11.5px] px-3 py-1.5 rounded-full transition-colors cursor-pointer"
              >
                <span>📷 {copy.home.scanQrButton}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTicketsTab("my-tickets");
                  setActiveScreen("tickets");
                }}
                className="text-[12.5px] md:text-[13.5px] font-bold text-[#4D8B45] hover:underline cursor-pointer"
              >
                {copy.home.seeAll} ({tickets.length})
              </button>
            </div>
          </div>

          {tickets.length === 0 ? (
            <div className="bg-[#FAFDF6] border border-[#E2EAD9] rounded-[20px] p-6 md:px-7 md:py-5 text-center md:text-left md:flex md:items-center md:justify-between md:gap-6 shadow-xs">
              <div>
                <p className="font-bold text-[15px] md:text-[16px] text-[#263B29]">
                  {copy.home.noTicketsTitle}
                </p>
                <p className="text-[12.5px] md:text-[13.5px] text-[#6B665C] mt-1">
                  {copy.home.noTicketsDesc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openScannerModal("qr-claim")}
                className="mt-3.5 md:mt-0 shrink-0 bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[12.5px] md:text-[13.5px] px-5 py-2.5 rounded-full cursor-pointer shadow-xs transition-colors"
              >
                {copy.home.scanQrButton}
              </button>
            </div>
          ) : (
            <HomeTicketCarousel
              tickets={tickets}
              copy={copy}
              onSelectTicket={openTicketQueueView}
            />
          )}
        </section>

        {/* Section 2: Explore Attractions */}
        <section>
          <h2 className="font-bold text-[17px] md:text-[20px] text-[#1E1E1E] mb-3 md:mb-4">
            {copy.home.exploreHeading}
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
            {(
              [
                "sqp-express",
                "adventure-ropes",
                "wall-climbing",
              ] as AttractionId[]
            )
              .filter((attrId) => isAttractionVisible(attrId))
              .map((attrId) => {
              const attr = getLocalizedAttraction(attrId, lang);
              const opStatus = rideStatuses[attrId];
              return (
                <div
                  key={attr.id}
                  onClick={() => openAttractionDetail(attr.id)}
                  className="group relative h-[205px] md:h-[270px] w-full rounded-[22px] overflow-hidden shadow-sm hover:shadow-md transition-all cursor-pointer bg-[#E8EFD9]"
                >
                  <img
                    src={attr.cardImage}
                    alt={attr.name}
                    loading="lazy"
                    width={640}
                    height={270}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  {(opStatus !== "BUKA" ||
                    (attrId === "adventure-ropes" &&
                      adventureRopesRainSuspended)) && (
                    <span
                      className={`absolute top-3 left-3 text-[11px] font-bold px-3 py-1 rounded-full shadow-xs ${
                        opStatus === "TUTUP" ||
                        (attrId === "adventure-ropes" &&
                          adventureRopesRainSuspended)
                          ? "bg-[#FCE8E6] text-[#B42318]"
                          : "bg-[#FEF3C7] text-[#92400E]"
                      }`}
                    >
                      {attrId === "adventure-ropes" &&
                      adventureRopesRainSuspended
                        ? copy.statuses.rainClosedShort
                        : opStatus === "TUTUP"
                          ? copy.statuses.closedShort
                          : copy.statuses.pausedShort}
                    </span>
                  )}

                  {/* Overlaid White Rounded Info Card at Bottom */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 md:bottom-3 md:left-3 md:right-3 bg-white rounded-[18px] px-4 py-3 shadow-xs flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold text-[15.5px] md:text-[16px] text-[#263B29] leading-tight truncate">
                        {attr.name}
                      </h3>
                      <div className="mt-1 space-y-0.5 text-[11.5px] text-[#6B665C]">
                        <div className="flex items-center gap-1.5">
                          <img
                            src="/assets/visitor/icon-clock.svg"
                            alt=""
                            className="w-3.5 h-3.5 shrink-0"
                          />
                          <span className="truncate">{attr.shortHours}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <img
                            src="/assets/visitor/icon-price-tag.svg"
                            alt=""
                            className="w-3.5 h-3.5 shrink-0"
                          />
                          <span className="font-medium text-[#6B665C] truncate">
                            {attr.shortPrice}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openAttractionDetail(attr.id);
                      }}
                      className="bg-[#4D8B45] hover:bg-[#3b6e34] text-white font-semibold text-[12px] px-4 py-2 rounded-full shrink-0 transition-colors cursor-pointer"
                    >
                      {copy.home.viewDetail}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );

  // ============================================================================
  // 2. ATTRACTION DETAIL SCREEN (Figma 93:32996, 443:6687, 453:6801)
  // ============================================================================
  const renderAttractionDetailScreen = () => {
    const attr = currentAttraction;
    const isExpanded = expandedDescription[attr.id];
    const alertEnabled = smartAlerts[attr.id];
    const hasExistingTicket = tickets.some((t) => t.attractionId === attr.id);
    const ctaText =
      attr.id === "wall-climbing" && !hasExistingTicket
        ? copy.detail.claimFreePass
        : copy.detail.viewMyTicket;

    return (
      <div className="w-full pb-28 md:pb-12 bg-white md:max-w-4xl md:mx-auto md:my-7 md:rounded-[28px] md:shadow-sm md:border md:border-[#E5ECE1] md:overflow-hidden">
        {/* Top Hero Image + Back Button */}
        <div className="relative w-full h-[250px] md:h-[320px] overflow-hidden">
          <img
            src={attr.heroImage}
            alt={attr.name}
            width={900}
            height={300}
            className="w-full h-full object-cover"
          />

          <button
            type="button"
            onClick={() => setActiveScreen("home")}
            aria-label={copy.detail.backHomeAria}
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

        {/* Overlapping Fresh Lime (#A8C943) Rounded Top Banner (Live Data & Live Wait Estimate) */}
        <div className="relative z-10 -mt-6 w-full bg-[#A8C943] rounded-t-[28px] pt-2.5 pb-7 flex items-center justify-center px-4">
          {(() => {
            const summary = rideStatusSummaries[attr.id];
            const opStatus = rideStatuses[attr.id];
            const liveWait = summary?.estimatedWaitMinutes ?? 0;
            const liveInQueue = summary?.waitingCount ?? 0;
            if (opStatus === "TUTUP") {
              return (
                <div className="text-[#9B2C20] font-extrabold text-[15px] sm:text-[16px]">
                  {lang === "id"
                    ? "Wahana Tutup — Antrean Tidak Tersedia"
                    : "Attraction Closed — Queue Unavailable"}
                </div>
              );
            }
            if (opStatus === "JEDA") {
              return (
                <div className="flex items-center gap-3 text-[#263B29] font-extrabold text-[15px] sm:text-[16px] flex-wrap justify-center tabular-nums">
                  <span>
                    {lang === "id"
                      ? "Antrean Dijeda · Estimasi tertunda"
                      : "Queue Paused · Estimate on hold"}
                  </span>
                  <span className="h-4.5 w-[2px] bg-[#263B29]/45 rounded-full" />
                  <span>
                    {liveInQueue} {copy.detail.inQueue}
                  </span>
                </div>
              );
            }
            return (
              <div className="flex items-center gap-3.5 text-[#263B29] font-extrabold text-[16.5px] sm:text-[18px] tabular-nums tracking-tight">
                <span>
                  {liveWait} {copy.detail.minWait}
                </span>
                <span className="h-5 w-[2px] bg-[#263B29]/45 rounded-full" />
                <span>
                  {liveInQueue} {copy.detail.inQueue}
                </span>
              </div>
            );
          })()}
        </div>

        {/* Overlapping Clean White (#FFFFFF) Main Sheet */}
        <div className="relative z-20 -mt-4 bg-white rounded-t-[28px] px-5 lg:px-8 pt-5">
          {/* Header Row */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              <img
                src={attr.avatarImage}
                alt={attr.name}
                width={56}
                height={56}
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

            <span
              className={`mt-1 font-semibold text-[12px] px-3 py-1 rounded-full inline-flex items-center gap-1.5 shrink-0 ${
                rideStatuses[attr.id] === "TUTUP"
                  ? "bg-[#FCE8E6] text-[#B42318]"
                  : rideStatuses[attr.id] === "JEDA"
                    ? "bg-[#FEF3C7] text-[#92400E]"
                    : "bg-[#E8EFD9] text-[#4D8B45]"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  rideStatuses[attr.id] === "TUTUP"
                    ? "bg-[#B42318]"
                    : rideStatuses[attr.id] === "JEDA"
                      ? "bg-[#D97706]"
                      : "bg-[#4D8B45]"
                }`}
              />
              {rideStatuses[attr.id] === "TUTUP"
                ? copy.statuses.closedShort
                : rideStatuses[attr.id] === "JEDA"
                  ? copy.statuses.pausedShort
                  : copy.statuses.open}
            </span>
          </div>

          {/* Description Section */}
          <div className="mt-4">
            <h2 className="font-bold text-[16px] text-[#263B29] mb-1">
              {copy.detail.description}
            </h2>
            <p className="text-[13px] text-[#6B665C] leading-relaxed">
              {attr.id === "sqp-express" && !isExpanded ? (
                <>
                  {attr.collapsedDescription ?? attr.description}{" "}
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
                    {copy.detail.readMore}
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
                      {copy.detail.showLess}
                    </button>
                  )}
                </>
              )}
            </p>
          </div>

          {attr.id === "adventure-ropes" && (
            <div
              role={adventureRopesRainSuspended ? "alert" : "note"}
              className={`mt-4 rounded-[18px] px-4 py-3 text-[12.5px] font-semibold border ${
                adventureRopesRainSuspended
                  ? "bg-[#FCE8E6] border-[#F5C2BE] text-[#B42318]"
                  : "bg-[#FEF6E0] border-[#F2C94C]/60 text-[#7A5200]"
              }`}
            >
              <span className="font-extrabold">
                {copy.queue.rainNoticeTitle}:{" "}
              </span>
              {copy.queue.rainWarning}
            </div>
          )}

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
                  {copy.detail.smartAlerts}
                </h3>
                <p className="text-[11.5px] text-[#6B665C]">
                  {copy.detail.smartAlertsSub}
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-label={copy.detail.smartAlerts}
              aria-checked={alertEnabled}
              onClick={() => {
                const nextVal = !alertEnabled;
                setSmartAlerts((prev) => ({ ...prev, [attr.id]: nextVal }));
                triggerToast(
                  nextVal
                    ? `${copy.detail.smartAlerts}: ${copy.detail.smartAlertOn} (${attr.name})`
                    : `${copy.detail.smartAlerts}: ${copy.detail.smartAlertOff} (${attr.name})`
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
                {copy.detail.requirements}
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
              {attr.safetyBullets.length > 0 && (
                <div>
                  {attr.showSafetyHeading && (
                    <h2 className="font-bold text-[16px] text-[#263B29] mb-2">
                      {copy.detail.safetyInfo}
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

              <div className="bg-[#E8EFD9] rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 shrink-0">
                  <img
                    src="/assets/visitor/icon-calendar.svg"
                    alt=""
                    className="w-[24px] h-[24px]"
                  />
                  <span className="font-bold text-[14px] text-[#263B29]">
                    {copy.detail.operatingHours}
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

              <div className="bg-[#E8EFD9] rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 shrink-0">
                  <img
                    src="/assets/visitor/icon-price-tag.svg"
                    alt=""
                    className="w-[25px] h-[25px]"
                  />
                  <span className="font-bold text-[14px] text-[#263B29]">
                    {copy.detail.price}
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
              {ctaText}
            </button>
          </div>
        </div>
      </div>
    );
  };

  // ============================================================================
  // 3. TICKET & VIRTUAL QUEUE SCREEN (Figma 28:3585, 62:15900, 288:4254)
  // ============================================================================
  const renderTicketQueueScreen = () => {
    const tkt = currentTicket;
    if (!tkt) {
      return (
        <div className="w-full px-5 pt-10 pb-28 max-w-md mx-auto text-center space-y-4">
          <div className="bg-[#F6F9F2] border border-[#E2EAD9] rounded-[28px] p-8 space-y-3">
            <h2 className="font-extrabold text-[22px] text-[#263B29]">
              {copy.queue.emptyTitle}
            </h2>
            <p className="text-[13.5px] text-[#6B665C]">
              {copy.queue.emptyDesc}
            </p>
            <div className="pt-2 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => openScannerModal("qr-claim")}
                className="bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[14px] py-3 rounded-full cursor-pointer"
              >
                📷 {copy.queue.scanQrCta}
              </button>
              <button
                type="button"
                onClick={() => setActiveScreen("home")}
                className="bg-[#E8EFD9] text-[#263B29] font-bold text-[13.5px] py-2.5 rounded-full cursor-pointer"
              >
                ← {copy.queue.backHome}
              </button>
            </div>
          </div>
        </div>
      );
    }

    const attr = getLocalizedAttraction(tkt.attractionId, lang);
    const activeSubQueue =
      tkt.attractionId === "adventure-ropes" && selectedRopesSubActivity
        ? tkt.subQueues?.[selectedRopesSubActivity.id]
        : undefined;
    const isInQueue = activeSubQueue
      ? activeSubQueue.queueStatus === "in_queue"
      : tkt.queueStatus === "in_queue";
    const isUsed = activeSubQueue
      ? activeSubQueue.completed
      : tkt.queueStatus === "used";
    const activeCallStatus = activeSubQueue
      ? activeSubQueue.queueCallStatus
      : tkt.queueCallStatus;
    const isCalledNow = isInQueue && activeCallStatus === "CALLED";
    const opStatus = rideStatuses[tkt.attractionId];
    const isRainBlocked =
      tkt.attractionId === "adventure-ropes" && adventureRopesRainSuspended;
    const isSubIneligible = Boolean(
      activeSubQueue && !activeSubQueue.eligible && !activeSubQueue.completed
    );
    const isJoinBlocked =
      opStatus !== "BUKA" ||
      Boolean(tkt.isExpired) ||
      isRainBlocked ||
      isSubIneligible;
    const scopedTicketForNodes: VisitorTicket = activeSubQueue
      ? { ...tkt, queueNodes: activeSubQueue.queueNodes }
      : tkt;
    const threeNodes = buildCompactThreeQueueNodes(scopedTicketForNodes);

    const displayRideName =
      tkt.attractionId === "adventure-ropes" && selectedRopesSubActivity
        ? selectedRopesSubActivity.name
        : tkt.attractionName;

    const displayPosition = activeSubQueue
      ? activeSubQueue.queuePosition
      : tkt.queuePosition;
    const showYouQueueBadge =
      Boolean(displayPosition && displayPosition !== "-");

    const liveTicketWaitScoped = activeSubQueue
      ? activeSubQueue.estimatedWaitMinutes
      : tkt.estimatedWaitMinutes;

    const handleQueueBack = () => {
      if (isUsed) {
        setTicketsTab("my-history");
        setActiveScreen("tickets");
        return;
      }
      if (
        tkt.attractionId === "adventure-ropes" &&
        selectedRopesSubActivity
      ) {
        setSelectedRopesSubActivity(null);
        setActiveScreen("ropes-queues");
      } else {
        setActiveScreen("tickets");
      }
    };

    return (
      <div className="relative w-full min-h-dvh md:min-h-[calc(100dvh-4rem)] pb-32 md:pb-12 md:pt-4 overflow-hidden">
        {/* Full-bleed Blurred Park Backdrop (Figma 62:15900 / 288:4254) */}
        <img
          src="/assets/visitor/queue-backdrop.png"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover scale-105"
        />
        <div className="absolute inset-0 bg-[#1B331F]/65 backdrop-blur-md" />

        <div className="relative z-10 max-w-[440px] mx-auto px-5 pt-6">
          {/* Top Back Button */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={handleQueueBack}
              aria-label={copy.queue.backAria}
              className="relative shrink-0 w-[46px] h-[46px] flex items-center justify-center rounded-full shadow-md hover:scale-105 transition-transform cursor-pointer"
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

            {tkt.attractionId === "adventure-ropes" &&
              selectedRopesSubActivity && (
                <span className="bg-white/20 backdrop-blur-xs text-white text-[12px] font-bold px-3.5 py-1 rounded-full">
                  {selectedRopesSubActivity.name}
                </span>
              )}
          </div>

          {/* Operational / Expiry / Weather Warning */}
          {!isInQueue && !isUsed && isJoinBlocked && (
            <div
              role="alert"
              className={`mt-4 rounded-[18px] px-4 py-3 text-[12.5px] font-semibold shadow-sm ${
                tkt.isExpired || opStatus === "TUTUP" || isRainBlocked
                  ? "bg-[#FCE8E6] text-[#B42318]"
                  : "bg-[#FEF3C7] text-[#92400E]"
              }`}
            >
              {tkt.isExpired
                ? copy.queue.expiredWarning
                : isRainBlocked
                  ? copy.queue.rainWarning
                  : opStatus === "TUTUP"
                    ? copy.queue.closedWarning(attr.name)
                    : copy.queue.pausedWarning(attr.name)}
            </div>
          )}

          {/* Missed Turn Notice (ticket remains unused; visitor must Join Queue again) */}
          {!isInQueue && !isUsed && tkt.queueCallStatus === "MISSED" && (
            <div
              role="status"
              className="mt-4 rounded-[18px] bg-[#FEF3C7] text-[#92400E] px-4 py-3 text-[12.5px] font-semibold shadow-sm"
            >
              {lang === "id"
                ? "Giliran antrean Anda sebelumnya terlewat karena tidak hadir. Tiket Anda belum terpakai — silakan tekan Gabung Antrean lagi untuk masuk antrean baru."
                : "Your previous queue turn was missed. Your ticket is still unused — please tap Join Queue below to enter the queue again."}
            </div>
          )}

          {/* Compact 3-Node Queue Indicator (Left = Back/Newest -> Right = Front/Gate) */}
          {isInQueue && browserNotifPermission === "default" && (
            <div className="mt-3 mb-1 flex justify-center">
              <button
                type="button"
                onClick={async () => {
                  const plat = detectNotificationPlatform();
                  if (plat.needsIosHomeScreenInstall) {
                    setShowIosPushGuideModal(true);
                    return;
                  }
                  const perm = await requestBrowserNotificationPermission();
                  setBrowserNotifPermission(perm);
                  triggerToast(
                    perm === "granted"
                      ? lang === "id"
                        ? "Notifikasi giliran & push aktif!"
                        : "Turn alerts & push notifications enabled!"
                      : lang === "id"
                        ? "Izin notifikasi tidak diaktifkan — alert layar & suara tetap aktif selama tab ini terbuka."
                        : "Browser notifications declined — in-app screen & chime alerts stay active while this tab is open."
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-[11.5px] font-bold px-3.5 py-1.5 backdrop-blur-xs transition-colors cursor-pointer"
              >
                <span>🔔</span>
                <span>
                  {lang === "id"
                    ? "Aktifkan Notifikasi Giliran"
                    : "Enable Turn Alerts"}
                </span>
              </button>
            </div>
          )}

          {isInQueue && (
            <div className="mt-4 mb-5 px-2 max-w-[366px] mx-auto">
              <div
                className={`grid items-end gap-2 ${
                  threeNodes.length === 1
                    ? "grid-cols-1"
                    : threeNodes.length === 2
                      ? "grid-cols-2"
                      : "grid-cols-3"
                }`}
              >
                {threeNodes.map((node, index) => {
                  const isYou = node === "YOU";
                  return (
                    <div
                      key={`${node}-pill-${index}`}
                      className="justify-self-center"
                    >
                      <div
                        className={`rounded-2xl shadow-md font-extrabold whitespace-nowrap text-center ${
                          isYou
                            ? "bg-[#F2C94C] text-[#263B29] text-[12.5px] px-3.5 py-1.5 ring-4 ring-white/30"
                            : "bg-white/95 text-[#263B29] text-[11.5px] px-3 py-1.5"
                        }`}
                      >
                        {isYou ? (
                          <span className="flex flex-col items-center leading-tight">
                            <span>{copy.queue.youNode}</span>
                            {showYouQueueBadge && (
                              <span className="text-[10.5px] font-bold tracking-tight opacity-90">
                                {displayPosition}
                              </span>
                            )}
                          </span>
                        ) : (
                          node
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                className={`relative mt-2.5 grid items-center h-5 ${
                  threeNodes.length === 1
                    ? "grid-cols-1"
                    : threeNodes.length === 2
                      ? "grid-cols-2"
                      : "grid-cols-3"
                }`}
              >
                {threeNodes.length > 1 && (
                  <>
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-0 flex items-center ${
                        threeNodes.length === 2
                          ? "left-[25%] right-[25%]"
                          : "left-[16.6667%] right-[16.6667%]"
                      }`}
                    >
                      <svg className="w-full h-2" preserveAspectRatio="none">
                        <line
                          x1="0"
                          y1="4"
                          x2="100%"
                          y2="4"
                          stroke="rgba(255,255,255,0.82)"
                          strokeWidth="2.5"
                          strokeDasharray="5 5"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      fill="none"
                      className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/85"
                    >
                      <path
                        d="M3 8h10M9 4l4 4-4 4"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </>
                )}

                {threeNodes.map((node, index) => {
                  const isYou = node === "YOU";
                  return (
                    <span
                      key={`${node}-dot-${index}`}
                      className={`relative z-10 justify-self-center rounded-full shadow-xs ${
                        isYou
                          ? "w-3.5 h-3.5 bg-[#F2C94C] ring-4 ring-[#F2C94C]/35"
                          : "w-3 h-3 bg-white"
                      }`}
                    />
                  );
                })}
              </div>

              {threeNodes.length > 1 && (
                <div className="mt-1.5 flex items-center justify-between px-1 text-[10.5px] font-semibold tracking-wide text-white/80">
                  <span>{lang === "id" ? "Belakang" : "Back"}</span>
                  <span>
                    {lang === "id" ? "Depan / Masuk →" : "Front / Gate →"}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Perforated Green Ticket Card (Unified opaque silhouette — zero mobile hairline seams) */}
          <div className="w-full max-w-[366px] mx-auto mt-4 drop-shadow-[0_14px_26px_rgba(0,0,0,0.32)]">
            {isInQueue && (
              <>
                <div className="bg-[#A8C943] rounded-t-[28px] px-5 pt-4 pb-3.5 text-center text-[#1F3322] font-extrabold text-[15.5px] sm:text-[16.5px] flex items-center justify-center gap-3.5 tabular-nums tracking-tight">
                  {(() => {
                    const summary = rideStatusSummaries[tkt.attractionId];
                    const liveInQueue = summary?.waitingCount ?? 0;
                    const liveTicketWait = isCalledNow
                      ? 0
                      : liveTicketWaitScoped ??
                        summary?.estimatedWaitMinutes ??
                        0;
                    if (opStatus === "TUTUP") {
                      return (
                        <span>
                          {lang === "id"
                            ? "Wahana Ditutup Oleh Petugas"
                            : "Ride Closed by Operator"}
                        </span>
                      );
                    }
                    if (opStatus === "JEDA") {
                      return (
                        <span>
                          {lang === "id"
                            ? `Antrean Dijeda (${liveInQueue} menunggu)`
                            : `Queue Paused (${liveInQueue} waiting)`}
                        </span>
                      );
                    }
                    return (
                      <>
                        <span>
                          {isCalledNow
                            ? lang === "id"
                              ? "Giliran Dipanggil!"
                              : "Called Now!"
                            : `${liveTicketWait} ${copy.detail.minWait}`}
                        </span>
                        <span className="h-4.5 w-[2px] bg-[#1F3322]/40 rounded-full" />
                        <span>
                          {liveInQueue} {copy.detail.inQueue}
                        </span>
                      </>
                    );
                  })()}
                </div>

                {/* Seamless Ticket Stub Transition (matching two-tone green gradient & subtle side notches) */}
                <div
                  aria-hidden="true"
                  className="relative -my-[1px] h-4 flex items-center"
                  style={{
                    background:
                      "linear-gradient(to bottom, #A8C943 0%, #A8C943 49%, #3E7837 50%, #4D8B45 55%, #4D8B45 100%)",
                    WebkitMaskImage:
                      "radial-gradient(circle at 0 50%, transparent 7px, black 7.5px), radial-gradient(circle at 100% 50%, transparent 7px, black 7.5px)",
                    maskImage:
                      "radial-gradient(circle at 0 50%, transparent 7px, black 7.5px), radial-gradient(circle at 100% 50%, transparent 7px, black 7.5px)",
                    WebkitMaskComposite: "source-in",
                    maskComposite: "intersect",
                  }}
                />
              </>
            )}

            <div className="relative">
              <div
                className={`bg-[#4D8B45] text-white px-7 ${
                  isInQueue
                    ? "pt-4 pb-5"
                    : "rounded-t-[28px] pt-6 pb-4"
                }`}
              >
                {isUsed ? (
                  <div>
                    <div className="text-center pt-1">
                      <p className="font-semibold text-[18px] text-white/90">
                        {lang === "id" ? "Nomor Antrean" : "Queue Number"}
                      </p>
                      <p className="font-extrabold text-[42px] text-[#F2C94C] leading-tight mt-0.5">
                        {tkt.calledTicketNumber || displayPosition}
                      </p>
                      <p className="font-bold text-[16px] text-white mt-1">
                        {tkt.attractionName}
                      </p>
                    </div>

                    <div className="mt-4 rounded-2xl bg-black/15 px-4 py-3 text-[12.5px] space-y-1.5 text-white/95">
                      <div className="flex justify-between gap-2">
                        <span className="text-white/75">
                          {lang === "id" ? "Pemegang" : "Holder"}
                        </span>
                        <span className="font-bold">{tkt.holderName}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-white/75">
                          {lang === "id" ? "Peserta" : "Members"}
                        </span>
                        <span className="font-bold">{tkt.membersLabel}</span>
                      </div>
                      {tkt.bundlingName && (
                        <div className="flex justify-between gap-2">
                          <span className="text-white/75">Bundling</span>
                          <span className="font-bold text-[#F2C94C]">
                            {tkt.bundlingName}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <span className="text-white/75">
                          {lang === "id" ? "Masuk Antrean" : "Joined Queue"}
                        </span>
                        <span className="font-semibold">{tkt.joinedQueueAt}</span>
                      </div>
                      {tkt.calledAt && (
                        <div className="flex justify-between gap-2">
                          <span className="text-white/75">
                            {lang === "id" ? "Dipanggil" : "Called"}
                          </span>
                          <span className="font-semibold">
                            {new Date(tkt.calledAt).toLocaleTimeString(
                              "id-ID",
                              {
                                timeZone: "Asia/Jakarta",
                                hour: "2-digit",
                                minute: "2-digit",
                              }
                            )}{" "}
                            WIB
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <span className="text-white/75">Redeemed</span>
                        <span className="font-bold text-[#F2C94C]">
                          {tkt.usedAt
                            ? new Date(tkt.usedAt).toLocaleString("id-ID", {
                                timeZone: "Asia/Jakarta",
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              }) + " WIB"
                            : tkt.usedDateText || copy.tickets.todayLabel}
                        </span>
                      </div>
                      {tkt.completedSubActivities &&
                        tkt.completedSubActivities.length > 0 && (
                          <div className="pt-1 border-t border-white/15">
                            <p className="text-white/75 text-[11px] mb-1">
                              {lang === "id"
                                ? "Aktivitas Selesai:"
                                : "Completed Courses:"}
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {tkt.completedSubActivities.map((sub) => (
                                <span
                                  key={sub}
                                  className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold"
                                >
                                  ✓{" "}
                                  {copy.ropesHub.activities.find(
                                    (a) => a.id === sub
                                  )?.name ?? sub}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>
                  </div>
                ) : !isInQueue ? (
                  <div>
                    <div className="h-[46px] flex items-center justify-start mb-3">
                      <img
                        src={attr.ticketIllustration}
                        alt=""
                        className="h-full w-auto object-contain"
                      />
                    </div>

                    <h1 className="font-extrabold text-[26px] text-white uppercase tracking-wide leading-tight">
                      {displayRideName}
                    </h1>

                    <p className="font-medium text-[15px] text-white mt-3">
                      {copy.queue.includes}
                    </p>
                    <ul className="mt-1.5 list-disc list-inside text-[13.5px] text-white/90 space-y-1">
                      {tkt.includes.map((inc, i) => (
                        <li key={i}>{inc}</li>
                      ))}
                    </ul>

                    <div className="mt-5">
                      <p className="font-bold text-[20px] text-white leading-tight">
                        {authMode === "guest"
                          ? copy.profile.guestName
                          : tkt.holderName}
                      </p>
                      <div className="mt-1.5 grid grid-cols-2 gap-2 items-start italic text-[13.5px] text-white/95">
                        <span>{tkt.membersLabel}</span>
                        <div className="leading-snug">
                          <p>{tkt.validDateLine1}</p>
                          <p>{tkt.validDateLine2}</p>
                        </div>
                      </div>
                    </div>

                    <p className="mt-5 text-center text-[#F2C94C] text-[13px] font-medium">
                      {copy.queue.redeemBeforeBoarding}
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="text-center">
                      <p className="font-semibold text-[21px] text-white">
                        {copy.queue.yourPosition}
                      </p>
                      <p className="font-extrabold text-[48px] text-[#F2C94C] tracking-wide leading-tight mt-0.5">
                        {displayPosition}
                      </p>
                    </div>

                    <div className="mt-5 text-left">
                      <p className="font-semibold text-[15.5px] text-white">
                        {copy.queue.estimatedBoarding}
                      </p>
                      <p className="font-extrabold text-[28px] text-[#F2C94C] leading-tight mt-0.5">
                        {(() => {
                          if (opStatus === "JEDA") {
                            return lang === "id" ? "Dijeda" : "Paused";
                          }
                          if (opStatus === "TUTUP") {
                            return lang === "id" ? "Tutup" : "Closed";
                          }
                          if (isCalledNow) {
                            return lang === "id" ? "Sekarang!" : "Now!";
                          }
                          const clock =
                            activeSubQueue?.estimatedBoardingClock ??
                            tkt.estimatedBoardingClock;
                          if (clock) return clock;
                          const waitMin =
                            liveTicketWaitScoped ??
                            rideStatusSummaries[tkt.attractionId]
                              ?.estimatedWaitMinutes;
                          if (typeof waitMin === "number" && Number.isFinite(waitMin)) {
                            const eta = new Date(Date.now() + Math.max(0, waitMin) * 60_000);
                            return eta.toLocaleTimeString("en-GB", {
                              timeZone: "Asia/Jakarta",
                              hour: "2-digit",
                              minute: "2-digit",
                              hour12: false,
                            });
                          }
                          return tkt.estimatedBoardingTime || "—";
                        })()}
                      </p>
                      <p className="text-[13px] text-white/90 mt-1.5">
                        {copy.queue.arriveEarly}
                      </p>
                    </div>

                    <div className="mt-6 flex items-center justify-between gap-2 italic text-[14px] text-white/95">
                      <span>{tkt.membersLabel}</span>
                      <span>{copy.queue.joinedAt(tkt.joinedQueueAt)}</span>
                    </div>

                    <p className="mt-6 text-center text-[#F2C94C] text-[13.5px] font-medium">
                      {copy.queue.redeemBeforeBoarding}
                    </p>
                  </div>
                )}
              </div>

              {/* Perforation Row with True Transparent Semicircular Side Cutouts (adjacent-element mask, opaque fill, -my-[1px] eliminates mobile hairline seams) */}
              <div
                aria-hidden="true"
                className="relative -my-[1px] h-7 bg-[#4D8B45] flex items-center px-6"
                style={{
                  WebkitMaskImage:
                    "radial-gradient(circle at 0 50%, transparent 12px, black 12.5px), radial-gradient(circle at 100% 50%, transparent 12px, black 12.5px)",
                  maskImage:
                    "radial-gradient(circle at 0 50%, transparent 12px, black 12.5px), radial-gradient(circle at 100% 50%, transparent 12px, black 12.5px)",
                  WebkitMaskComposite: "source-in",
                  maskComposite: "intersect",
                }}
              >
                <div className="w-full border-t-2 border-dashed border-white/75" />
              </div>

              {/* Lower Action Section */}
              <div className="bg-[#4D8B45] text-white rounded-b-[28px] px-7 pt-4 pb-7 flex flex-col items-center">
                {isUsed ? (
                  <div className="w-full max-w-[260px] h-[64px] bg-white text-[#4D8B45] font-extrabold text-[24px] rounded-[22px] shadow-sm flex items-center justify-center">
                    {copy.queue.confirmedBadge}
                  </div>
                ) : !isInQueue ? (
                  <button
                    type="button"
                    disabled={isJoinBlocked}
                    onClick={() => handleRequestJoinQueue(tkt.id)}
                    className={`w-full max-w-[260px] h-[66px] font-extrabold text-[22px] rounded-[22px] shadow-sm transition-all ${
                      isJoinBlocked
                        ? "bg-[#E4E7E2] text-[#6B665C] cursor-not-allowed opacity-85"
                        : "bg-[#F2C94C] hover:bg-[#e5ba38] active:scale-[0.98] text-[#263B29] cursor-pointer"
                    }`}
                  >
                    {tkt.isExpired
                      ? copy.queue.ticketExpired
                      : isRainBlocked
                        ? copy.queue.rideRaining
                        : opStatus === "TUTUP"
                          ? copy.queue.rideClosed
                          : opStatus === "JEDA"
                            ? copy.queue.ridePaused
                            : copy.queue.joinQueue}
                  </button>
                ) : (
                  <div className="w-full max-w-[260px] flex flex-col items-center gap-2">
                    <button
                      type="button"
                      disabled={!isCalledNow}
                      onClick={() => {
                        if (!isCalledNow) return;
                        setShowUseTicketModal(true);
                      }}
                      className={`w-full h-[64px] font-extrabold rounded-[22px] shadow-sm transition-all ${
                        isCalledNow
                          ? "bg-[#F2C94C] hover:bg-[#e5ba38] active:scale-[0.98] text-[#263B29] text-[24px] cursor-pointer"
                          : "bg-white/20 text-white/85 border border-white/35 text-[14.5px] px-3 cursor-not-allowed"
                      }`}
                    >
                      {isCalledNow
                        ? copy.queue.confirmTicket
                        : lang === "id"
                          ? "Menunggu Dipanggil Petugas"
                          : "Waiting for Staff Call"}
                    </button>
                    {!isCalledNow && (
                      <button
                        type="button"
                        disabled={isLeavingQueue}
                        onClick={() => void handleLeaveQueue(tkt.id)}
                        className="text-[11.5px] font-bold text-white/85 hover:text-white underline cursor-pointer disabled:opacity-50"
                      >
                        {isLeavingQueue
                          ? lang === "id"
                            ? "Keluar..."
                            : "Leaving..."
                          : lang === "id"
                            ? "Keluar Antrean"
                            : "Leave Queue"}
                      </button>
                    )}
                  </div>
                )}

                <span className="mt-2.5 text-[11px] text-[#E8EFD9]/85 font-medium">
                  {copy.queue.receiptId}: {tkt.receiptId}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ============================================================================
  // 4. MY TICKETS & MY HISTORY SCREEN (Figma 392:103086 & 424:528 — Stacked Cards)
  // ============================================================================
  const renderTicketsAndHistoryScreen = () => {
    const isMyTickets = ticketsTab === "my-tickets";

    return (
      <div className="w-full px-5 md:px-8 pt-6 pb-28 md:pb-10 max-w-xl md:max-w-3xl mx-auto bg-white md:my-7 md:rounded-[28px] md:shadow-sm md:border md:border-[#E5ECE1]">
        {/* Mobile back button when mobile bottom navbar is hidden */}
        {HIDE_MOBILE_NAVBAR && (
          <div className="md:hidden mb-4">
            <button
              type="button"
              onClick={() => setActiveScreen("home")}
              aria-label={copy.detail.backHomeAria}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#E8EFD9] hover:bg-[#dce6c5] text-[#263B29] text-[12.5px] font-bold px-3.5 py-1.5 cursor-pointer"
            >
              <span>←</span>
              <span>{copy.nav.home}</span>
            </button>
          </div>
        )}

        {/* Top Segmented Pill Toggle */}
        <div className="mx-auto w-full max-w-[270px] h-[48px] bg-[#E8EBE5] rounded-full p-1 flex items-center">
          <button
            type="button"
            onClick={() => setTicketsTab("my-tickets")}
            className={`flex-1 h-full rounded-full font-semibold text-[14.5px] transition-all cursor-pointer ${
              isMyTickets
                ? "bg-[#4D8B45] text-white shadow-xs"
                : "text-[#263B29]"
            }`}
          >
            {copy.tickets.myTicketsTab}
          </button>
          <button
            type="button"
            onClick={() => setTicketsTab("my-history")}
            className={`flex-1 h-full rounded-full font-semibold text-[14.5px] transition-all cursor-pointer ${
              !isMyTickets
                ? "bg-[#4D8B45] text-white shadow-xs"
                : "text-[#263B29]"
            }`}
          >
            {copy.tickets.myHistoryTab}
          </button>
        </div>

        {/* Stacked Uppercase Header + Scan CTA */}
        <div className="mt-6 flex items-end justify-between gap-3">
          <h1 className="font-extrabold text-[34px] leading-[1.06] text-[#111111] uppercase tracking-tight">
            {copy.tickets.headingLine1}
            <br />
            {isMyTickets
              ? copy.tickets.headingTickets
              : copy.tickets.headingHistory}
          </h1>

          <button
            type="button"
            onClick={() => openScannerModal("qr-claim")}
            className="bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[12px] px-4 py-2.5 rounded-full shadow-xs flex items-center gap-1.5 cursor-pointer"
          >
            <span>📷 {copy.tickets.scanQr}</span>
          </button>
        </div>

        {isMyTickets ? (
          <div className="mt-6 space-y-3.5">
            {tickets.length === 0 ? (
              <div className="bg-[#F6F9F2] border border-[#E2EAD9] rounded-[26px] p-8 text-center">
                <p className="font-bold text-[17px] text-[#263B29]">
                  {copy.tickets.emptyActiveTitle}
                </p>
                <p className="text-[13px] text-[#6B665C] mt-1">
                  {copy.tickets.emptyActiveDesc}
                </p>
              </div>
            ) : (
              tickets.map((tkt) => (
                <div
                  key={tkt.id}
                  style={{ backgroundColor: tkt.myTicketsBg }}
                  className="relative rounded-[28px] px-6 py-5 flex items-center justify-between gap-3 border border-white/80 shadow-[0_4px_14px_rgba(38,59,41,0.06)]"
                >
                  <div className="flex-1 min-w-0">
                    <h2 className="font-extrabold text-[21px] text-[#263B29] leading-tight truncate">
                      {tkt.attractionName}
                    </h2>

                    <div className="mt-2 flex items-center gap-1.5 text-[13.5px] text-[#5E635B] font-medium">
                      <img
                        src="/assets/visitor/icon-fa-ticket.svg"
                        alt=""
                        aria-hidden="true"
                        className="w-[18px] h-[18px] shrink-0"
                      />
                      <span className="truncate">
                        {tkt.guestSummaryMyTickets}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center gap-2 flex-wrap text-[11px] font-bold text-[#4D8B45]">
                      <span>#{tkt.receiptId}</span>
                      {tkt.queueStatus === "in_queue" && (
                        <span className="bg-[#F2C94C] text-[#263B29] px-2 py-0.5 rounded-full">
                          {tkt.queuePosition}
                        </span>
                      )}
                      {tkt.isExpired && (
                        <span className="bg-[#FCE8E6] text-[#B42318] px-2 py-0.5 rounded-full">
                          {copy.statuses.expired}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openTicketQueueView(tkt.id)}
                    className="bg-[#4D8B45] hover:bg-[#3d7236] text-white font-semibold text-[13.5px] px-5 py-2.5 rounded-full shadow-xs transition-colors cursor-pointer shrink-0"
                  >
                    {copy.tickets.viewTicket}
                  </button>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="mt-6 space-y-3.5">
            {historyTickets.length === 0 ? (
              <div className="bg-[#F6F9F2] border border-[#E2EAD9] rounded-[26px] p-8 text-center">
                <p className="font-bold text-[17px] text-[#263B29]">
                  {copy.tickets.emptyHistoryTitle}
                </p>
                <p className="text-[13px] text-[#6B665C] mt-1">
                  {copy.tickets.emptyHistoryDesc}
                </p>
              </div>
            ) : (
              historyTickets.map((hTkt) => (
                <button
                  key={hTkt.id}
                  type="button"
                  onClick={() => openTicketQueueView(hTkt.id)}
                  className="w-full text-left relative bg-white hover:bg-[#FAFDF7] border-2 border-[#E8EFD9] rounded-[28px] px-6 py-5 flex items-start justify-between gap-3 shadow-[0_4px_14px_rgba(38,59,41,0.05)] transition-colors cursor-pointer"
                >
                  <div className="flex-1 min-w-0">
                    <h2 className="font-extrabold text-[19px] text-[#263B29] leading-tight truncate">
                      {hTkt.attractionName}
                    </h2>

                    <div className="mt-2 flex items-center gap-1.5 text-[13px] text-[#6B665C]">
                      <img
                        src="/assets/visitor/icon-fa-ticket.svg"
                        alt=""
                        aria-hidden="true"
                        className="w-[18px] h-[18px] shrink-0"
                      />
                      <span className="truncate">
                        {hTkt.guestSummaryMyTickets}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center gap-2 flex-wrap text-[13px] text-[#6B665C]">
                      <span className="inline-flex items-center gap-1.5">
                        <img
                          src="/assets/visitor/icon-calendar-days.svg"
                          alt=""
                          className="w-[15px] h-[16px] shrink-0"
                        />
                        <span>{hTkt.usedDateText || copy.tickets.todayLabel}</span>
                      </span>
                      {hTkt.calledTicketNumber || hTkt.queuePosition ? (
                        <span className="rounded-full bg-[#F4F6F0] px-2.5 py-0.5 text-[11px] font-bold text-[#263B29]">
                          #{hTkt.calledTicketNumber || hTkt.queuePosition}
                        </span>
                      ) : null}
                      {hTkt.bundlingName && (
                        <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E]">
                          {hTkt.bundlingName}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span className="bg-[#E8EFD9] text-[#4D8B45] font-semibold text-[12.5px] px-3.5 py-1.5 rounded-full inline-flex items-center gap-1">
                      <img
                        src="/assets/visitor/icon-check.svg"
                        alt=""
                        className="w-3.5 h-3.5"
                      />
                      <span>{copy.tickets.usedBadge}</span>
                    </span>
                    <span className="text-[11px] font-bold text-[#4D8B45]">
                      {copy.tickets.viewTicket} →
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    );
  };

  // ============================================================================
  // 5. PROFILE, ACCOUNT DATA, & EDIT PROFILE SCREENS (Figma 398:1099, 420:569, 420:623)
  // ============================================================================
  const renderProfileScreen = () => {
    const isProfileMain = profileSubView === "main";

    return (
      <div className="w-full pb-28 md:pb-10 max-w-md md:max-w-lg mx-auto bg-[#FFF9EC] min-h-dvh md:min-h-0 md:my-7 md:rounded-[28px] md:shadow-sm md:border md:border-[#EADFCB] md:overflow-hidden">
        {/* Main Profile Hero & Curved Arch (#FFF9EC per Figma profile-curve.svg 398:1117) */}
        {isProfileMain && (
          <>
            <div className="relative w-full h-[230px] overflow-hidden">
              <img
                src="/assets/visitor/profile-hero.png"
                alt="Scientia Square Park Profile"
                width={450}
                height={230}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/10" />

              <button
                type="button"
                onClick={() => setActiveScreen("home")}
                aria-label={copy.profile.back}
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
                {copy.profile.title}
              </h1>

              <div className="absolute -bottom-9 left-[-15%] right-[-15%] h-20 bg-[#FFF9EC] rounded-t-[50%] z-10" />
            </div>

            {/* Avatar & Identity Header (Guest never shows Guest ID) */}
            <div className="relative z-20 -mt-20 px-5">
              <div className="w-[104px] h-[104px] rounded-full p-1.5 bg-white shadow-md mx-auto">
                <img
                  src="/assets/visitor/profile-avatar.png"
                  alt={
                    authMode === "guest"
                      ? copy.profile.guestName
                      : userProfile.username
                  }
                  width={104}
                  height={104}
                  className="w-full h-full rounded-full object-cover"
                />
              </div>

              <div className="text-center mt-2">
                <h2 className="font-extrabold text-[24px] text-[#111111]">
                  {holderDisplayName}
                </h2>
                <p className="text-[13px] text-[#6B665C] mt-0.5">
                  {copy.profile.guestSubtitle}
                </p>

                <div className="mt-3">
                  <span className="inline-block bg-[#EDF6E9] text-[#263B29] font-semibold text-[12px] px-8 py-1.5 rounded-full">
                    {copy.profile.guestPill}
                  </span>
                </div>
              </div>
            </div>
          </>
        )}

        <div className={isProfileMain ? "px-5 mt-6" : "px-5 pt-6"}>
          {isProfileMain && (
            <div className="space-y-3.5">
              {/* Menu 1: Temporary Guest Account Data */}
              {!HIDE_ACCOUNT_DATA && (
                <button
                  type="button"
                  onClick={() => {
                    setEditProfileDraft(userProfile);
                    setEditFieldErrors({});
                    setProfileSubView("account-data");
                  }}
                  className="w-full bg-white hover:bg-[#F5FAF2] border border-[#D8E7D2] rounded-[22px] p-4 flex items-center justify-between transition-colors cursor-pointer text-left shadow-2xs"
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
                        {copy.profile.accountDataTitle}
                      </p>
                      <p className="text-[12px] text-[#6B665C]">
                        {copy.profile.accountDataSub}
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

              {/* Menu 2: Ticket History (Figma 633:7703 akar-icons:history) */}
              <button
                type="button"
                onClick={() => {
                  setTicketsTab("my-history");
                  setActiveScreen("tickets");
                }}
                className="w-full bg-white hover:bg-[#F5FAF2] border border-[#D8E7D2] rounded-[22px] p-4 flex items-center justify-between transition-colors cursor-pointer text-left shadow-2xs"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-[44px] h-[44px] rounded-[14px] bg-[#EDF6E9] flex items-center justify-center shrink-0 text-[#4D8B45]">
                    <img
                      src="/assets/visitor/icon-history.svg"
                      alt=""
                      aria-hidden="true"
                      width={24}
                      height={24}
                      className="w-6 h-6"
                    />
                  </div>
                  <div>
                    <p className="font-bold text-[15px] text-[#263B29]">
                      {copy.profile.historyTitle}
                    </p>
                    <p className="text-[12px] text-[#6B665C]">
                      {copy.profile.historySub} ({historyTickets.length})
                    </p>
                  </div>
                </div>
                <img
                  src="/assets/visitor/icon-chevron-green.svg"
                  alt=""
                  className="w-[18px] h-[18px]"
                />
              </button>

              {/* Language Switcher Row */}
              <div className="bg-[#F7FAF4] border border-[#E2EAD9] rounded-[22px] p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-[14px] text-[#263B29]">
                    {copy.profile.languageTitle}
                  </p>
                  <p className="text-[11.5px] text-[#6B665C]">
                    {copy.profile.languageSub}
                  </p>
                </div>
                <VisitorLangToggle
                  lang={lang}
                  onChange={handleLanguageChange}
                />
              </div>

              {/* Staff Portal Quick Link */}
              <Link
                href="/worker"
                className="w-full bg-[#EDF6E8]/70 hover:bg-[#EDF6E8] border border-[#A8C943]/60 rounded-[22px] p-4 flex items-center justify-between transition-colors text-left shadow-2xs"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-[44px] h-[44px] rounded-[14px] bg-[#4D8B45] text-white flex items-center justify-center shrink-0 text-[18px]">
                    🎟️
                  </div>
                  <div>
                    <p className="font-bold text-[15px] text-[#263B29]">
                      {copy.profile.workerPortalTitle}
                    </p>
                    <p className="text-[12px] text-[#6B665C]">
                      {copy.profile.workerPortalSub}
                    </p>
                  </div>
                </div>
                <img
                  src="/assets/visitor/icon-chevron-green.svg"
                  alt=""
                  className="w-[18px] h-[18px]"
                />
              </Link>
            </div>
          )}

          {/* Account Data Standalone Screen (Figma 420:569) */}
          {!HIDE_ACCOUNT_DATA && profileSubView === "account-data" && (
            <div className="space-y-4">
              {/* Standalone Header (420:570..420:575) */}
              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => setProfileSubView("main")}
                  aria-label={copy.profile.back}
                  className="relative w-[46px] h-[46px] flex items-center justify-center rounded-full shadow-md hover:scale-105 transition-transform cursor-pointer shrink-0"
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
                <div className="min-w-0">
                  <h1 className="font-extrabold text-[22px] text-[#263B29] leading-tight">
                    {copy.profile.accountDataTitle}
                  </h1>
                  <p className="text-[12.5px] text-[#6B665C] mt-0.5">
                    {copy.profile.accountDataSub}
                  </p>
                </div>
              </div>

              {/* Horizontal Identitas Pengunjung Card (Figma 420:576) */}
              <div className="bg-white rounded-[24px] p-4 border border-[#E8EFD9] shadow-2xs flex items-center gap-4">
                <img
                  src="/assets/visitor/profile-avatar.png"
                  alt={userProfile.username}
                  width={92}
                  height={92}
                  className="w-[84px] h-[84px] rounded-full object-cover border-2 border-[#EDF6E9] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <h2 className="font-extrabold text-[19px] text-[#263B29] truncate">
                    {userProfile.username}
                  </h2>
                  <p className="text-[12.5px] text-[#6B665C] truncate mt-0.5">
                    {userProfile.email}
                  </p>
                  <span className="inline-block mt-2 bg-[#EDF6E9] text-[#263B29] font-semibold text-[11.5px] px-4 py-1 rounded-full">
                    {copy.profile.accountPill}
                  </span>
                </div>
              </div>

              {/* Section Heading + Data Card (Figma 420:592 & 420:593) */}
              <div>
                <h2 className="font-bold text-[15px] text-[#263B29] mb-2 px-1">
                  {copy.profile.personalInfoHeading}
                </h2>
                <div className="bg-white rounded-[24px] px-5 py-2 border border-[#D8E7D2] shadow-2xs divide-y divide-[#E8EFD9] text-[14px]">
                  <div className="py-3">
                    <p className="text-[11px] font-bold uppercase text-[#6B665C]">
                      {copy.profile.usernameLabel}
                    </p>
                    <p className="font-bold text-[#263B29] mt-0.5">
                      {userProfile.username}
                    </p>
                  </div>
                  <div className="py-3">
                    <p className="text-[11px] font-bold uppercase text-[#6B665C]">
                      {copy.profile.emailLabel}
                    </p>
                    <p className="font-bold text-[#263B29] mt-0.5">
                      {userProfile.email}
                    </p>
                  </div>
                  <div className="py-3">
                    <p className="text-[11px] font-bold uppercase text-[#6B665C]">
                      {copy.profile.phoneLabel}
                    </p>
                    <p className="font-bold text-[#263B29] mt-0.5">
                      {userProfile.phone || "—"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Full-Width Edit Account Data Button with 22x22 SVG Edit Icon (Figma 420:602 & 420:603) */}
              <button
                type="button"
                onClick={() => {
                  setEditProfileDraft(userProfile);
                  setEditFieldErrors({});
                  setProfileSubView("edit-profile");
                }}
                className="w-full min-h-[51px] bg-[#4D8B45] hover:bg-[#3e7437] text-white font-bold text-[15px] rounded-full shadow-xs flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
              >
                <img
                  src="/assets/visitor/icon-edit.svg"
                  alt=""
                  aria-hidden="true"
                  width={22}
                  height={22}
                  className="w-[22px] h-[22px] shrink-0"
                />
                <span>{copy.profile.editAccountData}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPasswordError(null);
                  setProfileSubView("change-password");
                }}
                className="w-full min-h-[48px] bg-[#E8EFD9] hover:bg-[#dae6c4] text-[#263B29] font-bold text-[14.5px] rounded-full transition-colors cursor-pointer"
              >
                {copy.profile.changePassword}
              </button>

              <p className="text-center text-[11.5px] text-[#6B665C] pt-1">
                {copy.profile.securityNote}
              </p>
            </div>
          )}

          {/* Edit Account Data Standalone Screen (Figma 420:623) */}
          {!HIDE_ACCOUNT_DATA && profileSubView === "edit-profile" && (
            <form
              noValidate
              aria-labelledby="edit-profile-heading"
              onSubmit={async (e) => {
                e.preventDefault();
                const usernameErr = validateUsername(editProfileDraft.username);
                const emailErr = validateEmail(editProfileDraft.email);
                if (usernameErr || emailErr) {
                  setEditFieldErrors({
                    username: usernameErr,
                    email: emailErr,
                  });
                  if (usernameErr) {
                    editUsernameRef.current?.focus();
                  } else if (emailErr) {
                    editEmailRef.current?.focus();
                  }
                  return;
                }
                try {
                  const res = await fetch("/api/db/accounts", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      accountId: currentAccountId,
                      username: editProfileDraft.username,
                      fullName: editProfileDraft.fullName,
                      email: editProfileDraft.email,
                      phone: editProfileDraft.phone,
                    }),
                  });
                  const data = await res.json();
                  if (!res.ok) {
                    triggerToast(data.error || copy.errors.profileUpdateFailed);
                    return;
                  }
                  applyAccountPayload(data);
                  setShowProfileSavedModal(true);
                } catch {
                  setUserProfile(editProfileDraft);
                  setShowProfileSavedModal(true);
                }
              }}
              className="space-y-4"
            >
              {/* Standalone Header (Figma 420:624..420:631) */}
              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => setProfileSubView("account-data")}
                  aria-label={copy.profile.back}
                  className="relative w-[46px] h-[46px] flex items-center justify-center rounded-full shadow-md hover:scale-105 transition-transform cursor-pointer shrink-0"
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
                <div className="min-w-0">
                  <h1
                    id="edit-profile-heading"
                    className="font-extrabold text-[22px] text-[#263B29] leading-tight"
                  >
                    {copy.profile.editAccountData}
                  </h1>
                  <p className="text-[12.5px] text-[#6B665C] mt-0.5">
                    {copy.profile.editAccountSub}
                  </p>
                </div>
              </div>

              {/* Form Card (Figma 420:632) */}
              <div className="bg-white rounded-[24px] p-5 border border-[#D8E7D2] space-y-4 shadow-2xs">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="profile-username"
                    className="text-[12.5px] font-bold text-[#263B29]"
                  >
                    {copy.profile.usernameLabel}{" "}
                    <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={editUsernameRef}
                    id="profile-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    required
                    aria-invalid={Boolean(editFieldErrors.username)}
                    aria-describedby={
                      editFieldErrors.username
                        ? "profile-username-err"
                        : undefined
                    }
                    value={editProfileDraft.username}
                    onChange={(e) => {
                      setEditProfileDraft({
                        ...editProfileDraft,
                        username: e.target.value,
                      });
                      if (editFieldErrors.username) {
                        setEditFieldErrors((prev) => ({
                          ...prev,
                          username: undefined,
                        }));
                      }
                    }}
                    onBlur={(e) => {
                      const err = validateUsername(e.target.value);
                      setEditFieldErrors((prev) => ({ ...prev, username: err }));
                    }}
                    className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-[14px] border text-[#263B29] font-semibold text-[16px] bg-[#F8FBF5] ${
                      editFieldErrors.username
                        ? "border-[#C94B3C]"
                        : "border-[#767676]/45"
                    }`}
                  />
                  {editFieldErrors.username && (
                    <p
                      id="profile-username-err"
                      role="alert"
                      className="text-[12px] font-semibold text-[#C94B3C]"
                    >
                      {editFieldErrors.username}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="profile-email"
                    className="text-[12.5px] font-bold text-[#263B29]"
                  >
                    {copy.profile.emailLabel}{" "}
                    <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={editEmailRef}
                    id="profile-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    required
                    aria-invalid={Boolean(editFieldErrors.email)}
                    aria-describedby={
                      editFieldErrors.email ? "profile-email-err" : undefined
                    }
                    value={editProfileDraft.email}
                    onChange={(e) => {
                      setEditProfileDraft({
                        ...editProfileDraft,
                        email: e.target.value,
                      });
                      if (editFieldErrors.email) {
                        setEditFieldErrors((prev) => ({
                          ...prev,
                          email: undefined,
                        }));
                      }
                    }}
                    onBlur={(e) => {
                      const err = validateEmail(e.target.value);
                      setEditFieldErrors((prev) => ({ ...prev, email: err }));
                    }}
                    className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-[14px] border text-[#263B29] font-semibold text-[16px] bg-[#F8FBF5] ${
                      editFieldErrors.email
                        ? "border-[#C94B3C]"
                        : "border-[#767676]/45"
                    }`}
                  />
                  {editFieldErrors.email && (
                    <p
                      id="profile-email-err"
                      role="alert"
                      className="text-[12px] font-semibold text-[#C94B3C]"
                    >
                      {editFieldErrors.email}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="profile-phone"
                    className="text-[12.5px] font-bold text-[#263B29]"
                  >
                    {copy.profile.phoneLabel}
                  </label>
                  <input
                    id="profile-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    enterKeyHint="done"
                    value={editProfileDraft.phone}
                    onChange={(e) =>
                      setEditProfileDraft({
                        ...editProfileDraft,
                        phone: e.target.value,
                      })
                    }
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-[14px] border border-[#767676]/45 bg-[#F8FBF5] text-[#263B29] font-semibold text-[16px]"
                  />
                </div>

                {/* Email Notice Box with 20x20 SVG Info Icon (Figma 420:642 & 420:643) */}
                <div className="rounded-[14px] bg-[#EDF6E9] px-3.5 py-3 flex items-start gap-2.5 text-[12px] text-[#263B29]">
                  <img
                    src="/assets/visitor/icon-info.svg"
                    alt=""
                    aria-hidden="true"
                    width={20}
                    height={20}
                    className="w-[20px] h-[20px] shrink-0 mt-0.5"
                  />
                  <p>{copy.profile.emailNotice}</p>
                </div>
              </div>

              {/* Save / Cancel Pill Buttons Below Form Card (Figma 420:647 & 420:651) */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="submit"
                  className="w-full min-h-[54px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[15.5px] rounded-full shadow-xs cursor-pointer transition-colors"
                >
                  {copy.profile.saveChanges}
                </button>
                <button
                  type="button"
                  onClick={() => setProfileSubView("account-data")}
                  className="w-full min-h-[50px] bg-[#E8EFD9] hover:bg-[#dce6c5] text-[#263B29] font-bold text-[15px] rounded-full cursor-pointer transition-colors"
                >
                  {copy.profile.cancel}
                </button>
              </div>
            </form>
          )}

          {/* Change Password Standalone Screen */}
          {!HIDE_ACCOUNT_DATA && profileSubView === "change-password" && (
            <form
              noValidate
              aria-labelledby="change-password-heading"
              onSubmit={async (e) => {
                e.preventDefault();
                if (passwordForm.newPassword.length < 8) {
                  setPasswordError(copy.profile.validationPassword);
                  newPasswordInputRef.current?.focus();
                  return;
                }
                try {
                  const res = await fetch("/api/db/accounts", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      accountId: currentAccountId,
                      currentPassword: passwordForm.currentPassword,
                      newPassword: passwordForm.newPassword,
                    }),
                  });
                  const data = await res.json();
                  if (!res.ok) {
                    setPasswordError(data.error || copy.errors.passwordUpdateFailed);
                    return;
                  }
                  setPasswordError(null);
                  setPasswordForm({
                    currentPassword: "",
                    newPassword: "",
                    confirmPassword: "",
                  });
                  setShowPasswordSuccessModal(true);
                } catch {
                  setPasswordError(copy.errors.passwordDbUpdateFailed);
                }
              }}
              className="space-y-4"
            >
              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => setProfileSubView("account-data")}
                  aria-label={copy.profile.back}
                  className="relative w-[46px] h-[46px] flex items-center justify-center rounded-full shadow-md hover:scale-105 transition-transform cursor-pointer shrink-0"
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
                <div className="min-w-0">
                  <h1
                    id="change-password-heading"
                    className="font-extrabold text-[22px] text-[#263B29] leading-tight"
                  >
                    {copy.profile.changePassword}
                  </h1>
                </div>
              </div>

              <div className="bg-white rounded-[24px] p-5 border border-[#D8E7D2] space-y-4 shadow-2xs">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="profile-current-password"
                    className="text-[12.5px] font-bold text-[#263B29]"
                  >
                    {copy.profile.currentPasswordLabel}
                  </label>
                  <div className="relative">
                    <input
                      id="profile-current-password"
                      name="current-password"
                      type={showCurrentPassword ? "text" : "password"}
                      autoComplete="current-password"
                      enterKeyHint="next"
                      placeholder="••••••••"
                      value={passwordForm.currentPassword}
                      onChange={(e) => {
                        setPasswordForm({
                          ...passwordForm,
                          currentPassword: e.target.value,
                        });
                        if (passwordError) setPasswordError(null);
                      }}
                      className="w-full min-h-[48px] pl-3.5 pr-16 py-2.5 rounded-[14px] border border-[#767676]/45 bg-[#F8FBF5] text-[#263B29] text-[16px]"
                      required
                    />
                    <button
                      type="button"
                      aria-pressed={showCurrentPassword}
                      aria-label={
                        showCurrentPassword
                          ? copy.profile.hidePassword
                          : copy.profile.showPassword
                      }
                      aria-describedby="profile-current-password-toggle-warning"
                      onClick={() => setShowCurrentPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 text-[12px] font-bold text-[#4D8B45] hover:underline cursor-pointer"
                    >
                      {showCurrentPassword
                        ? copy.profile.hidePassword
                        : copy.profile.showPassword}
                    </button>
                    <span
                      id="profile-current-password-toggle-warning"
                      className="visually-hidden"
                    >
                      {copy.profile.passwordToggleWarning}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="profile-new-password"
                    className="text-[12.5px] font-bold text-[#263B29]"
                  >
                    {copy.profile.newPasswordLabel}
                  </label>
                  <div className="relative">
                    <input
                      ref={newPasswordInputRef}
                      id="profile-new-password"
                      name="new-password"
                      type={showNewPassword ? "text" : "password"}
                      minLength={8}
                      autoComplete="new-password"
                      enterKeyHint="done"
                      placeholder="••••••••"
                      aria-invalid={Boolean(passwordError)}
                      aria-describedby={
                        passwordError ? "profile-password-err" : undefined
                      }
                      value={passwordForm.newPassword}
                      onChange={(e) => {
                        setPasswordForm({
                          ...passwordForm,
                          newPassword: e.target.value,
                        });
                        if (passwordError) setPasswordError(null);
                      }}
                      onBlur={(e) => {
                        if (e.target.value && e.target.value.length < 8) {
                          setPasswordError(copy.profile.validationPassword);
                        }
                      }}
                      className={`w-full min-h-[48px] pl-3.5 pr-16 py-2.5 rounded-[14px] border bg-[#F8FBF5] text-[#263B29] text-[16px] ${
                        passwordError ? "border-[#C94B3C]" : "border-[#767676]/45"
                      }`}
                      required
                    />
                    <button
                      type="button"
                      aria-pressed={showNewPassword}
                      aria-label={
                        showNewPassword
                          ? copy.profile.hidePassword
                          : copy.profile.showPassword
                      }
                      aria-describedby="profile-new-password-toggle-warning"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 text-[12px] font-bold text-[#4D8B45] hover:underline cursor-pointer"
                    >
                      {showNewPassword
                        ? copy.profile.hidePassword
                        : copy.profile.showPassword}
                    </button>
                    <span
                      id="profile-new-password-toggle-warning"
                      className="visually-hidden"
                    >
                      {copy.profile.passwordToggleWarning}
                    </span>
                  </div>
                  {passwordError && (
                    <p
                      id="profile-password-err"
                      role="alert"
                      className="text-[12px] font-semibold text-[#C94B3C]"
                    >
                      {passwordError}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="submit"
                  className="w-full min-h-[52px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[15px] rounded-full cursor-pointer"
                >
                  {copy.profile.updatePassword}
                </button>
                <button
                  type="button"
                  onClick={() => setProfileSubView("account-data")}
                  className="w-full min-h-[48px] bg-[#E8EFD9] hover:bg-[#dce6c5] text-[#263B29] font-bold text-[15px] rounded-full cursor-pointer"
                >
                  {copy.profile.cancel}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  };

  // Floating Bottom Navigation Pill (#4D8B45 — mobile only)
  const renderBottomNav = () => (
    <nav
      aria-label={copy.nav.primaryAria}
      className="md:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[335px] max-w-[92vw] h-[64px] bg-[#4D8B45] rounded-full shadow-[0px_6px_16px_rgba(0,0,0,0.25)] px-8 flex items-center justify-between"
    >
      <button
        type="button"
        onClick={() => setActiveScreen("home")}
        className={`flex flex-col items-center justify-center cursor-pointer transition-transform ${
          bottomNavTab === "home" ? "scale-105" : "opacity-85 hover:opacity-100"
        }`}
      >
        <img
          src="/assets/visitor/nav-home.svg"
          alt=""
          className="w-[30px] h-[30px]"
        />
        <span className="text-[11px] font-semibold text-white leading-none mt-0.5">
          {copy.nav.home}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setActiveScreen("tickets")}
        className={`flex flex-col items-center justify-center cursor-pointer transition-transform ${
          bottomNavTab === "tickets"
            ? "scale-105"
            : "opacity-85 hover:opacity-100"
        }`}
      >
        <img
          src="/assets/visitor/nav-tickets.svg"
          alt=""
          className="w-[30px] h-[30px]"
        />
        <span className="text-[11px] font-semibold text-white leading-none mt-0.5">
          {copy.nav.tickets}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          setProfileSubView("main");
          setActiveScreen("profile");
        }}
        className={`flex flex-col items-center justify-center cursor-pointer transition-transform ${
          bottomNavTab === "profile"
            ? "scale-105"
            : "opacity-85 hover:opacity-100"
        }`}
      >
        <img
          src="/assets/visitor/nav-profile.svg"
          alt=""
          className="w-[30px] h-[30px]"
        />
        <span className="text-[11px] font-semibold text-white leading-none mt-0.5">
          {copy.nav.profile}
        </span>
      </button>
    </nav>
  );

  const pendingJoinTicket = tickets.find(
    (t) => t.id === pendingJoinQueueTicketId
  );

  return (
    <div
      className={`min-h-screen flex flex-col text-[#263B29] ${
        activeScreen === "home"
          ? "bg-[#FFF4DC]"
          : "bg-white md:bg-[#F7F9F5]"
      }`}
    >
      {/* Desktop / Tablet Top Bar (shown when inside Visitor portal) */}
      {showFloatingNav && (
        <header className="hidden md:block sticky top-0 z-50 bg-[#263B29] text-white border-b border-white/10 shadow-sm">
          <div className="max-w-6xl mx-auto px-6 md:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setActiveScreen("home")}
                aria-label="SQP Park Home"
                className="flex items-center cursor-pointer shrink-0"
              >
                <img
                  src="/assets/worker/sqp-park-logo.png"
                  alt="SQP Park"
                  width={126}
                  height={42}
                  className="h-9 w-auto object-contain"
                />
              </button>

              <div className="flex items-center gap-1 bg-white/5 p-1 rounded-full">
                <button
                  type="button"
                  onClick={() => setActiveScreen("home")}
                  className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-bold transition-colors cursor-pointer ${
                    activeScreen === "home"
                      ? "bg-[#4D8B45] text-white"
                      : "text-[#E8EFD9] hover:bg-white/10"
                  }`}
                >
                  {copy.nav.home}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveScreen("tickets")}
                  className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-bold transition-colors cursor-pointer ${
                    activeScreen === "tickets"
                      ? "bg-[#4D8B45] text-white"
                      : "text-[#E8EFD9] hover:bg-white/10"
                  }`}
                >
                  {copy.tickets.myTicketsTab} ({tickets.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileSubView("main");
                    setActiveScreen("profile");
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-bold transition-colors cursor-pointer ${
                    activeScreen === "profile"
                      ? "bg-[#4D8B45] text-white"
                      : "text-[#E8EFD9] hover:bg-white/10"
                  }`}
                >
                  {copy.nav.profile}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <VisitorLangToggle
                lang={lang}
                onChange={handleLanguageChange}
              />
              {!HIDE_NAVBAR_SCAN_QR && (
                <button
                  type="button"
                  onClick={() => openScannerModal("qr-claim")}
                  className="bg-[#F2C94C] hover:bg-[#e5ba38] text-[#263B29] font-extrabold text-[12px] px-3.5 py-1.5 rounded-full shadow-xs cursor-pointer transition-colors flex items-center gap-1.5"
                >
                  <span>📷 {copy.home.scanQrButton}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setProfileSubView("main");
                  setActiveScreen("profile");
                }}
                className="bg-white/10 hover:bg-white/20 text-white font-bold text-[12px] px-3.5 py-1.5 rounded-full cursor-pointer transition-colors"
              >
                {isSyncingDb ? "..." : holderDisplayName}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Toast Notification */}
      <div
        role="region"
        aria-label={copy.notifications.regionAria}
        aria-live="polite"
        className="fixed bottom-24 left-1/2 -translate-x-1/2 md:bottom-auto md:left-auto md:translate-x-0 md:top-20 md:right-5 z-50 w-[calc(100vw-2rem)] md:w-auto max-w-sm pointer-events-none"
      >
        {toastMessage && (
          <div
            role="status"
            className="pointer-events-auto bg-[#263B29] text-white border-2 border-[#A8C943] px-4 py-3 rounded-2xl shadow-lg flex items-center gap-2.5"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#A8C943] shrink-0" />
            <p className="text-[13px] font-bold flex-1 min-w-0">
              {toastMessage}
            </p>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label={copy.notifications.dismissAria}
              className="shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer text-[13px] font-bold"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {/* Persistent Called Banner */}
      {(() => {
        const activeCalledTicket =
          activeScreen !== "login"
            ? tickets.find(
                (t) =>
                  t.queueStatus === "in_queue" &&
                  t.queueCallStatus === "CALLED"
              ) ?? null
            : null;
        if (!activeCalledTicket) return null;
        const ticketCode =
          activeCalledTicket.calledTicketNumber ||
          activeCalledTicket.queuePosition;
        return (
          <div
            role="alert"
            className="w-full bg-[#F2C94C] text-[#183F2A] border-b border-[#D9B13B] px-4 py-2.5 shadow-sm"
          >
            <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#183F2A] text-[#F2C94C] text-xs animate-pulse">
                  🔔
                </span>
                <p className="text-[12.5px] sm:text-[13px] font-extrabold truncate">
                  {lang === "id"
                    ? `Giliran Anda Dipanggil! ${activeCalledTicket.attractionName} (${ticketCode}) — silakan menuju pintu masuk.`
                    : `It's Your Turn! ${activeCalledTicket.attractionName} (${ticketCode}) — head to the entrance.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openTicketQueueView(activeCalledTicket.id)}
                className="shrink-0 rounded-full bg-[#183F2A] hover:bg-[#263B29] text-white text-[11.5px] font-extrabold px-3.5 py-1.5 cursor-pointer transition-colors"
              >
                {lang === "id" ? "Lihat Tiket" : "View Ticket"}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Main Content */}
      <main className="flex-1 w-full">
        {!sessionChecked ? (
          <div className="min-h-screen flex flex-col items-center justify-center bg-white gap-4 px-6">
            <img
              src="/assets/visitor/sqp-park-logo.png"
              alt="SQP Park"
              width={168}
              height={56}
              className="h-12 w-auto object-contain"
            />
            <div className="w-8 h-8 rounded-full border-3 border-[#E8EFD9] border-t-[#4D8B45] animate-spin" />
          </div>
        ) : activeScreen === "login" ? (
          <VisitorWelcomeScreen
            copy={copy}
            lang={lang}
            onLangChange={handleLanguageChange}
            isLoading={isAuthLoading}
            onContinueAsGuest={() => {
              void handleContinueAsGuest();
            }}
          />
        ) : activeScreen === "onboarding" ? (
          <VisitorHaveTicketScreen
            copy={copy}
            lang={lang}
            onLangChange={handleLanguageChange}
            onHasTicket={() => {
              setActiveScreen("home");
              openScannerModal("qr-claim");
            }}
            onExploreFirst={() => setActiveScreen("home")}
          />
        ) : activeScreen === "ticket-ready" ? (
          <VisitorTicketReadyScreen
            copy={copy}
            lang={lang}
            onLangChange={handleLanguageChange}
            ticket={readyTicket}
            onViewTicket={() => {
              if (readyTicket) {
                openTicketQueueView(readyTicket.id);
              } else {
                setActiveScreen("tickets");
              }
            }}
            onBack={() => setActiveScreen("home")}
          />
        ) : activeScreen === "ropes-queues" && currentTicket ? (
          <AdventureRopesQueuesHub
            copy={copy}
            lang={lang}
            completedSubActivities={currentTicket.completedSubActivities ?? []}
            subQueues={currentTicket.subQueues}
            adultCount={currentTicket.adultCount}
            childCount={currentTicket.childCount}
            isRaining={adventureRopesRainSuspended}
            isFinishingEarly={isFinishingRopesEarly}
            onFinishEarly={() => {
              void handleFinishRopesEarly();
            }}
            onBack={() => setActiveScreen("tickets")}
            onSelectSubActivity={(activity) => {
              setSelectedRopesSubActivity(activity);
              setActiveScreen("ticket-queue");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        ) : (
          <div className="w-full">
            {activeScreen === "home" && renderHomeScreen()}
            {activeScreen === "attraction-detail" &&
              renderAttractionDetailScreen()}
            {activeScreen === "ticket-queue" && renderTicketQueueScreen()}
            {activeScreen === "tickets" && renderTicketsAndHistoryScreen()}
            {activeScreen === "profile" && renderProfileScreen()}
          </div>
        )}
      </main>

      {/* Floating Bottom Nav Pill (hidden non-destructively via HIDE_MOBILE_NAVBAR) */}
      {showFloatingNav && !HIDE_MOBILE_NAVBAR && renderBottomNav()}

      {/* ====================================================================
          NATIVE <dialog> MODALS (All use <h1> headings & ModalDialog.tsx)
      ==================================================================== */}

      {/* 1. "Ready for Wall Climbing?" Claim Modal (Figma 492:6899) */}
      <ModalDialog
        open={showClaimWallModal}
        onClose={() => setShowClaimWallModal(false)}
        ariaLabelledBy="claim-wall-title"
        className="bg-white w-full max-w-[356px] rounded-[34px] px-6 py-8 text-center shadow-[0_14px_34px_rgba(0,0,0,0.28)]"
      >
        <h1
          id="claim-wall-title"
          className="font-extrabold text-[24px] leading-tight text-[#263B29]"
        >
          {copy.detail.claimModalTitle}
        </h1>

        <div className="my-5 mx-auto w-[108px] h-[108px] rounded-full overflow-hidden border-4 border-[#E8EFD9] shadow-sm">
          <img
            src="/assets/visitor/avatar-wall-climbing.png"
            alt="Wall Climbing"
            fetchPriority="low"
            width={108}
            height={108}
            className="w-full h-full object-cover"
          />
        </div>

        <p className="font-bold text-[15px] text-[#263B29] leading-snug">
          {copy.detail.claimModalQuestion}
        </p>
        <p className="text-[12.5px] text-[#6B665C] mt-1.5">
          {copy.detail.claimModalHint}
        </p>

        <div className="mt-6 space-y-2.5">
          <button
            type="button"
            autoFocus
            onClick={() => {
              void handleConfirmClaimWallClimbing();
            }}
            className="w-full min-h-[48px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[15.5px] rounded-full transition-colors cursor-pointer"
          >
            {copy.detail.claimModalConfirm}
          </button>
          <button
            type="button"
            onClick={() => setShowClaimWallModal(false)}
            className="w-full min-h-[44px] bg-transparent hover:bg-[#F3F6EF] text-[#6B665C] font-bold text-[14.5px] rounded-full transition-colors cursor-pointer"
          >
            {copy.detail.claimModalCancel}
          </button>
        </div>
      </ModalDialog>

      {/* 2. "Join the Queue?" Confirmation Modal (Figma 454:6681) */}
      <ModalDialog
        open={Boolean(pendingJoinQueueTicketId)}
        onClose={() => setPendingJoinQueueTicketId(null)}
        ariaLabelledBy="join-queue-title"
        className="bg-white w-full max-w-[356px] rounded-[34px] px-6 py-8 text-center shadow-[0_14px_34px_rgba(0,0,0,0.28)]"
      >
        <h1
          id="join-queue-title"
          className="font-extrabold text-[23px] text-[#263B29]"
        >
          {copy.queue.joinModalTitle}
        </h1>
        <p className="text-[14.5px] text-[#263B29] mt-3 leading-snug">
          {copy.queue.joinModalBody(
            pendingJoinTicket?.attractionId === "adventure-ropes" &&
              selectedRopesSubActivity
              ? selectedRopesSubActivity.name
              : pendingJoinTicket?.attractionName || currentAttraction.name
          )}
        </p>
        {pendingJoinTicket?.attractionId === "adventure-ropes" &&
          selectedRopesSubActivity &&
          (() => {
            const sq = pendingJoinTicket.subQueues?.[selectedRopesSubActivity.id];
            if (!sq || sq.maxPartySize <= 1) return null;
            return (
              <div className="mt-4 rounded-2xl bg-[#F4F8EF] border border-[#DCE6D5] px-4 py-3">
                <p className="text-[11.5px] font-bold text-[#38624B]">
                  {lang === "id"
                    ? `Jumlah peserta untuk ${selectedRopesSubActivity.name}`
                    : `Riders joining ${selectedRopesSubActivity.name}`}
                </p>
                <div className="mt-2 flex items-center justify-center gap-4">
                  <button
                    type="button"
                    aria-label={lang === "id" ? "Kurangi peserta" : "Decrease riders"}
                    onClick={() =>
                      setPendingJoinPartySize((prev) => Math.max(1, prev - 1))
                    }
                    className="w-9 h-9 rounded-full bg-white border border-[#C8D8BC] font-extrabold text-lg text-[#263B29] cursor-pointer"
                  >
                    −
                  </button>
                  <span className="min-w-[3rem] text-xl font-extrabold text-[#183F2A]">
                    {pendingJoinPartySize}
                  </span>
                  <button
                    type="button"
                    aria-label={lang === "id" ? "Tambah peserta" : "Increase riders"}
                    onClick={() =>
                      setPendingJoinPartySize((prev) =>
                        Math.min(sq.maxPartySize, prev + 1)
                      )
                    }
                    className="w-9 h-9 rounded-full bg-white border border-[#C8D8BC] font-extrabold text-lg text-[#263B29] cursor-pointer"
                  >
                    +
                  </button>
                </div>
                <p className="mt-1 text-[10.5px] text-[#6B665C]">
                  {lang === "id"
                    ? `Maks ${sq.maxPartySize} peserta sesuai tiket Anda`
                    : `Up to ${sq.maxPartySize} riders on your ticket`}
                </p>
              </div>
            );
          })()}
        <p className="text-[12px] text-[#6B665C] mt-2">
          {copy.queue.joinModalNote}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => {
              void handleConfirmJoinQueue();
            }}
            className="min-h-[50px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[14.5px] px-3 rounded-full transition-colors cursor-pointer"
          >
            {copy.queue.joinModalConfirm}
          </button>
          <button
            type="button"
            onClick={() => setPendingJoinQueueTicketId(null)}
            className="min-h-[50px] bg-[#E8EFD9] hover:bg-[#d8e4c2] text-[#263B29] font-bold text-[14.5px] px-3 rounded-full transition-colors cursor-pointer"
          >
            {copy.queue.cancel}
          </button>
        </div>
      </ModalDialog>

      {/* 3. "Confirm This Ticket?" Irreversible Use Modal (Figma 288:7137) */}
      <ModalDialog
        open={showUseTicketModal}
        onClose={() => setShowUseTicketModal(false)}
        ariaLabelledBy="use-ticket-title"
        className="bg-white w-full max-w-[360px] rounded-[34px] px-6 py-8 text-center shadow-[0_14px_34px_rgba(0,0,0,0.28)]"
      >
        <h1
          id="use-ticket-title"
          className="font-extrabold text-[23px] text-[#263B29]"
        >
          {copy.queue.confirmModalTitle}
        </h1>
        <p className="text-[14px] text-[#6B665C] mt-3 leading-snug px-2">
          {copy.queue.confirmModalBody}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => {
              void handleConfirmUseTicket();
            }}
            className="min-h-[50px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[15px] rounded-full transition-colors cursor-pointer"
          >
            {copy.queue.confirmModalYes}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => setShowUseTicketModal(false)}
            className="min-h-[50px] bg-[#E8EFD9] hover:bg-[#d8e4c2] text-[#263B29] font-bold text-[15px] rounded-full transition-colors cursor-pointer"
          >
            {copy.queue.cancel}
          </button>
        </div>
      </ModalDialog>

      {/* 4. Turn Alerts Opt-In Modal (Notifications only — camera requested only when scanning QR) */}
      <ModalDialog
        open={showPermissionsModal}
        onClose={() => setShowPermissionsModal(false)}
        ariaLabelledBy="visitor-permissions-title"
        className="bg-white w-full max-w-[360px] rounded-[34px] p-7 text-center shadow-2xl border-2 border-[#E8EFD9]"
      >
        <div className="mx-auto w-[56px] h-[56px] rounded-full bg-[#EDF6E9] flex items-center justify-center mb-3 text-[26px]">
          🔔
        </div>
        <h1
          id="visitor-permissions-title"
          className="font-extrabold text-[21px] leading-tight text-[#183F2A]"
        >
          {lang === "id"
            ? "Aktifkan Notifikasi Giliran"
            : "Enable Turn Alerts"}
        </h1>
        <p className="mt-2.5 text-[13.5px] text-[#566B59] leading-relaxed">
          {lang === "id"
            ? "Izinkan notifikasi push agar Anda langsung diberi tahu saat giliran antrean dipanggil, bahkan saat layar terkunci. Kamera hanya diminta saat Anda memindai QR."
            : "Allow push notifications so you won't miss when your turn is called, even with your screen locked. Camera access is only requested when scanning a QR code."}
        </p>
        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            autoFocus
            onClick={async () => {
              unlockCallChimeAudio();
              const plat = detectNotificationPlatform();
              if (plat.needsIosHomeScreenInstall) {
                setShowPermissionsModal(false);
                setShowIosPushGuideModal(true);
                return;
              }
              const notifPerm = await requestBrowserNotificationPermission();
              setBrowserNotifPermission(notifPerm);
              setShowPermissionsModal(false);
              triggerToast(
                notifPerm === "granted"
                  ? lang === "id"
                    ? "Notifikasi giliran & push aktif!"
                    : "Turn alerts & push notifications enabled!"
                  : lang === "id"
                    ? "Notifikasi browser belum diizinkan — alert layar & suara tetap aktif selama tab ini terbuka."
                    : "Browser notifications declined — screen & chime alerts stay active while this tab is open."
              );
            }}
            className="w-full min-h-[48px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-extrabold text-[15px] rounded-full cursor-pointer"
          >
            {lang === "id" ? "Aktifkan Sekarang" : "Enable Alerts"}
          </button>
          <button
            type="button"
            onClick={() => {
              unlockCallChimeAudio();
              setShowPermissionsModal(false);
            }}
            className="w-full min-h-[40px] bg-[#F4F6F0] hover:bg-[#E8EFD9] text-[#5E635B] font-bold text-[13px] rounded-full cursor-pointer"
          >
            {lang === "id" ? "Nanti Saja" : "Skip for Now"}
          </button>
        </div>
      </ModalDialog>

      {/* 4b. iOS 16.4+ Guided Home-Screen PWA Notification Modal */}
      <ModalDialog
        open={showIosPushGuideModal}
        onClose={() => setShowIosPushGuideModal(false)}
        ariaLabelledBy="ios-push-guide-title"
        className="bg-white w-full max-w-[368px] rounded-[34px] p-7 text-center shadow-2xl border-2 border-[#E8EFD9]"
      >
        <div className="mx-auto w-[56px] h-[56px] rounded-full bg-[#FEF6E0] flex items-center justify-center mb-3 text-[26px]">
          📱
        </div>
        <h1
          id="ios-push-guide-title"
          className="font-extrabold text-[20px] leading-tight text-[#183F2A]"
        >
          {lang === "id"
            ? "Notifikasi Layar Kunci di iPhone"
            : "iPhone Lock-Screen Alerts"}
        </h1>
        <p className="mt-2 text-[13px] text-[#566B59] leading-relaxed">
          {lang === "id"
            ? "Safari memblokir notifikasi dari tab biasa. Pada iOS 16.4 ke atas, tambahkan SQP Queue ke Layar Utama (tanpa App Store):"
            : "Safari blocks notifications from regular tabs. On iOS 16.4+, add SQP Queue to your Home Screen (no App Store needed):"}
        </p>
        <ol className="mt-3.5 text-left text-[12.5px] font-semibold text-[#263B29] bg-[#F6FAF3] border border-[#DCE6D5] rounded-2xl p-3.5 space-y-2">
          <li>
            1.{" "}
            {lang === "id"
              ? "Ketuk tombol Bagikan (Share) di bagian bawah Safari."
              : "Tap the Share icon at the bottom of Safari."}
          </li>
          <li>
            2.{" "}
            {lang === "id"
              ? "Pilih 'Tambahkan ke Layar Utama' (Add to Home Screen)."
              : "Tap 'Add to Home Screen'."}
          </li>
          <li>
            3.{" "}
            {lang === "id"
              ? "Buka SQP Queue dari Layar Utama lalu tekan Aktifkan Notifikasi."
              : "Open SQP Queue from your Home Screen and tap Enable Turn Alerts."}
          </li>
        </ol>
        <p className="mt-2.5 text-[11.5px] text-[#6B665C]">
          {lang === "id"
            ? "Jika tetap di tab Safari, biarkan tab ini terbuka — layar dijaga tetap menyala (Wake Lock) & chime suara akan berbunyi."
            : "Staying in Safari? Keep this tab open — Screen Wake Lock and sound chimes stay active."}
        </p>
        <button
          type="button"
          autoFocus
          onClick={() => {
            unlockCallChimeAudio();
            setShowIosPushGuideModal(false);
          }}
          className="mt-5 w-full min-h-[46px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-extrabold text-[14.5px] rounded-full cursor-pointer"
        >
          {lang === "id" ? "Mengerti" : "Got It"}
        </button>
      </ModalDialog>

      {/* 5. Claim Ticket via Worker QR OR POS Receipt Scanner Modal */}
      <ModalDialog
        open={showReceiptScannerModal}
        onClose={closeScannerModal}
        ariaLabelledBy="receipt-scanner-title"
        backdropVariant="dark"
        className="bg-white w-full max-w-xl rounded-[32px] p-6 shadow-2xl border-2 border-[#4D8B45]/20"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E8EFD9] pb-3.5">
          <div>
            <span className="inline-flex items-center gap-1.5 bg-[#4D8B45] text-white text-[10.5px] font-bold px-2.5 py-0.5 rounded-full">
              <span>{holderDisplayName}</span>
              <span>•</span>
              <span>{copy.scanner.databaseSynced}</span>
            </span>
            <h1
              id="receipt-scanner-title"
              className="font-extrabold text-[20px] text-[#263B29] mt-1"
            >
              {scannerMode === "qr-claim"
                ? copy.scanner.titleQrClaim
                : copy.scanner.titlePosOcr}
            </h1>
            <p className="text-[12px] text-[#6B665C]">
              {scannerMode === "qr-claim"
                ? copy.scanner.subtitleQrClaim
                : `${vlmCaps.recommendedModel} (${vlmCaps.deviceBackend.toUpperCase()})`}
            </p>
          </div>
          <button
            type="button"
            aria-label={copy.scanner.closeAria}
            onClick={closeScannerModal}
            className="w-8 h-8 rounded-full bg-[#E8EFD9] text-[#263B29] font-bold flex items-center justify-center cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 bg-[#E8EFD9] rounded-full p-1 flex items-center text-[12.5px] font-bold">
          <button
            type="button"
            onClick={() => {
              stopQrCamera();
              setScannerMode("qr-claim");
            }}
            className={`flex-1 py-2 rounded-full transition-all cursor-pointer ${
              scannerMode === "qr-claim"
                ? "bg-[#4D8B45] text-white shadow-xs"
                : "text-[#263B29]"
            }`}
          >
            {copy.scanner.tabQrClaim}
          </button>
          <button
            type="button"
            onClick={() => {
              stopQrCamera();
              setScannerMode("pos-ocr");
            }}
            className={`flex-1 py-2 rounded-full transition-all cursor-pointer ${
              scannerMode === "pos-ocr"
                ? "bg-[#4D8B45] text-white shadow-xs"
                : "text-[#263B29]"
            }`}
          >
            {copy.scanner.tabPosOcr}
          </button>
        </div>

        {scannerMode === "qr-claim" ? (
          <div className="mt-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  isCameraActive ? stopQrCamera() : handleStartLiveQrCamera()
                }
                className={`h-[44px] rounded-2xl font-bold text-[13px] px-3 flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  isCameraActive
                    ? "bg-[#C94B3C] text-white"
                    : "bg-[#4D8B45] hover:bg-[#3d7236] text-white"
                }`}
              >
                <span>
                  {isCameraActive
                    ? copy.scanner.stopCamera
                    : copy.scanner.startCamera}
                </span>
              </button>

              <label className="h-[44px] bg-[#F6F9F2] hover:bg-[#E8EFD9] border border-[#D8E7D2] text-[#263B29] font-bold text-[13px] rounded-2xl px-3 flex items-center justify-center gap-2 cursor-pointer">
                <span>{copy.scanner.uploadQrImage}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture={device.isTouch ? "environment" : undefined}
                  onChange={handleQrImageUpload}
                  className="hidden"
                />
              </label>
            </div>

            {isCameraActive && (
              <div className="relative bg-black rounded-2xl overflow-hidden border-2 border-[#4D8B45]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full max-h-56 object-cover"
                />
                <p className="text-center text-[11px] font-bold text-[#F2C94C] py-1.5 bg-[#263B29]">
                  {copy.scanner.cameraAimHint}
                </p>
              </div>
            )}

            {qrScanMethodNote && (
              <p className="text-[12px] font-bold text-[#4D8B45] bg-[#E8EFD9] px-3 py-2 rounded-xl">
                {qrScanMethodNote}
              </p>
            )}

            <div className="bg-[#F9FBF7] rounded-2xl p-3.5 border border-[#D8E7D2] space-y-2">
              <label
                htmlFor="visitor-qr-claim-input"
                className="block text-[12px] font-bold text-[#263B29]"
              >
                {copy.scanner.manualInputLabel}
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-2">
                <input
                  id="visitor-qr-claim-input"
                  name="claimCode"
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="done"
                  value={qrCodeInput}
                  onChange={(e) => setQrCodeInput(e.target.value)}
                  placeholder={copy.scanner.manualInputPlaceholder}
                  className="w-full min-w-0 sm:flex-1 h-[44px] px-3 rounded-xl border border-[#D8E7D2] bg-white font-mono text-[13px] font-bold text-[#263B29]"
                />
                <button
                  type="button"
                  disabled={isClaimingQr}
                  onClick={() => handleClaimWorkerQrCode()}
                  className="w-full sm:w-auto min-h-[44px] bg-[#F2C94C] hover:bg-[#e5ba38] disabled:opacity-50 text-[#263B29] font-extrabold text-[13px] px-4 rounded-xl cursor-pointer shrink-0"
                >
                  {isClaimingQr ? "..." : copy.scanner.claimButton}
                </button>
              </div>
            </div>

            {qrScanError && (
              <p
                role="alert"
                className="text-[12.5px] font-bold text-[#C94B3C] bg-[#FDECE9] px-3.5 py-2.5 rounded-2xl border border-[#C94B3C]/25"
              >
                {qrScanError}
              </p>
            )}

            <div className="bg-[#F9FBF7] rounded-2xl p-3.5 border border-[#D8E7D2] space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-[11.5px] font-extrabold uppercase tracking-wider text-[#6B665C]">
                  {copy.scanner.activeQrsHeading(
                    availableWorkerQrs.filter((q) => q.status === "AVAILABLE")
                      .length
                  )}
                </p>
                <Link
                  href="/worker"
                  className="text-[11.5px] font-bold text-[#4D8B45] hover:underline"
                >
                  {copy.scanner.createInWorker}
                </Link>
              </div>

              {availableWorkerQrs.filter((q) => q.status === "AVAILABLE")
                .length === 0 ? (
                <div className="text-center py-4 text-[12.5px] text-[#6B665C]">
                  {copy.scanner.allQrsClaimedPrefix}
                  <Link
                    href="/worker"
                    className="font-bold text-[#4D8B45] underline"
                  >
                    /worker
                  </Link>
                  {copy.scanner.allQrsClaimedSuffix}
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {availableWorkerQrs
                    .filter((q) => q.status === "AVAILABLE")
                    .map((qr) => (
                      <div
                        key={qr.id}
                        className="p-2.5 rounded-2xl border border-[#E8EFD9] bg-white flex items-center justify-between gap-3"
                      >
                        <div className="p-1 bg-white rounded-lg border border-[#E8EFD9] shrink-0">
                          <QrMatrixSvg value={qr.claimCode} size={52} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-extrabold text-[13px] text-[#263B29] truncate">
                            {qr.activityName} • {qr.totalParticipants}{" "}
                            {copy.scanner.participantsUnit}
                          </p>
                          <p className="font-mono text-[10.5px] font-bold text-[#4D8B45] truncate">
                            {qr.claimCode}
                          </p>
                          <p className="text-[11px] text-[#6B665C]">
                            {copy.scanner.posBreakdown(
                              qr.posReceiptNumber,
                              qr.adultCount,
                              qr.childCount
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isClaimingQr}
                          onClick={() => handleClaimWorkerQrCode(qr.claimCode)}
                          className="bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[12px] px-3.5 py-2 rounded-full shrink-0 cursor-pointer"
                        >
                          {copy.scanner.scanAndClaim}
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-bold text-[#263B29]">
                {copy.scanner.ocrStepHeading}
              </span>
              <label className="bg-[#E8EFD9] hover:bg-[#d8e5c3] text-[#4D8B45] font-bold text-[11.5px] px-3 py-1 rounded-full cursor-pointer">
                <span>
                  📷{" "}
                  {device.isTouch
                    ? copy.scanner.openCamera
                    : copy.scanner.uploadImage}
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
                const presetTitle =
                  lang === "id" && preset.titleId
                    ? preset.titleId
                    : preset.title;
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
                      {presetTitle}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="bg-[#F9FBF7] rounded-2xl p-4 border border-dashed border-[#6B665C]/40 font-mono text-[11.5px] text-[#263B29] shadow-inner">
              {uploadedReceiptPreview ? (
                <div className="flex items-start gap-4">
                  <img
                    src={uploadedReceiptPreview.dataUrl}
                    alt={copy.scanner.uploadedReceiptAlt}
                    className="w-24 h-32 object-cover rounded-xl border border-[#D8E7D2] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[12.5px] truncate">
                      {copy.scanner.uploadedPrefix}{" "}
                      {uploadedReceiptPreview.name}
                    </p>
                    <p className="text-[11px] text-[#6B665C] mt-0.5">
                      {copy.scanner.processedResolution(
                        uploadedReceiptPreview.width,
                        uploadedReceiptPreview.height
                      )}
                    </p>
                    {lastScanResult && (
                      <div className="mt-2 pt-2 border-t border-dashed border-gray-200 space-y-0.5 text-[11px]">
                        <p className="font-bold text-[#4D8B45]">
                          {lastScanResult.kiosk}
                        </p>
                        <p>
                          {copy.scanner.orderRefLabel} {lastScanResult.orderRef}
                        </p>
                        <p>
                          {copy.scanner.orderNumberLabel}{" "}
                          {lastScanResult.receiptId}
                        </p>
                        <p>
                          {copy.scanner.dateLabel} {lastScanResult.timestamp}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-start gap-4">
                  {selectedPresetReceipt.imageUrl && (
                    <img
                      src={selectedPresetReceipt.imageUrl}
                      alt={
                        lang === "id" && selectedPresetReceipt.titleId
                          ? selectedPresetReceipt.titleId
                          : selectedPresetReceipt.title
                      }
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
                        <span>
                          TOTAL ({selectedPresetReceipt.paymentMethod})
                        </span>
                        <span>{selectedPresetReceipt.totalAmount}</span>
                      </div>
                      <div className="flex justify-between text-gray-500">
                        <span>{copy.scanner.totalTaxLabel}</span>
                        <span>{selectedPresetReceipt.taxAmount}</span>
                      </div>
                      <div className="pt-1.5 mt-1 border-t border-dashed border-gray-200 text-center space-y-0.5">
                        <p className="font-bold text-[#4D8B45]">
                          {copy.scanner.orderRefLabel}{" "}
                          {selectedPresetReceipt.orderRef}
                        </p>
                        <p className="font-extrabold text-[#263B29]">
                          {copy.scanner.orderNumberLabel}{" "}
                          {selectedPresetReceipt.receiptId}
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
                ? vlmStepText || copy.scanner.scanningReceipt
                : copy.scanner.scanReceiptCta}
            </button>

            {lastScanResult && (
              <div className="bg-[#E8EFD9] rounded-2xl p-4 space-y-3 border border-[#4D8B45]/30">
                <div className="flex items-center justify-between flex-wrap gap-1">
                  <div>
                    <p className="font-extrabold text-[13px] text-[#263B29]">
                      ✓ {copy.scanner.orderNumberLabel}{" "}
                      {lastScanResult.receiptId}
                    </p>
                    <p className="text-[11px] font-semibold text-[#6B665C]">
                      {copy.scanner.orderRefLabel} {lastScanResult.orderRef} •{" "}
                      {lastScanResult.kiosk}
                    </p>
                  </div>
                  <span className="text-[11px] font-bold text-[#4D8B45]">
                    {lastScanResult.inferenceTimeMs} ms •{" "}
                    {(lastScanResult.confidence * 100).toFixed(1)}%{" "}
                    {copy.scanner.confidenceSuffix}
                  </span>
                </div>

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
                          {copy.scanner.orderNumberLabel}{" "}
                          <span className="font-bold">{t.receiptId}</span> •{" "}
                          {t.validDateLine1}
                        </p>
                      </div>
                      <span className="bg-[#E8EFD9] text-[#4D8B45] font-bold text-[11px] px-2.5 py-1 rounded-full">
                        {copy.scanner.readyBadge}
                      </span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleApplyScannedReceiptTickets}
                  className="w-full h-[46px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[14px] rounded-full shadow-sm cursor-pointer"
                >
                  {copy.scanner.loadTicketsCta(lastScanResult.tickets.length)}
                </button>
              </div>
            )}
          </div>
        )}
      </ModalDialog>

      {/* 7. Account Data Saved Confirmation Modal (Figma 420:763) */}
      <ModalDialog
        open={showProfileSavedModal}
        onClose={() => {
          setShowProfileSavedModal(false);
          setProfileSubView("account-data");
        }}
        ariaLabelledBy="profile-saved-title"
        className="bg-white w-full max-w-[344px] rounded-[34px] p-7 text-center shadow-2xl"
      >
        <div className="mx-auto w-[54px] h-[54px] rounded-full bg-[#E8EFD9] flex items-center justify-center mb-3">
          <img
            src="/assets/visitor/icon-check.svg"
            alt=""
            className="w-6 h-6"
          />
        </div>
        <h1
          id="profile-saved-title"
          className="font-extrabold text-[21px] text-[#263B29]"
        >
          {copy.profile.savedModalTitle}
        </h1>
        <p className="text-[14px] text-[#6B665C] mt-2">
          {copy.profile.savedModalBody}
        </p>
        <button
          type="button"
          autoFocus
          onClick={() => {
            setShowProfileSavedModal(false);
            setProfileSubView("account-data");
          }}
          className="mt-5 w-full min-h-[48px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[15px] rounded-full cursor-pointer"
        >
          {copy.profile.done}
        </button>
      </ModalDialog>

      {/* 8. Password Updated Confirmation Modal */}
      <ModalDialog
        open={showPasswordSuccessModal}
        onClose={() => {
          setShowPasswordSuccessModal(false);
          setProfileSubView("account-data");
        }}
        ariaLabelledBy="password-updated-title"
        className="bg-white w-full max-w-[344px] rounded-[34px] p-7 text-center shadow-2xl"
      >
        <div className="mx-auto w-[54px] h-[54px] rounded-full bg-[#E8EFD9] flex items-center justify-center mb-3">
          <img
            src="/assets/visitor/icon-check.svg"
            alt=""
            className="w-6 h-6"
          />
        </div>
        <h1
          id="password-updated-title"
          className="font-extrabold text-[21px] text-[#263B29]"
        >
          {copy.profile.passwordModalTitle}
        </h1>
        <p className="text-[14px] text-[#6B665C] mt-2">
          {copy.profile.passwordModalBody}
        </p>
        <button
          type="button"
          autoFocus
          onClick={() => {
            setShowPasswordSuccessModal(false);
            setProfileSubView("account-data");
          }}
          className="mt-5 w-full min-h-[48px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[15px] rounded-full cursor-pointer"
        >
          {copy.profile.done}
        </button>
      </ModalDialog>

      {/* 9. Visitor Called Alert Modal */}
      <ModalDialog
        open={Boolean(calledAlertTicket)}
        onClose={() => setCalledAlertTicket(null)}
        ariaLabelledBy="visitor-called-alert-title"
        className="bg-white w-full max-w-[356px] rounded-[34px] p-7 text-center shadow-2xl border-4 border-[#F2C94C]"
      >
        {calledAlertTicket && (
          <>
            <div className="mx-auto w-[60px] h-[60px] rounded-full bg-[#FFF3CD] flex items-center justify-center mb-3 text-[28px]">
              🔔
            </div>
            <h1
              id="visitor-called-alert-title"
              className="font-extrabold text-[22px] leading-tight text-[#183F2A]"
            >
              {lang === "id"
                ? "Giliran Anda Dipanggil!"
                : "It's Your Turn!"}
            </h1>
            <p className="mt-2 text-[13.5px] font-semibold text-[#566B59]">
              {calledAlertTicket.attractionName}
            </p>
            <div className="mt-3 inline-block rounded-2xl bg-[#E8EFD9] px-4 py-2 font-mono text-[15px] font-extrabold text-[#183F2A]">
              {calledAlertTicket.calledTicketNumber ||
                calledAlertTicket.queuePosition}
            </div>
            <p className="mt-3 text-[13.5px] text-[#4E5A4F] leading-relaxed">
              {lang === "id"
                ? "Petugas telah memanggil nomor antrean Anda. Silakan segera menuju pintu masuk wahana."
                : "Ride staff have called your queue number. Please head to the attraction entrance now."}
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  const id = calledAlertTicket.id;
                  setCalledAlertTicket(null);
                  openTicketQueueView(id);
                }}
                className="w-full min-h-[48px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-extrabold text-[15px] rounded-full cursor-pointer"
              >
                {lang === "id" ? "Lihat Tiket Saya" : "Show My Ticket"}
              </button>
              <button
                type="button"
                onClick={() => setCalledAlertTicket(null)}
                className="w-full min-h-[42px] bg-[#F4F6F0] hover:bg-[#E8EFD9] text-[#263B29] font-bold text-[13.5px] rounded-full cursor-pointer"
              >
                {lang === "id" ? "Tutup" : "Dismiss"}
              </button>
            </div>
          </>
        )}
      </ModalDialog>
    </div>
  );
}
