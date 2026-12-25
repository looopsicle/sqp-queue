"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AdventureRopesSubId,
  RideOperationalStatus,
  RopesTicketScope,
  WorkerConfigPayload,
  WorkerOcrResponse,
  WorkerQrAttractionId,
  WorkerQrTicketRecord,
  WorkerQueueSnapshotPayload,
  WorkerSimulationConcurrency,
  WorkerSimulationMode,
  WorkerSimulationReport,
  WorkerSimulationResponse,
} from "../../data/dbTypes";
import { AttractionId } from "../../data/visitorData";
import { isAttractionVisible } from "../../lib/featureFlags";
import {
  DEFAULT_LAN_HOST,
  renderQrTicketCardPngDataUrl,
} from "../../utils/qrTicketCodec";
import {
  WorkerBuatTiketSubView,
  WorkerNavTab,
  WorkerPemeriksaanSubView,
  WorkerReceiptMode,
  getWorkerAttractionMeta,
} from "../../components/worker/workerTypes";
import { ModalDialog } from "../../components/ModalDialog";
import { WorkerLoginScreen } from "../../components/worker/WorkerLoginScreen";
import { WorkerSidebar } from "../../components/worker/WorkerSidebar";
import { WorkerTopBar } from "../../components/worker/WorkerTopBar";
import { WorkerBerandaView } from "../../components/worker/WorkerBerandaView";
import { WorkerScanReceiptView } from "../../components/worker/WorkerScanReceiptView";
import { WorkerCreateQrForm } from "../../components/worker/WorkerCreateQrForm";
import { WorkerQrResultView } from "../../components/worker/WorkerQrResultView";
import { WorkerQrListView } from "../../components/worker/WorkerQrListView";
import { WorkerEditTicketView } from "../../components/worker/WorkerEditTicketView";
import { WorkerMonitoringView } from "../../components/worker/WorkerMonitoringView";
import { WorkerPemeriksaanView } from "../../components/worker/WorkerPemeriksaanView";
import { WorkerCatatKendalaView } from "../../components/worker/WorkerCatatKendalaView";
import { WorkerRiwayatView } from "../../components/worker/WorkerRiwayatView";
import { WorkerPrintQrModal } from "../../components/worker/WorkerPrintQrModal";

const EMPTY_QUEUE_SNAPSHOT: WorkerQueueSnapshotPayload = {
  operationalStatus: "BUKA",
  activeBatchCode: "-",
  nextBatchCode: "-",
  waitingBatchCount: 0,
  calledCount: 0,
  entries: [],
  issuedQrCount: 0,
  availableQrCount: 0,
  claimedQrCount: 0,
  expiredQrCount: 0,
  freePassCount: 0,
};

/**
 * Role-locked Staff Portal matching Figma 4:3 (Staff/Petugas),
 * connected to PostgreSQL + Prisma via /api/worker/*.
 */
export default function WorkerPortalPage() {
  const [authChecking, setAuthChecking] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [config, setConfig] = useState<WorkerConfigPayload | null>(null);

  // Navigation State (Figma 4:3)
  const [activeTab, setActiveTab] = useState<WorkerNavTab>("beranda");
  const [buatTiketSubView, setBuatTiketSubView] =
    useState<WorkerBuatTiketSubView>("scan");
  const [pemeriksaanSubView, setPemeriksaanSubView] =
    useState<WorkerPemeriksaanSubView>("checklist");
  const [kendalaPrefillRef, setKendalaPrefillRef] = useState<string>("");

  // Operational Queue & QR State
  const [queueSnapshot, setQueueSnapshot] =
    useState<WorkerQueueSnapshotPayload>(EMPTY_QUEUE_SNAPSHOT);
  const [issuedQrs, setIssuedQrs] = useState<WorkerQrTicketRecord[]>([]);
  const [isLoadingQrs, setIsLoadingQrs] = useState(false);
  const [activeQr, setActiveQr] = useState<WorkerQrTicketRecord | null>(null);

  // Create Ticket Form State
  const [receiptMode, setReceiptMode] = useState<WorkerReceiptMode>("pos");
  const [posReceiptNumber, setPosReceiptNumber] = useState("");
  const [ocrVerifiedReceiptNumber, setOcrVerifiedReceiptNumber] = useState<
    string | null
  >(null);
  const [selectedBundling, setSelectedBundling] = useState("");
  const [ropesActivityScope, setRopesActivityScope] =
    useState<RopesTicketScope>("all-three");
  const [activeRopesStation, setActiveRopesStation] =
    useState<AdventureRopesSubId>("roll-glider");
  const [autoClockOutNotice, setAutoClockOutNotice] = useState<string | null>(
    null
  );
  const [showSwitchRideModal, setShowSwitchRideModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [switchRideTarget, setSwitchRideTarget] =
    useState<AttractionId>("sqp-express");
  const [switchRideNote, setSwitchRideNote] = useState("");
  const [isSwitchingRide, setIsSwitchingRide] = useState(false);
  const lastHeartbeatSentAtRef = useRef<number>(0);
  const activeRopesStationRef = useRef<AdventureRopesSubId>("roll-glider");
  useEffect(() => {
    activeRopesStationRef.current = activeRopesStation;
  }, [activeRopesStation]);
  const [adultCount, setAdultCount] = useState(2);
  const [childCount, setChildCount] = useState(1);
  const [isSubmittingQr, setIsSubmittingQr] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Forced First-Login Password Change State
  const [currentPwdInput, setCurrentPwdInput] = useState("");
  const [newPwdInput, setNewPwdInput] = useState("");
  const [confirmPwdInput, setConfirmPwdInput] = useState("");
  const [pwdChangeError, setPwdChangeError] = useState<string | null>(null);
  const [isChangingPwd, setIsChangingPwd] = useState(false);

  // Modals & Sign-Out Reason State
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [claimedAlert, setClaimedAlert] = useState<{
    claimCode: string;
    claimedBy?: string;
  } | null>(null);
  const claimWatchRef = useRef<{ qrId: string | null; active: boolean }>({
    qrId: null,
    active: false,
  });
  const claimReturnTimerRef = useRef<number | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [logoutReason, setLogoutReason] = useState("Pergantian shift / Menggantikan karyawan");
  const [logoutNote, setLogoutNote] = useState("");
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Reachable Origin for Mobile Camera Scans
  const [targetLanOrigin, setTargetLanOrigin] = useState(
    `http://${DEFAULT_LAN_HOST}:3000`
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const { protocol, hostname, port, origin } = window.location;
        if (hostname === "localhost" || hostname === "127.0.0.1") {
          setTargetLanOrigin(
            `${protocol}//${DEFAULT_LAN_HOST}${port ? `:${port}` : ":3000"}`
          );
        } else if (origin) {
          setTargetLanOrigin(origin);
        }
      } catch {
        // Keep default LAN origin
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  const returnToCreateNewTicket = useCallback(() => {
    if (claimReturnTimerRef.current !== null) {
      window.clearTimeout(claimReturnTimerRef.current);
      claimReturnTimerRef.current = null;
    }
    claimWatchRef.current = { qrId: null, active: false };
    setClaimedAlert(null);
    setShowPrintModal(false);
    setActiveQr(null);
    setPosReceiptNumber("");
    setSelectedBundling("");
    setOcrVerifiedReceiptNumber(null);
    setFormError(null);
    setBuatTiketSubView("scan");
  }, []);

  const loadWorkerWorkspaceData = useCallback(
    async (stationOverride?: AdventureRopesSubId) => {
      const cfgRes = await fetch("/api/worker/config", { cache: "no-store" });
      if (cfgRes.status === 401) {
        const errBody = (await cfgRes.json().catch(() => ({}))) as {
          code?: string;
          error?: string;
        };
        if (errBody.code === "SHIFT_AUTO_CLOCKOUT") {
          setAutoClockOutNotice(
            errBody.error || "Sesi shift berakhir otomatis."
          );
        }
        setConfig(null);
        return;
      }
      if (!cfgRes.ok) return;
      const cfgData = (await cfgRes.json()) as WorkerConfigPayload;
      setConfig(cfgData);

      const stationParam =
        cfgData.staff.assignedAttractionId === "adventure-ropes"
          ? `?station=${encodeURIComponent(stationOverride ?? activeRopesStationRef.current)}`
          : "";

      const [queueRes, qrRes] = await Promise.all([
        fetch(`/api/worker/queue${stationParam}`, { cache: "no-store" }),
        cfgData.canIssueQr
          ? fetch("/api/worker/qr", { cache: "no-store" })
          : Promise.resolve(null),
      ]);

    if (queueRes.ok) {
      const qData = (await queueRes.json()) as WorkerQueueSnapshotPayload;
      setQueueSnapshot(qData);
    }

    if (qrRes && qrRes.ok) {
      const qrData = (await qrRes.json()) as { qrs?: WorkerQrTicketRecord[] };
      if (qrData.qrs) {
        const list = qrData.qrs;
        setIssuedQrs(list);
        setActiveQr((prev) =>
          prev ? list.find((q) => q.id === prev.id) || prev : null
        );

        const watch = claimWatchRef.current;
        if (watch.active && watch.qrId) {
          const watched = list.find((q) => q.id === watch.qrId);
          if (watched && watched.status === "CLAIMED") {
            claimWatchRef.current = { qrId: null, active: false };
            setClaimedAlert({
              claimCode: watched.claimCode,
              claimedBy: watched.claimedByUsername,
            });
            showToast(
              `✓ Tiket ${watched.claimCode} berhasil diklaim pengunjung!`
            );
            if (claimReturnTimerRef.current !== null) {
              window.clearTimeout(claimReturnTimerRef.current);
            }
            claimReturnTimerRef.current = window.setTimeout(() => {
              returnToCreateNewTicket();
            }, 1600);
          }
        }
      }
    } else if (!cfgData.canIssueQr) {
      setIssuedQrs([]);
      setActiveQr(null);
    }
  }, [returnToCreateNewTicket, showToast]);

  // Bootstrap authenticated staff session on load
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const meRes = await fetch("/api/worker/auth/me", { cache: "no-store" });
        const meData = (await meRes.json()) as {
          authenticated?: boolean;
          autoClockOutReason?: string;
        };
        if (active && meData.autoClockOutReason) {
          setAutoClockOutNotice(meData.autoClockOutReason);
        }
        if (active && meData.authenticated) {
          await loadWorkerWorkspaceData();
        }
      } catch {
        // Unauthenticated
      } finally {
        if (active) setAuthChecking(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadWorkerWorkspaceData]);

  // 4-second live polling while authenticated
  useEffect(() => {
    if (!config) return;
    const interval = setInterval(() => {
      void loadWorkerWorkspaceData();
    }, 4000);
    return () => clearInterval(interval);
  }, [config, loadWorkerWorkspaceData]);

  // Track active unclaimed QR shown on result screen & poll fast (1.5s) until visitor scans it
  const isWaitingForVisitorScan = Boolean(
    config &&
      activeTab === "buat-tiket" &&
      buatTiketSubView === "result" &&
      activeQr &&
      activeQr.status === "AVAILABLE"
  );

  useEffect(() => {
    claimWatchRef.current = {
      qrId: isWaitingForVisitorScan ? activeQr?.id ?? null : null,
      active: isWaitingForVisitorScan,
    };
  }, [isWaitingForVisitorScan, activeQr?.id]);

  useEffect(() => {
    if (!isWaitingForVisitorScan) return;
    const fastInterval = setInterval(() => {
      void loadWorkerWorkspaceData();
    }, 1500);
    return () => clearInterval(fastInterval);
  }, [isWaitingForVisitorScan, loadWorkerWorkspaceData]);

  useEffect(() => {
    return () => {
      if (claimReturnTimerRef.current !== null) {
        window.clearTimeout(claimReturnTimerRef.current);
      }
    };
  }, []);

  // Passive real-interaction heartbeat (throttled to 30s — never fired by background GET polling)
  const sendShiftHeartbeat = useCallback(async (force = false) => {
    const nowMs = Date.now();
    if (!force && nowMs - lastHeartbeatSentAtRef.current < 30_000) return;
    lastHeartbeatSentAtRef.current = nowMs;
    try {
      const res = await fetch("/api/worker/auth/heartbeat", { method: "POST" });
      if (res.status === 401) {
        const errBody = (await res.json().catch(() => ({}))) as {
          code?: string;
          error?: string;
        };
        if (errBody.code === "SHIFT_AUTO_CLOCKOUT") {
          setAutoClockOutNotice(errBody.error || "Sesi shift berakhir otomatis.");
        }
        setConfig(null);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          shiftWarning?: WorkerConfigPayload["shiftWarning"];
        };
        if (data.shiftWarning) {
          setConfig((prev) =>
            prev ? { ...prev, shiftWarning: data.shiftWarning } : prev
          );
        }
      }
    } catch {
      // Ignore transient network error
    }
  }, []);

  useEffect(() => {
    if (!config) return;
    const onInteract = () => {
      void sendShiftHeartbeat(false);
    };
    window.addEventListener("pointerdown", onInteract, { passive: true });
    window.addEventListener("keydown", onInteract, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onInteract);
      window.removeEventListener("keydown", onInteract);
    };
  }, [config, sendShiftHeartbeat]);

  const handleLogin = async (
    identifier: string,
    password: string,
    selectedAttractionId?: AttractionId
  ) => {
    setIsLoggingIn(true);
    setLoginError(null);
    setAutoClockOutNotice(null);
    try {
      const res = await fetch("/api/worker/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          password,
          ...(selectedAttractionId ? { selectedAttractionId } : {}),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setLoginError(data.error || "Login petugas gagal.");
        return;
      }

      lastHeartbeatSentAtRef.current = Date.now();
      setActiveTab("beranda");
      setBuatTiketSubView("scan");
      setPemeriksaanSubView("checklist");
      setActiveQr(null);
      setPosReceiptNumber("");
      await loadWorkerWorkspaceData();
    } catch {
      setLoginError("Tidak dapat terhubung ke server API.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleConfirmSwitchRide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setIsSwitchingRide(true);
    try {
      const res = await fetch("/api/worker/auth/switch-ride", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attractionId: switchRideTarget,
          note: switchRideNote.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Gagal pindah wahana.");
        return;
      }
      setShowSwitchRideModal(false);
      setSwitchRideNote("");
      setActiveQr(null);
      setPosReceiptNumber("");
      setSelectedBundling("");
      setOcrVerifiedReceiptNumber(null);
      setActiveTab("beranda");
      await loadWorkerWorkspaceData();
      showToast("Berhasil berpindah wahana shift & Super Admin telah diberi tahu.");
    } catch {
      showToast("Tidak dapat terhubung ke server API.");
    } finally {
      setIsSwitchingRide(false);
    }
  };

  const handleConfirmLogout = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!logoutReason.trim()) {
      setLogoutError("Pilih alasan sign out terlebih dahulu.");
      return;
    }
    if (logoutReason === "Lainnya" && !logoutNote.trim()) {
      setLogoutError("Tuliskan keterangan alasan sign out.");
      return;
    }
    setLogoutError(null);
    setIsLoggingOut(true);
    try {
      await fetch("/api/worker/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: logoutReason.trim(),
          note: logoutNote.trim(),
        }),
      });
    } finally {
      setIsLoggingOut(false);
      setShowLogoutConfirm(false);
      setLogoutNote("");
      setConfig(null);
      setIssuedQrs([]);
      setActiveQr(null);
      setQueueSnapshot(EMPTY_QUEUE_SNAPSHOT);
      setActiveTab("beranda");
    }
  };

  const handleForcedPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdChangeError(null);
    if (!currentPwdInput || !newPwdInput || !confirmPwdInput) {
      setPwdChangeError("Semua kolom password wajib diisi.");
      return;
    }
    if (newPwdInput.length < 8) {
      setPwdChangeError("Password baru minimal 8 karakter.");
      return;
    }
    if (newPwdInput !== confirmPwdInput) {
      setPwdChangeError("Konfirmasi password baru tidak cocok.");
      return;
    }
    setIsChangingPwd(true);
    try {
      const res = await fetch("/api/worker/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: currentPwdInput,
          newPassword: newPwdInput,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        staff?: WorkerConfigPayload["staff"];
      };
      if (!res.ok) {
        setPwdChangeError(data.error || "Gagal mengganti password.");
        return;
      }
      setCurrentPwdInput("");
      setNewPwdInput("");
      setConfirmPwdInput("");
      setConfig((prev) =>
        prev && data.staff ? { ...prev, staff: data.staff } : prev
      );
      showToast("Password berhasil diperbarui! Selamat bertugas.");
    } catch {
      setPwdChangeError("Tidak dapat terhubung ke server API.");
    } finally {
      setIsChangingPwd(false);
    }
  };

  const handleSelectTab = (tab: WorkerNavTab) => {
    if (!config) return;
    if (tab === "buat-tiket" && !config.canIssueQr) return;
    setActiveTab(tab);
    setFormError(null);
    if (tab === "buat-tiket") {
      setActiveQr(null);
      setBuatTiketSubView("scan");
    } else if (tab === "pemeriksaan") {
      setPemeriksaanSubView("checklist");
      setKendalaPrefillRef("");
    }
  };

  const handleGenerateSampleReceipt = () => {
    if (!config) return;
    const rand = Math.floor(1000 + Math.random() * 9000);
    setReceiptMode("pos");
    setOcrVerifiedReceiptNumber(null);
    setPosReceiptNumber(
      config.staff.assignedAttractionId === "sqp-express"
        ? `SQP-${rand}`
        : `${rand}`
    );
    setFormError(null);
  };

  const handleBundlingChange = (label: string) => {
    setSelectedBundling(label);
  };

  const handleUseOcrResult = (ocr: WorkerOcrResponse) => {
    if (!config) return;
    const normalizedOrder = (ocr.orderNumber || "").trim().toUpperCase();
    setReceiptMode("pos");
    setSelectedBundling("");
    setPosReceiptNumber(ocr.orderNumber || "");
    setOcrVerifiedReceiptNumber(normalizedOrder || null);
    const cap = config.maxParticipantsCap;
    const total = ocr.totalQuantity ?? 1;
    const boundedAdults = Math.min(ocr.adultCount ?? total, cap);
    const boundedChildren = Math.min(
      ocr.childCount ?? 0,
      Math.max(0, cap - boundedAdults)
    );
    setAdultCount(Math.max(1, boundedAdults));
    setChildCount(boundedChildren);
    if (
      config.staff.assignedAttractionId === "adventure-ropes" &&
      (ocr.rollGliderCount !== undefined || ocr.ropeCourseCount !== undefined)
    ) {
      setRopesActivityScope(
        (ocr.ropeCourseCount ?? 0) > 0 ? "all-three" : "roll-glider-only"
      );
    }
    setFormError(null);
    setBuatTiketSubView("manual");
    showToast(`Data struk #${ocr.orderNumber} berhasil dimuat ke formulir.`);
  };

  const handleCreateQrTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setFormError(null);
    setIsSubmittingQr(true);
    const resolvedCreationSource =
      receiptMode === "bundling"
        ? "BUNDLING_MANUAL"
        : ocrVerifiedReceiptNumber &&
            posReceiptNumber.trim().toUpperCase() === ocrVerifiedReceiptNumber
          ? "POS_OCR"
          : "POS_MANUAL";
    try {
      const res = await fetch("/api/worker/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          posReceiptNumber: receiptMode === "pos" ? posReceiptNumber : "",
          bundlingName:
            receiptMode === "bundling" ? selectedBundling : undefined,
          creationSource: resolvedCreationSource,
          ...(qrRideId === "adventure-ropes" ? { ropesActivityScope } : {}),
          adultCount,
          childCount,
          targetOrigin: targetLanOrigin,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        qr?: WorkerQrTicketRecord;
        qrs?: WorkerQrTicketRecord[];
      };

      if (!res.ok || !data.qr) {
        setFormError(data.error || "Gagal membuat QR tiket.");
        return;
      }

      setActiveQr(data.qr);
      if (data.qrs) setIssuedQrs(data.qrs);
      setOcrVerifiedReceiptNumber(null);
      setBuatTiketSubView("result");
      showToast(`QR Klaim ${data.qr.claimCode} berhasil diterbitkan!`);
      void loadWorkerWorkspaceData();
    } catch {
      setFormError("Terjadi kesalahan koneksi ke server PostgreSQL.");
    } finally {
      setIsSubmittingQr(false);
    }
  };

  const handleDownloadQrPng = async (qr: WorkerQrTicketRecord) => {
    const dataUrl = await renderQrTicketCardPngDataUrl(qr, targetLanOrigin);
    if (!dataUrl) return;
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `${qr.claimCode}.png`;
    link.click();
    showToast(`QR card ${qr.claimCode}.png downloaded!`);
  };

  const handleCopyText = (text: string, toastMessage: string) => {
    navigator.clipboard?.writeText(text);
    showToast(toastMessage);
  };

  const handleChangeQueueStatus = async (nextStatus: RideOperationalStatus) => {
    const res = await fetch("/api/worker/queue/status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      await loadWorkerWorkspaceData();
      showToast(`Status wahana diubah ke ${nextStatus} & tersinkron ke visitor.`);
    }
  };

  const handleQueueAction = async (
    action: "CALL" | "MISSED" | "COMPLETE",
    entryId?: string
  ) => {
    const isRopes = config?.staff.assignedAttractionId === "adventure-ropes";
    const res = await fetch("/api/worker/queue/advance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        ...(entryId ? { entryId } : {}),
        ...(isRopes ? { subActivityId: activeRopesStationRef.current } : {}),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        advanceResult?: { message?: string };
      };
      await loadWorkerWorkspaceData(
        isRopes ? activeRopesStationRef.current : undefined
      );
      if (data.advanceResult?.message) {
        showToast(data.advanceResult.message);
      }
    }
  };

  const handleSimulateGenerateTickets = async (opts: {
    count: number;
    mode: WorkerSimulationMode;
    concurrency: WorkerSimulationConcurrency;
  }): Promise<WorkerSimulationReport | null> => {
    const res = await fetch("/api/worker/simulate/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...opts,
        targetOrigin: targetLanOrigin,
      }),
    });
    if (!res.ok) {
      showToast("Simulasi gagal dijalankan.");
      return null;
    }
    const data = (await res.json()) as WorkerSimulationResponse;
    setQueueSnapshot(data);
    if (data.qrs) {
      setIssuedQrs(data.qrs);
    }
    showToast(
      `Simulasi selesai: ${data.report.succeededCount}/${data.report.requested} tiket berhasil (${data.report.totalDurationMs} ms).`
    );
    return data.report;
  };

  const handleClearSimulatedTickets = async () => {
    const res = await fetch("/api/worker/simulate/tickets", {
      method: "DELETE",
    });
    if (!res.ok) {
      showToast("Gagal membersihkan data simulasi.");
      return;
    }
    const data = (await res.json()) as WorkerQueueSnapshotPayload & {
      qrs?: WorkerQrTicketRecord[];
      cleared?: {
        deletedQueueEntries: number;
        deletedVisitorTickets: number;
        deletedQrTickets: number;
      };
    };
    setQueueSnapshot(data);
    if (data.qrs) {
      setIssuedQrs(data.qrs);
    }
    const c = data.cleared;
    showToast(
      c
        ? `Simulasi dibersihkan (${c.deletedQrTickets} QR, ${c.deletedQueueEntries} antrean).`
        : "Data simulasi dibersihkan."
    );
  };

  const handleToggleTimeBasedTicketing = async (enabled: boolean) => {
    const res = await fetch("/api/worker/settings/time-based-ticketing", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      showToast(
        errData.error || "Gagal mengubah mode jam penambahan tiket."
      );
      return;
    }
    const updated = (await res.json()) as {
      timeBasedTicketingEnabled: boolean;
      isPastParkClose: boolean;
      clockPastParkClose: boolean;
      parkCloseTimeWib: string;
    };
    setConfig((prev) =>
      prev
        ? {
            ...prev,
            timeBasedTicketingEnabled: updated.timeBasedTicketingEnabled,
            isPastParkClose: updated.isPastParkClose,
            clockPastParkClose: updated.clockPastParkClose,
            parkCloseTimeWib: updated.parkCloseTimeWib,
          }
        : prev
    );
    void loadWorkerWorkspaceData();
    showToast(
      updated.timeBasedTicketingEnabled
        ? "Mode Berbasis Jam Operasional aktif (tutup 17:00/18:00 WIB)."
        : "Mode Bebas Jam (24 Jam) aktif — tiket dapat ditambah kapan saja."
    );
  };

  const handleToggleAdventureRopesRain = async (isRaining: boolean) => {
    const res = await fetch("/api/worker/settings/weather-rain", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isRaining }),
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      showToast(errData.error || "Gagal memperbarui status cuaca hujan.");
      return;
    }
    const updated = (await res.json()) as {
      adventureRopesRainSuspended: boolean;
    };
    setConfig((prev) =>
      prev
        ? {
            ...prev,
            adventureRopesRainSuspended: updated.adventureRopesRainSuspended,
          }
        : prev
    );
    void loadWorkerWorkspaceData();
    showToast(
      updated.adventureRopesRainSuspended
        ? "Mode Hujan aktif: Wahana Adventure Ropes tidak beroperasi saat hujan demi keamanan saat bermain."
        : "Cuaca cerah: Adventure Ropes kembali beroperasi normal."
    );
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F7F9F6] flex items-center justify-center p-6 text-[#183F2A]">
        <div className="bg-white border border-[#DFE8DD] rounded-2xl px-6 py-5 shadow-xs font-bold text-[15px]">
          Memeriksa sesi Portal Petugas SQP...
        </div>
      </div>
    );
  }

  if (!config) {
    return (
      <WorkerLoginScreen
        isSubmitting={isLoggingIn}
        errorMessage={loginError}
        autoClockOutNotice={autoClockOutNotice}
        onLogin={handleLogin}
      />
    );
  }

  if (config.staff.mustChangePassword) {
    return (
      <div className="min-h-screen bg-[#F7F9F6] flex items-center justify-center p-5 text-[#183F2A]">
        <div className="w-full max-w-md rounded-3xl border border-[#DFE8DD] bg-white p-7 shadow-lg">
          <span className="inline-block rounded-full bg-[#FEF6E0] px-3 py-1 text-[11px] font-extrabold text-[#9C6500]">
            KEAMANAN LOGIN PERTAMA
          </span>
          <h1 className="mt-3 text-2xl font-extrabold text-[#183F2A]">
            Ganti Password Wajib
          </h1>
          <p className="mt-1.5 text-sm text-[#617368]">
            Halo <strong>{config.staff.fullName}</strong>, akun baru wajib mengganti password awal sebelum mengakses operasional wahana.
          </p>

          <form onSubmit={(e) => void handleForcedPasswordChange(e)} className="mt-5 space-y-3.5">
            <div>
              <label htmlFor="worker-pwd-current" className="block text-xs font-bold text-[#183F2A]">
                Password Awal / Saat Ini
              </label>
              <input
                id="worker-pwd-current"
                type="password"
                value={currentPwdInput}
                onChange={(e) => setCurrentPwdInput(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="worker-pwd-new" className="block text-xs font-bold text-[#183F2A]">
                Password Baru (minimal 8 karakter)
              </label>
              <input
                id="worker-pwd-new"
                type="password"
                minLength={8}
                value={newPwdInput}
                onChange={(e) => setNewPwdInput(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="worker-pwd-confirm" className="block text-xs font-bold text-[#183F2A]">
                Konfirmasi Password Baru
              </label>
              <input
                id="worker-pwd-confirm"
                type="password"
                minLength={8}
                value={confirmPwdInput}
                onChange={(e) => setConfirmPwdInput(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2.5 text-sm"
              />
            </div>
            {pwdChangeError && (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {pwdChangeError}
              </p>
            )}
            <button
              type="submit"
              disabled={isChangingPwd}
              className="w-full min-h-[48px] rounded-xl bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
            >
              {isChangingPwd ? "Menyimpan..." : "Simpan Password & Masuk Portal"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const attractionId = config.staff.assignedAttractionId;
  const meta = getWorkerAttractionMeta(attractionId);
  const qrRideId: WorkerQrAttractionId =
    attractionId === "adventure-ropes" ? "adventure-ropes" : "sqp-express";

  const handleTopBarBack = () => {
    if (activeTab === "buat-tiket") {
      setActiveQr(null);
      setBuatTiketSubView(
        buatTiketSubView === "result" ? "manual" : "scan"
      );
    } else if (activeTab === "pemeriksaan") {
      setPemeriksaanSubView("checklist");
    }
  };

  const shiftWarn = config.shiftWarning;
  const isShiftWarnUrgent = Boolean(
    shiftWarn?.autoClockOutEnabled &&
      shiftWarn.secondsRemaining !== null &&
      shiftWarn.secondsRemaining <= 300
  );
  const shiftWarnLabel =
    shiftWarn?.autoClockOutEnabled && shiftWarn.secondsRemaining !== null
      ? shiftWarn.secondsRemaining <= 60
        ? "Auto out < 1 mnt"
        : `Auto out ${Math.ceil(shiftWarn.secondsRemaining / 60)} mnt`
      : null;

  return (
    <div className="min-h-dvh flex flex-col md:flex-row bg-[#F7F9F6] text-[#183F2A]">
      <WorkerSidebar
        staff={config.staff}
        canIssueQr={config.canIssueQr}
        activeTab={activeTab}
        shiftWarningLabel={shiftWarnLabel}
        mobileDrawerOpen={mobileMenuOpen}
        onChangeMobileDrawerOpen={setMobileMenuOpen}
        onSelectTab={handleSelectTab}
        onRequestSwitchRide={() => {
          setSwitchRideTarget(
            config.staff.assignedAttractionId === "sqp-express"
              ? "adventure-ropes"
              : "sqp-express"
          );
          setShowSwitchRideModal(true);
        }}
        onRequestLogout={() => setShowLogoutConfirm(true)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <WorkerTopBar
          attractionId={attractionId}
          activeTab={activeTab}
          buatTiketSubView={buatTiketSubView}
          pemeriksaanSubView={pemeriksaanSubView}
          operationalStatus={queueSnapshot.operationalStatus}
          onNavigateBack={handleTopBarBack}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        {isShiftWarnUrgent && shiftWarn && (
          <div
            role="alert"
            className="mx-4 md:mx-7 mt-3 rounded-xl border border-[#F2C94C] bg-[#FEF6E0] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#7A5200]"
          >
            <span className="font-bold">
              ⏱ Sesi shift akan berakhir otomatis dalam{" "}
              {Math.max(1, Math.ceil((shiftWarn.secondsRemaining ?? 60) / 60))}{" "}
              menit (
              {shiftWarn.reason === "PARK_CLOSE"
                ? "jam tutup taman"
                : `batas shift ${shiftWarn.nextCutoffLabelWib ?? ""}`}
              ).
            </span>
            <button
              type="button"
              onClick={() => {
                void sendShiftHeartbeat(true);
                showToast("Aktivitas sesi diperbarui — Anda tetap bertugas.");
              }}
              className="rounded-lg bg-[#4D8B45] px-3 py-1 text-[11.5px] font-bold text-white cursor-pointer"
            >
              Masih Bertugas
            </button>
          </div>
        )}

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-24 md:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 px-4 py-3 rounded-2xl shadow-xl text-[13px] font-bold max-w-sm flex items-center gap-2.5 ${
              toast.startsWith("✓")
                ? "bg-[#166534] text-white border-2 border-[#A8C943]"
                : "bg-[#183F2A] text-white border-2 border-[#A8C943]"
            }`}
          >
            {toast.startsWith("✓") && (
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#4D8B45] text-white">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="h-4 w-4"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z"
                    clipRule="evenodd"
                  />
                </svg>
              </span>
            )}
            <span>{toast.startsWith("✓") ? toast.slice(1).trim() : toast}</span>
          </div>
        )}

        <main className="px-4 pt-4 pb-24 md:p-7 max-w-6xl w-full space-y-4 md:space-y-5 min-w-0">
          {activeTab === "beranda" && (
            <WorkerBerandaView
              config={config}
              queueSnapshot={queueSnapshot}
              onGoToBuatTiket={() => {
                if (!config.canIssueQr) return;
                setActiveTab("buat-tiket");
                setBuatTiketSubView("scan");
              }}
              onGoToMonitoring={() => setActiveTab("monitoring")}
              onGoToPemeriksaan={() => {
                setActiveTab("pemeriksaan");
                setPemeriksaanSubView("checklist");
              }}
            />
          )}

          {activeTab === "buat-tiket" && config.canIssueQr && (
            <>
              {buatTiketSubView === "scan" && (
                <WorkerScanReceiptView
                  config={config}
                  onUseOcrResult={handleUseOcrResult}
                  onSwitchToManual={() => setBuatTiketSubView("manual")}
                  onOpenCariEdit={() => setBuatTiketSubView("edit")}
                  onToggleTimeBasedTicketing={handleToggleTimeBasedTicketing}
                />
              )}

              {buatTiketSubView === "manual" && (
                <WorkerCreateQrForm
                  config={config}
                  selectedAttraction={qrRideId}
                  formAttractionTitle={meta.formAttractionTitle}
                  issuedQrCount={issuedQrs.length}
                  receiptMode={receiptMode}
                  posReceiptNumber={posReceiptNumber}
                  selectedBundling={selectedBundling}
                  ropesActivityScope={ropesActivityScope}
                  adultCount={adultCount}
                  childCount={childCount}
                  isSubmitting={isSubmittingQr}
                  formError={formError}
                  onChangeReceiptMode={(mode) => {
                    setReceiptMode(mode);
                    if (mode === "bundling") {
                      setOcrVerifiedReceiptNumber(null);
                    }
                  }}
                  onChangePosReceiptNumber={setPosReceiptNumber}
                  onGenerateSampleReceipt={handleGenerateSampleReceipt}
                  onChangeBundling={handleBundlingChange}
                  onChangeRopesActivityScope={setRopesActivityScope}
                  onChangeAdultCount={setAdultCount}
                  onChangeChildCount={setChildCount}
                  onOpenDaftarQr={() => {
                    setIsLoadingQrs(true);
                    void loadWorkerWorkspaceData().finally(() =>
                      setIsLoadingQrs(false)
                    );
                    setBuatTiketSubView("daftar");
                  }}
                  onOpenCariEdit={() => setBuatTiketSubView("edit")}
                  onBackToScan={() => setBuatTiketSubView("scan")}
                  onToggleTimeBasedTicketing={handleToggleTimeBasedTicketing}
                  onToggleAdventureRopesRain={handleToggleAdventureRopesRain}
                  onSubmit={handleCreateQrTicket}
                />
              )}

              {buatTiketSubView === "result" && activeQr && (
                <WorkerQrResultView
                  activeQr={activeQr}
                  parkCloseTimeWib={config.parkCloseTimeWib}
                  targetLanOrigin={targetLanOrigin}
                  onChangeTargetLanOrigin={setTargetLanOrigin}
                  onOpenPrintModal={() => setShowPrintModal(true)}
                  onDownloadPng={handleDownloadQrPng}
                  onCopyText={handleCopyText}
                  onResetAndStartNew={returnToCreateNewTicket}
                />
              )}

              {buatTiketSubView === "edit" && (
                <WorkerEditTicketView
                  config={config}
                  onQrUpdated={(updatedQr, allQrs) => {
                    setIssuedQrs(allQrs);
                    if (activeQr && activeQr.id === updatedQr.id) {
                      setActiveQr(updatedQr);
                    }
                    void loadWorkerWorkspaceData();
                  }}
                  onGoToCatatKendala={(prefillRef) => {
                    setKendalaPrefillRef(prefillRef || "");
                    setActiveTab("pemeriksaan");
                    setPemeriksaanSubView("kendala");
                  }}
                />
              )}

              {buatTiketSubView === "daftar" && (
                <WorkerQrListView
                  issuedQrs={issuedQrs}
                  isLoading={isLoadingQrs}
                  onRefresh={() => {
                    setIsLoadingQrs(true);
                    void loadWorkerWorkspaceData().finally(() =>
                      setIsLoadingQrs(false)
                    );
                  }}
                  onSelectQr={(qr) => {
                    setActiveQr(qr);
                    setBuatTiketSubView("result");
                  }}
                  onDownloadPng={handleDownloadQrPng}
                />
              )}
            </>
          )}

          {activeTab === "monitoring" && (
            <WorkerMonitoringView
              config={config}
              snapshot={queueSnapshot}
              activeRopesStation={activeRopesStation}
              onSelectRopesStation={(st) => {
                setActiveRopesStation(st);
                activeRopesStationRef.current = st;
                void loadWorkerWorkspaceData(st);
              }}
              onChangeStatus={handleChangeQueueStatus}
              onQueueAction={handleQueueAction}
              onSimulateGenerateTickets={handleSimulateGenerateTickets}
              onClearSimulatedTickets={handleClearSimulatedTickets}
              onToggleTimeBasedTicketing={handleToggleTimeBasedTicketing}
              onToggleAdventureRopesRain={handleToggleAdventureRopesRain}
            />
          )}

          {activeTab === "pemeriksaan" &&
            pemeriksaanSubView === "checklist" && (
              <WorkerPemeriksaanView
                attractionId={attractionId}
                onGoToCatatKendala={() => setPemeriksaanSubView("kendala")}
              />
            )}

          {activeTab === "pemeriksaan" && pemeriksaanSubView === "kendala" && (
            <WorkerCatatKendalaView
              config={config}
              initialReference={kendalaPrefillRef}
              onIncidentSaved={() => {
                void loadWorkerWorkspaceData();
              }}
            />
          )}

          {activeTab === "riwayat" && <WorkerRiwayatView config={config} />}
        </main>
      </div>

      {/* Print QR Modal (Figma 193:4931 / 193:5277) */}
      <WorkerPrintQrModal
        open={showPrintModal && Boolean(activeQr)}
        qr={activeQr}
        parkCloseTimeWib={config.parkCloseTimeWib}
        targetLanOrigin={targetLanOrigin}
        onDownloadPng={handleDownloadQrPng}
        onClose={() => setShowPrintModal(false)}
      />

      {/* Instant Checkmark Confirmation When Visitor Scans QR */}
      <ModalDialog
        open={Boolean(claimedAlert)}
        onClose={returnToCreateNewTicket}
        ariaLabelledBy="worker-qr-claimed-title"
        className="w-full max-w-[380px] rounded-3xl bg-white p-6 text-center shadow-2xl border-2 border-[#4D8B45]"
      >
        {claimedAlert && (
          <div className="space-y-4">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#4D8B45] text-white shadow-md">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={3}
                className="h-9 w-9"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="m4.5 12.75 6 6 9-13.5"
                />
              </svg>
            </div>
            <div>
              <span className="inline-block rounded-full bg-[#DCFCE7] px-3 py-0.5 text-[11px] font-extrabold text-[#166534]">
                SCAN BERHASIL
              </span>
              <h1
                id="worker-qr-claimed-title"
                className="mt-2 text-xl font-extrabold text-[#183F2A]"
              >
                Tiket Berhasil Diklaim!
              </h1>
              <p className="mt-1 text-xs font-mono font-bold text-[#4D8B45]">
                {claimedAlert.claimCode}
              </p>
              <p className="mt-1.5 text-sm text-[#617368]">
                {claimedAlert.claimedBy
                  ? `Sudah masuk ke akun ${claimedAlert.claimedBy}. `
                  : "Tiket sudah masuk ke akun pengunjung. "}
                Kembali ke pembuatan tiket baru...
              </p>
            </div>
            <button
              type="button"
              onClick={returnToCreateNewTicket}
              className="w-full min-h-[46px] rounded-xl bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-sm cursor-pointer"
            >
              Buat Tiket Baru Sekarang
            </button>
          </div>
        )}
      </ModalDialog>

      {/* Switch Ride Modal (Mid-Shift Ride Change) */}
      <ModalDialog
        open={showSwitchRideModal}
        onClose={() => setShowSwitchRideModal(false)}
        ariaLabelledBy="worker-switch-ride-title"
        className="w-full max-w-[400px] rounded-3xl bg-white p-6 shadow-2xl border border-[#DFE8DD]"
      >
        <form onSubmit={(e) => void handleConfirmSwitchRide(e)} className="space-y-4">
          <div>
            <span className="inline-block rounded-full bg-[#EDF6E8] px-3 py-0.5 text-[11px] font-extrabold text-[#4D8B45]">
              PERGANTIAN WAHANA SHIFT
            </span>
            <h1 id="worker-switch-ride-title" className="mt-2 text-xl font-extrabold text-[#183F2A]">
              Pindah Wahana Tugas
            </h1>
            <p className="mt-1 text-xs text-[#617368]">
              Super Admin akan menerima notifikasi otomatis saat Anda berpindah wahana.
            </p>
          </div>
          <div className="space-y-2">
            {(
              [
                { id: "sqp-express", label: "SQP Express (Mini Train)" },
                { id: "adventure-ropes", label: "Adventure Ropes (KR · RC · RG)" },
              ] as const
            )
              .filter((r) => isAttractionVisible(r.id))
              .map((ride) => (
                <label
                  key={ride.id}
                  className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold cursor-pointer ${
                    switchRideTarget === ride.id
                      ? "border-[#4D8B45] bg-[#EDF6E8] text-[#183F2A]"
                      : "border-[#DFE8DD] bg-[#F7F9F6] text-[#263A2F]"
                  }`}
                >
                  <input
                    type="radio"
                    name="switchRideTarget"
                    value={ride.id}
                    checked={switchRideTarget === ride.id}
                    onChange={() => setSwitchRideTarget(ride.id)}
                    className="accent-[#4D8B45]"
                  />
                  <span>{ride.label}</span>
                </label>
              ))}
          </div>
          <div>
            <label htmlFor="worker-switch-note" className="block text-xs font-bold text-[#183F2A]">
              Alasan / catatan (opsional)
            </label>
            <input
              id="worker-switch-note"
              type="text"
              value={switchRideNote}
              onChange={(e) => setSwitchRideNote(e.target.value)}
              placeholder="Contoh: Menggantikan shift siang"
              className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setShowSwitchRideModal(false)}
              className="min-h-[44px] rounded-xl border border-[#DCE4D8] bg-white text-sm font-bold text-[#617368] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSwitchingRide}
              className="min-h-[44px] rounded-xl bg-[#4D8B45] hover:bg-[#3d7236] text-sm font-bold text-white cursor-pointer disabled:opacity-50"
            >
              {isSwitchingRide ? "Memindahkan..." : "Pindah Wahana"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Keluar Akun Modal with Required Sign-Out Reason Alert to Super Admin */}
      <ModalDialog
        open={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        ariaLabelledBy="worker-logout-reason-title"
        className="w-full max-w-[420px] rounded-3xl bg-white p-6 shadow-2xl border border-[#DFE8DD]"
      >
        <form onSubmit={(e) => void handleConfirmLogout(e)} className="space-y-4">
          <div>
            <span className="inline-block rounded-full bg-[#FDECE9] px-3 py-0.5 text-[11px] font-extrabold text-[#9B2C20]">
              LAPORAN SIGN OUT KE SUPER ADMIN
            </span>
            <h1 id="worker-logout-reason-title" className="mt-2 text-xl font-extrabold text-[#183F2A]">
              Keluar dari Staff Portal?
            </h1>
            <p className="mt-1 text-xs text-[#617368]">
              Pilih alasan keluar agar Super Admin menerima notifikasi pergantian petugas secara langsung.
            </p>
          </div>

          <div className="space-y-2">
            {[
              "Pergantian shift / Menggantikan karyawan",
              "Istirahat (Break)",
              "Selesai shift operasional",
              "Keperluan mendesak",
              "Lainnya",
            ].map((reasonOpt) => (
              <label
                key={reasonOpt}
                className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold cursor-pointer ${
                  logoutReason === reasonOpt
                    ? "border-[#4D8B45] bg-[#EDF6E8] text-[#183F2A]"
                    : "border-[#DFE8DD] bg-[#F7F9F6] text-[#263A2F]"
                }`}
              >
                <input
                  type="radio"
                  name="logoutReason"
                  value={reasonOpt}
                  checked={logoutReason === reasonOpt}
                  onChange={() => setLogoutReason(reasonOpt)}
                  className="accent-[#4D8B45]"
                />
                <span>{reasonOpt}</span>
              </label>
            ))}
          </div>

          <div>
            <label htmlFor="worker-logout-note" className="block text-xs font-bold text-[#183F2A]">
              Catatan tambahan {logoutReason === "Lainnya" ? "(wajib diisi)" : "(opsional)"}
            </label>
            <input
              id="worker-logout-note"
              type="text"
              value={logoutNote}
              onChange={(e) => setLogoutNote(e.target.value)}
              placeholder="Contoh: Digantikan oleh Raka hingga pukul 15.00"
              className="mt-1 w-full rounded-xl border border-[#DCE4D8] px-3.5 py-2 text-sm"
            />
          </div>

          {logoutError && (
            <p role="alert" className="text-xs font-semibold text-[#C94B3C]">
              {logoutError}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setShowLogoutConfirm(false)}
              className="min-h-[44px] rounded-xl border border-[#DCE4D8] bg-white text-sm font-bold text-[#617368] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isLoggingOut}
              className="min-h-[44px] rounded-xl bg-[#C94B3C] hover:bg-[#a93a2d] text-sm font-bold text-white cursor-pointer disabled:opacity-50"
            >
              {isLoggingOut ? "Mengirim..." : "Kirim & Keluar"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
