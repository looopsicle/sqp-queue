"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  RideOperationalStatus,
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
import {
  DEFAULT_LAN_HOST,
  renderQrTicketCardPngDataUrl,
} from "../../utils/qrTicketCodec";
import {
  BUNDLING_OPTIONS,
  WorkerBuatTiketSubView,
  WorkerNavTab,
  WorkerPemeriksaanSubView,
  WorkerReceiptMode,
  getWorkerAttractionMeta,
} from "../../components/worker/workerTypes";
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
import { WorkerConfirmModal } from "../../components/worker/WorkerConfirmModal";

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
  const [selectedBundling, setSelectedBundling] = useState(
    BUNDLING_OPTIONS[0].label
  );
  const [adultCount, setAdultCount] = useState(2);
  const [childCount, setChildCount] = useState(1);
  const [isSubmittingQr, setIsSubmittingQr] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Modals & Toast
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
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

  const loadWorkerWorkspaceData = useCallback(async () => {
    const cfgRes = await fetch("/api/worker/config", { cache: "no-store" });
    if (cfgRes.status === 401) {
      setConfig(null);
      return;
    }
    if (!cfgRes.ok) return;
    const cfgData = (await cfgRes.json()) as WorkerConfigPayload;
    setConfig(cfgData);

    const [queueRes, qrRes] = await Promise.all([
      fetch("/api/worker/queue", { cache: "no-store" }),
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
        setIssuedQrs(qrData.qrs);
        setActiveQr((prev) =>
          prev ? qrData.qrs!.find((q) => q.id === prev.id) || prev : null
        );
      }
    } else if (!cfgData.canIssueQr) {
      setIssuedQrs([]);
      setActiveQr(null);
    }
  }, []);

  // Bootstrap authenticated staff session on load
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const meRes = await fetch("/api/worker/auth/me", { cache: "no-store" });
        const meData = (await meRes.json()) as {
          authenticated?: boolean;
        };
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

  const handleLogin = async (identifier: string, password: string) => {
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/worker/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setLoginError(data.error || "Login petugas gagal.");
        return;
      }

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

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true);
    try {
      await fetch("/api/worker/auth/logout", { method: "POST" });
    } finally {
      setIsLoggingOut(false);
      setShowLogoutConfirm(false);
      setConfig(null);
      setIssuedQrs([]);
      setActiveQr(null);
      setQueueSnapshot(EMPTY_QUEUE_SNAPSHOT);
      setActiveTab("beranda");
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
    setPosReceiptNumber(
      config.staff.assignedAttractionId === "sqp-express"
        ? `SQP-${rand}`
        : `${rand}`
    );
    setFormError(null);
  };

  const handleBundlingChange = (label: string) => {
    setSelectedBundling(label);
    const preset = BUNDLING_OPTIONS.find((b) => b.label === label);
    if (preset && config) {
      const cap = config.maxParticipantsCap;
      const total = preset.adults + preset.children;
      if (total <= cap) {
        setAdultCount(preset.adults);
        setChildCount(preset.children);
      } else {
        setAdultCount(Math.min(preset.adults, cap));
        setChildCount(Math.max(0, cap - Math.min(preset.adults, cap)));
      }
    }
  };

  const handleUseOcrResult = (ocr: WorkerOcrResponse) => {
    if (!config) return;
    setReceiptMode("pos");
    setPosReceiptNumber(ocr.orderNumber || "");
    const cap = config.maxParticipantsCap;
    const total = ocr.totalQuantity ?? 1;
    const boundedAdults = Math.min(ocr.adultCount ?? total, cap);
    const boundedChildren = Math.min(
      ocr.childCount ?? 0,
      Math.max(0, cap - boundedAdults)
    );
    setAdultCount(Math.max(1, boundedAdults));
    setChildCount(boundedChildren);
    setFormError(null);
    setBuatTiketSubView("manual");
    showToast(`Data struk #${ocr.orderNumber} berhasil dimuat ke formulir.`);
  };

  const handleCreateQrTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setFormError(null);
    setIsSubmittingQr(true);
    try {
      const res = await fetch("/api/worker/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          posReceiptNumber: receiptMode === "pos" ? posReceiptNumber : "",
          bundlingName:
            receiptMode === "bundling" ? selectedBundling : undefined,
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

  const handleSimulateAdvance = async (outcome: "COMPLETED" | "MISSED") => {
    const res = await fetch("/api/worker/queue/advance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        advanceResult?: { message?: string };
      };
      await loadWorkerWorkspaceData();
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
        onLogin={handleLogin}
      />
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

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#F7F9F6] text-[#183F2A]">
      <WorkerSidebar
        staff={config.staff}
        canIssueQr={config.canIssueQr}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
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
        />

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 bg-[#183F2A] text-white border-2 border-[#A8C943] px-4 py-3 rounded-2xl shadow-xl text-[13px] font-bold max-w-sm"
          >
            {toast}
          </div>
        )}

        <main className="p-5 md:p-7 max-w-6xl w-full space-y-5">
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
                  adultCount={adultCount}
                  childCount={childCount}
                  isSubmitting={isSubmittingQr}
                  formError={formError}
                  onChangeReceiptMode={setReceiptMode}
                  onChangePosReceiptNumber={setPosReceiptNumber}
                  onGenerateSampleReceipt={handleGenerateSampleReceipt}
                  onChangeBundling={handleBundlingChange}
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
                  onResetAndStartNew={() => {
                    setActiveQr(null);
                    setPosReceiptNumber("");
                    setBuatTiketSubView("scan");
                  }}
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
              onChangeStatus={handleChangeQueueStatus}
              onSimulateAdvance={handleSimulateAdvance}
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

      {/* Keluar Akun Modal (Figma 193:4881) */}
      <WorkerConfirmModal
        open={showLogoutConfirm}
        badgeText="KONFIRMASI"
        badgeTone="danger"
        title="Keluar dari Staff Portal?"
        description="Anda perlu masuk kembali untuk melanjutkan pekerjaan operasional pada wahana Anda."
        confirmLabel="Ya, Keluar"
        cancelLabel="Batal"
        confirmVariant="danger"
        isBusy={isLoggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </div>
  );
}
