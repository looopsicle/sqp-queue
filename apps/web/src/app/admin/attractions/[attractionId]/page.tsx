"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { useLivePolling } from "../../../../components/admin/useLivePolling";
import {
  AdminActivityLogItem,
  AdminAttractionSummary,
  AdminIncidentItem,
  AdminQrTicketItem,
  AdminQueueEntryItem,
  AdminVisitorTicketItem,
  adminFetch,
  formatRideStatusLabel,
  formatTimeWib,
} from "../../../../lib/adminApi";

type Tab = "monitoring" | "inspection" | "issues" | "history" | "edit";

interface AttractionDetailResponse {
  attraction: AdminAttractionSummary;
  queueEntries: AdminQueueEntryItem[];
  recentQrs: AdminQrTicketItem[];
  incidents: AdminIncidentItem[];
  activityLogs: AdminActivityLogItem[];
}

interface VerifyResponse {
  found: boolean;
  qrTicket: AdminQrTicketItem | null;
  visitorTickets: AdminVisitorTicketItem[];
}

export default function AttractionOperationsPage() {
  const params = useParams<{ attractionId: string }>();
  const attractionId = String(params.attractionId || "");

  const [tab, setTab] = useState<Tab>("monitoring");
  const [detail, setDetail] = useState<AttractionDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [capacityInput, setCapacityInput] = useState("10");
  const [capacitySynced, setCapacitySynced] = useState(false);
  const [peakCapInput, setPeakCapInput] = useState("15");
  const [peakDurInput, setPeakDurInput] = useState("60");
  const [visitModeSynced, setVisitModeSynced] = useState(false);

  const [verifyInput, setVerifyInput] = useState("");
  const [verifyResult, setVerifyResult] = useState<VerifyResponse | null>(null);

  const [editAdults, setEditAdults] = useState("1");
  const [editChildren, setEditChildren] = useState("0");
  const [editReason, setEditReason] = useState("koreksi_jumlah_peserta");
  const [editNote, setEditNote] = useState("");

  const [issueRef, setIssueRef] = useState("");
  const [issueType, setIssueType] = useState("");
  const [issueNote, setIssueNote] = useState("");

  const [savedMsg, setSavedMsg] = useState("");
  const [actionError, setActionError] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  const flashSaved = (msg: string) => {
    setActionError("");
    setSavedMsg(msg);
    window.setTimeout(() => {
      setSavedMsg((prev) => (prev === msg ? "" : prev));
    }, 3500);
  };

  const loadDetail = useCallback(async () => {
    const res = await adminFetch<AttractionDetailResponse>(
      `/api/admin/attractions/${encodeURIComponent(attractionId)}`
    );
    setLoading(false);
    if (!res.ok || !res.data) {
      setLoadError(res.error || "Atraksi tidak ditemukan.");
      return;
    }
    setLoadError("");
    setDetail(res.data);
    if (!capacitySynced) {
      setCapacityInput(String(res.data.attraction.maxParticipantsCap));
      setCapacitySynced(true);
    }
    if (!visitModeSynced) {
      setPeakCapInput(String(res.data.attraction.peakBatchCapacity ?? 15));
      setPeakDurInput(String(res.data.attraction.peakBatchDurationMin ?? 60));
      setVisitModeSynced(true);
    }
  }, [attractionId, capacitySynced, visitModeSynced]);

  useLivePolling(loadDetail, 2500, Boolean(attractionId), attractionId);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E4EAE0] bg-white p-8 text-sm text-[#778274]">
        Memuat operasional atraksi...
      </div>
    );
  }

  if (loadError || !detail) {
    return (
      <div className="rounded-2xl bg-white p-8">
        <h2 className="text-xl font-bold">Atraksi tidak ditemukan</h2>
        <p className="mt-1 text-sm text-[#778274]">{loadError}</p>
        <Link
          href="/admin/attractions"
          className="mt-4 inline-block text-sm font-bold text-[#4D8B45]"
        >
          ← Kembali ke daftar atraksi
        </Link>
      </div>
    );
  }

  const attraction = detail.attraction;
  const statusLabel = formatRideStatusLabel(attraction.operationalStatus);

  const tabs: { id: Tab; label: string }[] = [
    { id: "monitoring", label: "Monitoring antrean" },
    { id: "inspection", label: "Pemeriksaan pengunjung" },
    { id: "issues", label: "Catat & resolusi kendala" },
    { id: "history", label: "Riwayat & laporan" },
    { id: "edit", label: "Cari & edit tiket" },
  ];

  async function handleUpdateConfig(payload: {
    operationalStatus?: "BUKA" | "JEDA" | "TUTUP";
    maxParticipantsCap?: number;
    visitMode?: "OFF_PEAK" | "PEAK";
    peakBatchCapacity?: number;
    peakBatchDurationMin?: number;
  }) {
    setIsBusy(true);
    const res = await adminFetch<{ attraction: AdminAttractionSummary }>(
      `/api/admin/attractions/${encodeURIComponent(attractionId)}/config`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
    setIsBusy(false);
    if (!res.ok || !res.data) {
      setActionError(res.error || "Gagal menyimpan perubahan.");
      return;
    }
    if (payload.maxParticipantsCap !== undefined) {
      setCapacityInput(String(res.data.attraction.maxParticipantsCap));
      flashSaved(
        `Kapasitas ${attraction.name} disimpan (${res.data.attraction.maxParticipantsCap}).`
      );
    } else if (
      payload.visitMode !== undefined ||
      payload.peakBatchCapacity !== undefined ||
      payload.peakBatchDurationMin !== undefined
    ) {
      setPeakCapInput(String(res.data.attraction.peakBatchCapacity ?? 15));
      setPeakDurInput(String(res.data.attraction.peakBatchDurationMin ?? 60));
      flashSaved(
        `Mode Kunjungan ${attraction.name} disimpan (${res.data.attraction.effectiveVisitMode === "PEAK" ? "Peak" : "Off-Peak"}).`
      );
    } else if (payload.operationalStatus) {
      flashSaved(`Status ${attraction.name} diubah menjadi ${payload.operationalStatus}.`);
    }
    void loadDetail();
  }

  async function handleQueueAction(
    action: "CALL" | "MISSED" | "COMPLETE",
    entryId?: string
  ) {
    setIsBusy(true);
    const res = await adminFetch<{ advanceResult: { message: string } }>(
      `/api/admin/attractions/${encodeURIComponent(attractionId)}/queue/advance`,
      {
        method: "POST",
        body: JSON.stringify({ action, ...(entryId ? { entryId } : {}) }),
      }
    );
    setIsBusy(false);
    if (!res.ok) {
      setActionError(res.error || "Gagal memperbarui antrean.");
      return;
    }
    flashSaved(res.data?.advanceResult?.message || "Antrean diperbarui.");
    void loadDetail();
  }

  async function handleVerifySearch(e: React.FormEvent) {
    e.preventDefault();
    setActionError("");
    setIsBusy(true);
    const res = await adminFetch<VerifyResponse>(
      `/api/admin/tickets/verify?q=${encodeURIComponent(
        verifyInput.trim()
      )}&attractionId=${encodeURIComponent(attractionId)}`
    );
    setIsBusy(false);
    if (!res.ok || !res.data) {
      setActionError(res.error || "Gagal mencari tiket.");
      return;
    }
    setVerifyResult(res.data);
    if (res.data.qrTicket) {
      setEditAdults(String(res.data.qrTicket.adultCount));
      setEditChildren(String(res.data.qrTicket.childCount));
    }
  }

  async function handleSaveTicketEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!verifyResult?.qrTicket) return;
    setIsBusy(true);
    const res = await adminFetch<{ ok: boolean; qrTicket: AdminQrTicketItem }>(
      `/api/admin/tickets/${encodeURIComponent(verifyResult.qrTicket.id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          adultCount: Number(editAdults),
          childCount: Number(editChildren),
          reasonCategory: editReason,
          reasonNote: editNote || "Koreksi via Admin Portal",
        }),
      }
    );
    setIsBusy(false);
    if (!res.ok || !res.data) {
      setActionError(res.error || "Gagal mengedit tiket.");
      return;
    }
    setVerifyResult({
      ...verifyResult,
      qrTicket: { ...verifyResult.qrTicket, ...res.data.qrTicket },
    });
    setEditNote("");
    flashSaved("Perubahan peserta tiket disimpan ke database.");
    void loadDetail();
  }

  async function handleCreateIncident(e: React.FormEvent) {
    e.preventDefault();
    setIsBusy(true);
    const res = await adminFetch<{ ok: boolean }>("/api/admin/incidents", {
      method: "POST",
      body: JSON.stringify({
        attractionId,
        referenceNumber: issueRef.trim() || attraction.activeBatchCode,
        incidentType: issueType,
        staffNotes: issueNote,
      }),
    });
    setIsBusy(false);
    if (!res.ok) {
      setActionError(res.error || "Gagal menyimpan kendala.");
      return;
    }
    setIssueRef("");
    setIssueType("");
    setIssueNote("");
    flashSaved("Kendala berhasil dicatat ke database.");
    void loadDetail();
  }

  async function handleIncidentStatus(
    id: string,
    status: "RESOLVED" | "DISMISSED"
  ) {
    setIsBusy(true);
    const res = await adminFetch<{ ok: boolean }>(
      `/api/admin/incidents/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }
    );
    setIsBusy(false);
    if (!res.ok) {
      setActionError(res.error || "Gagal memperbarui kendala.");
      return;
    }
    flashSaved(`Kendala ditandai sebagai ${status}.`);
    void loadDetail();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/admin/attractions"
            className="text-sm font-bold text-[#4D8B45] hover:underline"
          >
            ← Semua aktivitas
          </Link>
          <h2 className="mt-3 text-2xl font-extrabold">{attraction.name}</h2>
          <p className="mt-1 text-sm text-[#778274]">
            {attraction.location} · {attraction.category} · Batch{" "}
            {attraction.activeBatchCode}
          </p>
        </div>
        <span className="rounded-full bg-[#E8EFD9] px-4 py-2 text-sm font-bold text-[#3F783B]">
          Admin Live Operations
        </span>
      </div>

      <div className="flex gap-2 overflow-x-auto border-b border-[#E1E8DD] pb-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setActionError("");
            }}
            className={`shrink-0 cursor-pointer rounded-xl px-4 py-3 text-sm font-bold ${
              tab === t.id
                ? "bg-[#4D8B45] text-white"
                : "bg-white text-[#667362] hover:bg-[#E8EFD9]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {savedMsg && (
        <p
          role="status"
          className="rounded-xl bg-green-50 p-3 text-sm font-semibold text-green-800"
        >
          {savedMsg}
        </p>
      )}
      {actionError && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700"
        >
          {actionError}
        </p>
      )}

      {tab === "monitoring" && (
        <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
          <section className="rounded-2xl border border-[#E4EAE0] bg-white p-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold">Status &amp; Kapasitas</h3>
                <p className="text-sm text-[#778274]">
                  Kontrol operasional langsung {attraction.name}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  statusLabel === "Buka"
                    ? "bg-green-50 text-green-700"
                    : statusLabel === "Jeda"
                      ? "bg-amber-50 text-amber-700"
                      : "bg-red-50 text-red-700"
                }`}
              >
                {statusLabel}
              </span>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#F5F7F2] p-4">
                <p className="text-xs text-[#778274]">Pengunjung menunggu</p>
                <p className="mt-1 text-3xl font-extrabold">
                  {attraction.waitingCount}
                </p>
              </div>
              <div className="rounded-xl bg-[#F5F7F2] p-4">
                <p className="text-xs text-[#778274]">Kapasitas per sesi</p>
                <p className="mt-1 text-3xl font-extrabold">
                  {attraction.maxParticipantsCap}
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleUpdateConfig({
                  maxParticipantsCap: Number(capacityInput),
                });
              }}
              className="mt-6 flex flex-wrap items-end gap-3"
            >
              <div className="flex-1 min-w-[160px]">
                <label
                  htmlFor="admin-ride-cap"
                  className="block text-sm font-bold"
                >
                  Ubah kapasitas peserta
                </label>
                <input
                  id="admin-ride-cap"
                  name="maxParticipantsCap"
                  type="number"
                  min={1}
                  max={200}
                  value={capacityInput}
                  onChange={(e) => setCapacityInput(e.target.value)}
                  className="mt-2 block w-full rounded-xl border border-[#DCE4D8] px-4 py-2.5"
                />
              </div>
              <button
                type="submit"
                disabled={isBusy}
                className="cursor-pointer rounded-xl bg-[#263B29] px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                Simpan Kapasitas
              </button>
            </form>

            <div className="mt-5 flex flex-wrap gap-2">
              {(["BUKA", "JEDA", "TUTUP"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={isBusy || attraction.operationalStatus === s}
                  onClick={() => void handleUpdateConfig({ operationalStatus: s })}
                  className={`cursor-pointer rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-45 ${
                    attraction.operationalStatus === s
                      ? "bg-[#4D8B45] text-white"
                      : "bg-[#E8EFD9] text-[#3F783B]"
                  }`}
                >
                  {s === "BUKA"
                    ? "Buka antrean"
                    : s === "JEDA"
                      ? "Jeda antrean"
                      : "Tutup antrean"}
                </button>
              ))}
            </div>

            {/* Mode Kunjungan (Super Admin Only: Off-Peak vs Peak) */}
            <div className="mt-6 border-t border-[#EDF0EA] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-extrabold text-[#111B31]">
                    Mode Kunjungan (Super Admin)
                  </h4>
                  <p className="text-xs text-[#778274]">
                    {attraction.globalVisitMode && attraction.globalVisitMode !== "PER_RIDE"
                      ? `Override Global aktif: ${attraction.globalVisitMode === "PEAK" ? "Peak" : "Off-Peak"}`
                      : `Aktif: ${attraction.effectiveVisitMode === "PEAK" ? "Peak" : "Off-Peak"} (${attraction.activeBatchCapacity ?? 15} org / ${attraction.activeBatchDurationMin ?? 60} mnt per batch)`}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {(["OFF_PEAK", "PEAK"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={isBusy || (attraction.visitMode ?? "OFF_PEAK") === mode}
                      onClick={() => void handleUpdateConfig({ visitMode: mode })}
                      className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-55 ${
                        (attraction.visitMode ?? "OFF_PEAK") === mode
                          ? mode === "PEAK"
                            ? "bg-[#E07A3F] text-white"
                            : "bg-[#4D8B45] text-white"
                          : "bg-[#F5F7F2] text-[#263B29] hover:bg-[#E8EFD9]"
                      }`}
                    >
                      {mode === "PEAK" ? "Peak" : "Off-Peak"}
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleUpdateConfig({
                    peakBatchCapacity: Number(peakCapInput),
                    peakBatchDurationMin: Number(peakDurInput),
                  });
                }}
                className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 items-end"
              >
                <div>
                  <label htmlFor="admin-peak-cap" className="block text-xs font-bold text-[#5B6B82]">
                    Kapasitas Peak (org/batch)
                  </label>
                  <input
                    id="admin-peak-cap"
                    type="number"
                    min={1}
                    max={200}
                    value={peakCapInput}
                    onChange={(e) => setPeakCapInput(e.target.value)}
                    className="mt-1 block w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="admin-peak-dur" className="block text-xs font-bold text-[#5B6B82]">
                    Durasi Peak (menit/batch)
                  </label>
                  <input
                    id="admin-peak-dur"
                    type="number"
                    min={1}
                    max={240}
                    value={peakDurInput}
                    onChange={(e) => setPeakDurInput(e.target.value)}
                    className="mt-1 block w-full rounded-xl border border-[#DCE4D8] px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="col-span-2 sm:col-span-1 cursor-pointer rounded-xl bg-[#263B29] px-3.5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  Simpan Preset Peak
                </button>
              </form>
            </div>
          </section>

          <section className="rounded-2xl border border-[#E4EAE0] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold">Antrean Saat Ini</h3>
                <p className="text-xs text-[#778274]">
                  Mode {attraction.effectiveVisitMode === "PEAK" ? "Peak" : "Off-Peak"} · maks {attraction.activeBatchCapacity ?? attraction.maxParticipantsCap} org/batch
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={
                    isBusy ||
                    detail.queueEntries.filter((e) => e.status === "QUEUED").length === 0
                  }
                  onClick={() => void handleQueueAction("CALL")}
                  className="cursor-pointer rounded-lg bg-[#4D8B45] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-45"
                >
                  ▶ Panggil
                </button>
                <button
                  type="button"
                  disabled={isBusy || attraction.calledCount === 0}
                  onClick={() => void handleQueueAction("MISSED")}
                  className="cursor-pointer rounded-lg border border-[#DCE4D8] bg-white px-3 py-1.5 text-xs font-bold text-[#9B2C20] disabled:opacity-45"
                >
                  Missed
                </button>
                <button
                  type="button"
                  disabled={isBusy || attraction.calledCount === 0}
                  onClick={() => void handleQueueAction("COMPLETE")}
                  className="cursor-pointer rounded-lg bg-[#183F2A] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-45"
                >
                  Selesai
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {detail.queueEntries.length === 0 ? (
                <p className="rounded-xl bg-[#F5F7F2] p-4 text-sm text-[#778274]">
                  Tidak ada peserta aktif dalam antrean saat ini.
                </p>
              ) : (
                detail.queueEntries.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F5F7F2] p-3"
                  >
                    <div>
                      <p className="text-sm font-bold">
                        {entry.ticketNumber} · {entry.participantName} (
                        {entry.partySize} org)
                      </p>
                      <p className="text-xs text-[#899285]">
                        Posisi #{idx + 1} · {entry.batchCode}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {entry.status === "CALLED" && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQueueAction("MISSED", entry.id)}
                            className="cursor-pointer rounded-lg border border-[#DCE4D8] bg-white px-2.5 py-1 text-[11px] font-bold text-[#9B2C20] hover:bg-red-50 disabled:opacity-45"
                          >
                            Missed
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQueueAction("COMPLETE", entry.id)}
                            className="cursor-pointer rounded-lg bg-[#183F2A] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#263B29] disabled:opacity-45"
                          >
                            Selesai
                          </button>
                        </>
                      )}
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          entry.status === "CALLED"
                            ? "bg-[#4D8B45] text-white"
                            : "bg-white text-[#4D8B45]"
                        }`}
                      >
                        {entry.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {tab === "inspection" && (
        <section className="max-w-3xl rounded-2xl border border-[#E4EAE0] bg-white p-5">
          <h3 className="text-lg font-extrabold">Pemeriksaan Pengunjung</h3>
          <p className="mt-1 text-sm text-[#778274]">
            Verifikasi tiket berdasarkan Nomor Struk POS, Order Ref, atau Kode Klaim QR.
          </p>
          <form onSubmit={handleVerifySearch} className="mt-5 flex flex-wrap gap-3">
            <label htmlFor="admin-verify-code" className="sr-only">
              Nomor tiket atau Kode QR
            </label>
            <input
              id="admin-verify-code"
              name="verifyCode"
              value={verifyInput}
              onChange={(e) => setVerifyInput(e.target.value)}
              required
              placeholder="Contoh: SQP-CLAIM-... atau SQP-1234"
              className="min-w-[220px] flex-1 rounded-xl border border-[#DCE4D8] px-4 py-3"
            />
            <button
              type="submit"
              disabled={isBusy}
              className="cursor-pointer rounded-xl bg-[#4D8B45] px-5 py-3 text-sm font-bold text-white"
            >
              Periksa Tiket
            </button>
          </form>

          {verifyResult && (
            <div className="mt-5 space-y-3">
              {!verifyResult.found ? (
                <p className="rounded-xl bg-amber-50 p-4 text-sm font-semibold text-amber-800">
                  Tiket tidak ditemukan untuk {attraction.name}.
                </p>
              ) : (
                <>
                  {verifyResult.qrTicket && (
                    <div className="rounded-xl border border-[#DCE4D8] bg-[#F5F7F2] p-4 text-sm">
                      <p className="font-extrabold text-[#263B29]">
                        QR Tiket: {verifyResult.qrTicket.claimCode}
                      </p>
                      <p className="mt-1 text-[#546350]">
                        Struk: {verifyResult.qrTicket.posReceiptNumber} · Status:{" "}
                        <strong>{verifyResult.qrTicket.status}</strong> ·{" "}
                        {verifyResult.qrTicket.totalParticipants} peserta (
                        {verifyResult.qrTicket.adultCount} dewasa,{" "}
                        {verifyResult.qrTicket.childCount} anak)
                      </p>
                    </div>
                  )}
                  {verifyResult.visitorTickets.map((vt) => (
                    <div
                      key={vt.id}
                      className="rounded-xl border border-[#DCE4D8] bg-[#E8EFD9]/50 p-4 text-sm"
                    >
                      <p className="font-extrabold text-[#263B29]">
                        Tiket Pengunjung: {vt.holderName} ({vt.membersLabel})
                      </p>
                      <p className="mt-1 text-[#546350]">
                        Ref: {vt.receiptId} · Status Antrean:{" "}
                        <strong>{vt.queueStatus}</strong> · Posisi:{" "}
                        {vt.queuePosition}
                      </p>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </section>
      )}

      {tab === "issues" && (
        <div className="grid gap-5 lg:grid-cols-12">
          <section className="rounded-2xl border border-[#E4EAE0] bg-white p-5 lg:col-span-5">
            <h3 className="text-lg font-extrabold">Catat Kendala</h3>
            <form onSubmit={handleCreateIncident} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="admin-issue-ref"
                  className="block text-sm font-semibold"
                >
                  Nomor Referensi / Struk
                </label>
                <input
                  id="admin-issue-ref"
                  name="referenceNumber"
                  value={issueRef}
                  onChange={(e) => setIssueRef(e.target.value)}
                  placeholder={`Contoh: ${attraction.activeBatchCode}`}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE4D8] px-4 py-2.5"
                />
              </div>
              <div>
                <label
                  htmlFor="admin-issue-type"
                  className="block text-sm font-semibold"
                >
                  Jenis kendala
                </label>
                <div className="relative mt-1.5">
                  <select
                    id="admin-issue-type"
                    name="incidentType"
                    value={issueType}
                    onChange={(e) => setIssueType(e.target.value)}
                    required
                    className="w-full appearance-none rounded-xl border border-[#DCE4D8] bg-white py-2.5 pl-4 pr-11 focus:border-[#4D8B45] focus:outline-none"
                  >
                    <option value="">Pilih kendala</option>
                    <option value="Tiket tidak ditemukan">
                      Tiket tidak ditemukan
                    </option>
                    <option value="Data tiket tidak sesuai">
                      Data tiket tidak sesuai
                    </option>
                    <option value="Masalah antrean">Masalah antrean</option>
                    <option value="Kendala operasional aktivitas">
                      Kendala operasional aktivitas
                    </option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="none"
                    className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4D5E52]"
                  >
                    <path
                      d="M5 7.5L10 12.5L15 7.5"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </div>
              <div>
                <label
                  htmlFor="admin-issue-note"
                  className="block text-sm font-semibold"
                >
                  Keterangan
                </label>
                <textarea
                  id="admin-issue-note"
                  name="staffNotes"
                  value={issueNote}
                  onChange={(e) => setIssueNote(e.target.value)}
                  required
                  rows={3}
                  placeholder="Jelaskan kendala yang terjadi..."
                  className="mt-1.5 w-full rounded-xl border border-[#DCE4D8] px-4 py-2.5"
                />
              </div>
              <button
                type="submit"
                disabled={isBusy}
                className="cursor-pointer rounded-xl bg-[#4D8B45] px-5 py-3 text-sm font-bold text-white"
              >
                Simpan Kendala
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-[#E4EAE0] bg-white p-5 lg:col-span-7">
            <h3 className="text-lg font-extrabold">Daftar Kendala ({detail.incidents.length})</h3>
            <div className="mt-4 space-y-3">
              {detail.incidents.length === 0 ? (
                <p className="text-sm text-[#778274]">
                  Belum ada kendala untuk {attraction.name}.
                </p>
              ) : (
                detail.incidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded-xl border border-[#E4EAE0] bg-[#F5F7F2] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold">
                          {inc.incidentType} · {inc.referenceNumber}
                        </p>
                        <p className="mt-1 text-xs text-[#546350]">
                          {inc.staffNotes}
                        </p>
                        <p className="mt-1 text-[11px] text-[#778274]">
                          Dilaporkan oleh {inc.staffUsername} ·{" "}
                          {formatTimeWib(inc.createdAt)}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                          inc.status === "RESOLVED"
                            ? "bg-green-100 text-green-800"
                            : inc.status === "DISMISSED"
                              ? "bg-gray-200 text-gray-700"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {inc.status}
                      </span>
                    </div>
                    {inc.status === "PENDING_SUPERVISOR" && (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleIncidentStatus(inc.id, "RESOLVED")}
                          className="cursor-pointer rounded-lg bg-[#4D8B45] px-3 py-1.5 text-xs font-bold text-white"
                        >
                          Selesaikan
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleIncidentStatus(inc.id, "DISMISSED")}
                          className="cursor-pointer rounded-lg border border-[#DCE4D8] bg-white px-3 py-1.5 text-xs font-bold text-[#667362]"
                        >
                          Abaikan
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {tab === "history" && (
        <section className="rounded-2xl border border-[#E4EAE0] bg-white p-5">
          <h3 className="text-lg font-extrabold">
            Riwayat &amp; Laporan {attraction.name}
          </h3>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="bg-[#F5F7F2] text-xs uppercase text-[#778274]">
                <tr>
                  <th className="p-3">Waktu</th>
                  <th className="p-3">Referensi</th>
                  <th className="p-3">Aktivitas</th>
                  <th className="p-3">Petugas</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {detail.activityLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-4 text-[#778274]">
                      Belum ada aktivitas tercatat.
                    </td>
                  </tr>
                ) : (
                  detail.activityLogs.map((log) => (
                    <tr key={log.id} className="border-t border-[#EDF0EA]">
                      <td className="p-3 text-xs">{formatTimeWib(log.createdAt)}</td>
                      <td className="p-3 font-mono text-xs">{log.referenceCode}</td>
                      <td className="p-3">{log.summary}</td>
                      <td className="p-3">{log.staffUsername}</td>
                      <td className="p-3">
                        <span className="rounded-full bg-[#E8EFD9] px-2.5 py-0.5 text-xs font-bold text-[#4D8B45]">
                          {log.statusBadge}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "edit" && (
        <section className="max-w-3xl rounded-2xl border border-[#E4EAE0] bg-white p-5 space-y-5">
          <div>
            <h3 className="text-lg font-extrabold">Cari &amp; Edit Tiket QR</h3>
            <p className="mt-1 text-sm text-[#778274]">
              Cari menggunakan Nomor Struk POS atau Kode Klaim QR untuk mengubah jumlah peserta.
            </p>
          </div>

          <form onSubmit={handleVerifySearch} className="flex flex-wrap gap-3">
            <label htmlFor="admin-edit-search" className="sr-only">
              Nomor Struk atau Kode QR
            </label>
            <input
              id="admin-edit-search"
              name="editSearch"
              value={verifyInput}
              onChange={(e) => setVerifyInput(e.target.value)}
              required
              placeholder="Masukkan Nomor Struk POS atau Kode Klaim QR"
              className="min-w-[220px] flex-1 rounded-xl border border-[#DCE4D8] px-4 py-3"
            />
            <button
              type="submit"
              disabled={isBusy}
              className="cursor-pointer rounded-xl bg-[#4D8B45] px-5 py-3 text-sm font-bold text-white"
            >
              Cari Tiket
            </button>
          </form>

          {verifyResult?.qrTicket && (
            <form
              onSubmit={handleSaveTicketEdit}
              className="space-y-4 rounded-xl border border-[#DCE4D8] bg-[#F5F7F2] p-4"
            >
              <p className="text-sm font-extrabold">
                {verifyResult.qrTicket.claimCode} (Struk:{" "}
                {verifyResult.qrTicket.posReceiptNumber})
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="admin-edit-adults"
                    className="block text-xs font-bold"
                  >
                    Jumlah Dewasa
                  </label>
                  <input
                    id="admin-edit-adults"
                    name="adultCount"
                    type="number"
                    min={0}
                    value={editAdults}
                    onChange={(e) => setEditAdults(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE4D8] bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-edit-children"
                    className="block text-xs font-bold"
                  >
                    Jumlah Anak
                  </label>
                  <input
                    id="admin-edit-children"
                    name="childCount"
                    type="number"
                    min={0}
                    value={editChildren}
                    onChange={(e) => setEditChildren(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCE4D8] bg-white px-3 py-2"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-edit-reason"
                    className="block text-xs font-bold"
                  >
                    Alasan Perubahan
                  </label>
                  <div className="relative mt-1">
                    <select
                      id="admin-edit-reason"
                      name="reasonCategory"
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      className="w-full appearance-none rounded-xl border border-[#DCE4D8] bg-white py-2 pl-3 pr-10 focus:border-[#4D8B45] focus:outline-none"
                    >
                      <option value="koreksi_jumlah_peserta">
                        Koreksi jumlah peserta
                      </option>
                      <option value="permintaan_pengunjung">
                        Permintaan pengunjung
                      </option>
                      <option value="koreksi_admin">Koreksi supervisor</option>
                    </select>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4D5E52]"
                    >
                      <path
                        d="M5 7.5L10 12.5L15 7.5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="admin-edit-note"
                    className="block text-xs font-bold"
                  >
                    Catatan Audit
                  </label>
                  <input
                    id="admin-edit-note"
                    name="reasonNote"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="Opsional"
                    className="mt-1 w-full rounded-xl border border-[#DCE4D8] bg-white px-3 py-2"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={isBusy}
                className="cursor-pointer rounded-xl bg-[#4D8B45] px-5 py-2.5 text-sm font-bold text-white"
              >
                Simpan Perubahan Tiket
              </button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
