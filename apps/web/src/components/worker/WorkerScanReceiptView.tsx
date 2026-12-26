"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { WorkerConfigPayload, WorkerOcrResponse } from "../../data/dbTypes";
import {
  SAMPLE_RECEIPT_TEST_FIXTURES,
  preprocessReceiptSourceForOcr,
  runStrictLocalTesseractOcr,
} from "../../utils/receiptOcrPreprocess";

interface WorkerScanReceiptViewProps {
  config: WorkerConfigPayload;
  onUseOcrResult: (result: WorkerOcrResponse) => void;
  onSwitchToManual: () => void;
  onOpenCariEdit: () => void;
  onToggleTimeBasedTicketing: (enabled: boolean) => Promise<void>;
}

/**
 * Figma 4:3 Scan Struk OCR View (649:324 / 649:519 / 649:729 & Adventure variants).
 * Uses hybrid backend Gemini Flash Vision + strict unbiased local Tesseract fallback.
 */
export function WorkerScanReceiptView({
  config,
  onUseOcrResult,
  onSwitchToManual,
  onOpenCariEdit,
  onToggleTimeBasedTicketing,
}: WorkerScanReceiptViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressNote, setProgressNote] = useState<string>("");
  const [ocrResult, setOcrResult] = useState<WorkerOcrResponse | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
    };
  }, []);

  const startCamera = async () => {
    setOcrResult(null);
    setPreviewDataUrl(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setOcrResult({
        ok: false,
        engine: "unreadable",
        errorCode: "UNREADABLE",
        errorReason:
          "Kamera browser tidak tersedia pada perangkat atau konteks non-HTTPS. Silakan gunakan tombol Gunakan Foto untuk unggah gambar struk.",
        detectedAttractionId: "unknown",
        confidence: 0,
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setIsCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      }, 50);
    } catch {
      setOcrResult({
        ok: false,
        engine: "unreadable",
        errorCode: "UNREADABLE",
        errorReason:
          "Izin kamera ditolak atau kamera sedang digunakan aplikasi lain. Gunakan tombol Gunakan Foto untuk mengunggah foto struk.",
        detectedAttractionId: "unknown",
        confidence: 0,
      });
    }
  };

  const executeHybridOcr = async (params: {
    uploadDataUrl?: string;
    ocrDataUrl?: string;
    sampleRawText?: string;
  }) => {
    setIsProcessing(true);
    setOcrResult(null);

    try {
      if (typeof params.sampleRawText === "string") {
        setProgressNote("Memverifikasi teks struk contoh di server...");
        const res = await fetch("/api/worker/ocr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientOcrText: params.sampleRawText,
            clientConfidence: 0.92,
          }),
        });
        const data = (await res.json()) as WorkerOcrResponse;
        setOcrResult(data);
        return;
      }

      if (config.geminiAvailable && params.uploadDataUrl) {
        setProgressNote("Memindai struk dengan Gemini Flash Vision...");
        const visionRes = await fetch("/api/worker/ocr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageDataUrl: params.uploadDataUrl,
          }),
        });
        const visionData = (await visionRes.json()) as WorkerOcrResponse & {
          error?: string;
        };
        if (!visionRes.ok && visionData.error && !visionData.errorReason) {
          setOcrResult({
            ok: false,
            engine: "unreadable",
            errorCode: "UNREADABLE",
            errorReason: visionData.error,
            detectedAttractionId: "unknown",
            confidence: 0,
          });
          return;
        }
        if (!visionData.fallbackToLocalOcr) {
          setOcrResult(visionData);
          return;
        }
        setProgressNote(
          "Gemini Vision dialihkan — menjalankan OCR lokal Tesseract..."
        );
      }

      if (!params.ocrDataUrl) {
        setOcrResult({
          ok: false,
          engine: "unreadable",
          errorCode: "UNREADABLE",
          errorReason: "Gambar struk tidak tersedia untuk dibaca OCR.",
          detectedAttractionId: "unknown",
          confidence: 0,
        });
        return;
      }

      setProgressNote("Menjalankan OCR lokal (Tesseract WebAssembly)...");
      const local = await runStrictLocalTesseractOcr(params.ocrDataUrl, (pct) => {
        setProgressNote(`Membaca teks struk POS... ${pct}%`);
      });

      const verifyRes = await fetch("/api/worker/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientOcrText: local.text,
          clientConfidence: local.confidence,
        }),
      });
      const verified = (await verifyRes.json()) as WorkerOcrResponse;
      setOcrResult(verified);
    } catch {
      setOcrResult({
        ok: false,
        engine: "unreadable",
        errorCode: "UNREADABLE",
        errorReason:
          "Terjadi gangguan saat membaca struk POS. Silakan foto ulang atau gunakan Input Manual.",
        detectedAttractionId: "unknown",
        confidence: 0,
      });
    } finally {
      setIsProcessing(false);
      setProgressNote("");
    }
  };

  const handleCaptureCameraPhoto = async () => {
    const video = videoRef.current;
    if (!video || !isCameraActive) return;
    const processed = await preprocessReceiptSourceForOcr(video);
    setPreviewDataUrl(processed.uploadDataUrl);
    stopCamera();
    await executeHybridOcr({
      uploadDataUrl: processed.uploadDataUrl,
      ocrDataUrl: processed.ocrDataUrl,
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    stopCamera();
    const processed = await preprocessReceiptSourceForOcr(file);
    setPreviewDataUrl(processed.uploadDataUrl);
    await executeHybridOcr({
      uploadDataUrl: processed.uploadDataUrl,
      ocrDataUrl: processed.ocrDataUrl,
    });
  };

  const handleResetScan = () => {
    setPreviewDataUrl(null);
    setOcrResult(null);
    setProgressNote("");
  };

  const scanState: "waiting" | "success" | "failed" = !ocrResult
    ? "waiting"
    : ocrResult.ok
    ? "success"
    : "failed";

  return (
    <div className="space-y-5">
      {/* Top Bar Info + Cari / Edit Shortcut (Figma 193:3020) */}
      <div className="bg-[#EDF6E8]/75 border border-[#DFE8DD] rounded-[14px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-[17px] text-[#183F2A]">
            Scan Struk POS — {config.rideDisplayName}
          </h2>
          <p className="text-[13px] text-[#263A2F] mt-0.5">
            Mode OCR:{" "}
            <strong>
              {config.geminiAvailable
                ? "Hybrid (Gemini Vision + Strict Tesseract Fallback)"
                : "Strict Local Tesseract OCR (Tanpa Tebakan Palsu)"}
            </strong>{" "}
            · Batas: <strong>Maks. {config.maxParticipantsCap} peserta</strong>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            role="switch"
            aria-checked={config.timeBasedTicketingEnabled}
            onClick={() =>
              void onToggleTimeBasedTicketing(!config.timeBasedTicketingEnabled)
            }
            className={`border font-bold text-[12.5px] px-3.5 py-2.5 rounded-[11px] cursor-pointer ${
              config.timeBasedTicketingEnabled
                ? "bg-[#FEF6E0] hover:bg-[#fdebb8] border-[#F2C94C] text-[#9C6500]"
                : "bg-[#EDF6E8] hover:bg-[#dceccf] border-[#A8C943]/60 text-[#183F2A]"
            }`}
          >
            {config.timeBasedTicketingEnabled
              ? "Jam Tutup: Aktif"
              : "Mode 24 Jam: Aktif"}
          </button>
          <button
            type="button"
            onClick={onSwitchToManual}
            className="bg-white hover:bg-[#F7F9F6] border border-[#DFE8DD] text-[#183F2A] font-bold text-[13.5px] px-4 py-2.5 rounded-[11px] cursor-pointer"
          >
            Input Manual
          </button>
          <button
            type="button"
            onClick={onOpenCariEdit}
            className="bg-[#183F2A] hover:bg-[#235439] text-white font-bold text-[13.5px] px-4 py-2.5 rounded-[11px] cursor-pointer"
          >
            Cari / Edit Tiket
          </button>
        </div>
      </div>

      {/* Main 2-Column OCR Workspace (Figma 649:417 & 649:483) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Camera / Image Card */}
        <div className="lg:col-span-7 bg-white border border-[#DFE8DD] rounded-[16px] p-5 md:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-bold text-[19px] text-[#183F2A]">
                Kamera Scan Struk POS
              </h3>
              <p className="text-[13px] text-[#617368]">
                Arahkan Order Number, nama wahana, dan jumlah peserta ke dalam
                bingkai.
              </p>
            </div>
            {scanState === "success" && (
              <span className="bg-[#EDF6E8] text-[#4D8B45] font-bold text-[12px] px-3 py-1 rounded-full shrink-0">
                ✓ Scan Sukses
              </span>
            )}
            {scanState === "failed" && (
              <span className="bg-[#FDECE9] text-[#9B2C20] font-bold text-[12px] px-3 py-1 rounded-full shrink-0">
                ! Scan Gagal
              </span>
            )}
          </div>

          {/* Viewfinder Area */}
          <div className="relative bg-[#13261B] rounded-[14px] h-[340px] overflow-hidden border-2 border-[#38624B] flex items-center justify-center">
            {isCameraActive ? (
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            ) : previewDataUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewDataUrl}
                  alt="Preview struk POS"
                  className="max-h-full max-w-full object-contain"
                />
              </>
            ) : (
              <div className="text-center px-6 space-y-3">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#38624B] text-[#A8C943] flex items-center justify-center font-extrabold text-[22px]">
                  📷
                </div>
                <p className="text-white font-bold text-[15px]">
                  Kamera Siap Memindai Struk POS
                </p>
                <p className="text-[#C7DCC2] text-[12.5px] max-w-sm mx-auto">
                  Aktifkan kamera langsung atau unggah foto struk thermal SQP.
                  Struk wahana lain atau yang sudah terbit akan ditolak.
                </p>
                <button
                  type="button"
                  onClick={startCamera}
                  className="bg-[#A8C943] hover:bg-[#95b537] text-[#183F2A] font-extrabold text-[13.5px] px-5 py-2.5 rounded-xl cursor-pointer"
                >
                  Buka Kamera Live
                </button>
              </div>
            )}

            {/* Corner Framing Brackets (Figma 649:449..456) */}
            <div className="pointer-events-none absolute inset-6 border-2 border-dashed border-[#A8C943]/45 rounded-lg" />
            {isCameraActive && (
              <span className="absolute top-3 left-3 bg-[#183F2A]/90 text-[#A8C943] font-bold text-[11px] px-3 py-1 rounded-full">
                ● LIVE VIEWFINDER
              </span>
            )}
          </div>

          {/* Camera Action Row (Figma 649:460..477) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onSwitchToManual();
              }}
              className="h-[46px] bg-white hover:bg-[#F7F9F6] border border-[#DFE8DD] text-[#617368] font-bold text-[13.5px] rounded-[10px] cursor-pointer"
            >
              Batalkan Scan
            </button>

            <label className="h-[46px] bg-[#EDF6E8] hover:bg-[#dceccf] border border-[#A8C943]/50 text-[#183F2A] font-bold text-[13.5px] rounded-[10px] flex items-center justify-center cursor-pointer">
              <span>Gunakan Foto</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              disabled={!isCameraActive || isProcessing}
              onClick={handleCaptureCameraPhoto}
              className="h-[46px] bg-[#4D8B45] hover:bg-[#3d7236] disabled:opacity-45 text-white font-bold text-[13.5px] rounded-[10px] cursor-pointer"
            >
              {isProcessing ? "Memproses..." : "Ambil Foto"}
            </button>
          </div>

          <div
            role="status"
            aria-live="polite"
            className="bg-[#F7F9F6] border border-[#DFE8DD] rounded-[10px] px-4 py-3 text-[12.5px] text-[#617368]"
          >
            {progressNote ||
              (config.isPastParkClose
                ? `Wahana tutup hari ini (${config.parkCloseTimeWib}). Pembuatan QR baru dinonaktifkan.`
                : "OCR memvalidasi kecocokan wahana & duplikasi struk langsung di PostgreSQL.")}
          </div>

          {/* Explicit Opt-in Sample Test Fixtures */}
          <details className="pt-1 border-t border-[#DFE8DD]">
            <summary className="text-[12px] font-bold text-[#4D8B45] cursor-pointer">
              Test Sample Receipt (QA Demo — Opt-In)
            </summary>
            <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SAMPLE_RECEIPT_TEST_FIXTURES.map((fixture) => (
                <button
                  key={fixture.id}
                  type="button"
                  disabled={isProcessing}
                  onClick={() =>
                    executeHybridOcr({ sampleRawText: fixture.rawText })
                  }
                  className="text-left p-2.5 rounded-xl border border-[#DFE8DD] bg-[#F7F9F6] hover:bg-[#EDF6E8] cursor-pointer"
                >
                  <p className="font-bold text-[12.5px] text-[#183F2A]">
                    {fixture.label}
                  </p>
                  <p className="text-[11px] text-[#617368]">{fixture.badge}</p>
                </button>
              ))}
            </div>
          </details>
        </div>

        {/* Right Result / Summary Panel (Figma 649:483 / 649:699 / 649:897) */}
        <div className="lg:col-span-5 space-y-5">
          {scanState === "waiting" && (
            <div className="bg-white border border-[#DFE8DD] rounded-[16px] p-6 space-y-4 text-center">
              <div className="flex items-center justify-between border-b border-[#DFE8DD] pb-3 text-left">
                <h3 className="font-bold text-[18px] text-[#183F2A]">
                  Panel Hasil Scan
                </h3>
                <span className="bg-[#FEF6E0] text-[#9C6500] font-bold text-[11px] px-3 py-1 rounded-full">
                  Menunggu Scan
                </span>
              </div>
              <div className="py-8 px-4 bg-[#F7F9F6] rounded-2xl border border-dashed border-[#DFE8DD] space-y-2">
                <p className="text-[28px]">🧾</p>
                <p className="font-bold text-[15px] text-[#183F2A]">
                  Belum ada struk dipindai
                </p>
                <p className="text-[12.5px] text-[#617368]">
                  Ambil foto struk atau unggah gambar untuk mengekstrak nomor
                  struk dan jumlah peserta secara otomatis.
                </p>
              </div>
              <button
                type="button"
                onClick={onSwitchToManual}
                className="w-full h-[42px] bg-white hover:bg-[#F7F9F6] border border-[#DFE8DD] text-[#183F2A] font-bold text-[13px] rounded-xl cursor-pointer"
              >
                Lewati &amp; Input Manual →
              </button>
            </div>
          )}

          {scanState === "success" && ocrResult && (
            <div className="bg-white border-2 border-[#A8C943] rounded-[16px] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-[19px] text-[#183F2A]">
                    Hasil Scan Struk
                  </h3>
                  <p className="text-[11.5px] text-[#617368]">
                    Engine:{" "}
                    {ocrResult.engine === "gemini-vision"
                      ? "Gemini Vision"
                      : ocrResult.engine === "paddle-ocr"
                      ? "PaddleOCR"
                      : "Tesseract Lokal"}
                  </p>
                </div>
                <span className="bg-[#EDF6E8] text-[#4D8B45] font-extrabold text-[11.5px] px-3 py-1 rounded-full shrink-0">
                  ✓ Scan Sukses
                </span>
              </div>

              <div className="divide-y divide-[#DFE8DD] text-[14px]">
                <div className="py-2.5">
                  <p className="text-[11.5px] text-[#617368]">Order Ref</p>
                  <p className="font-bold text-[#183F2A]">
                    {ocrResult.orderRef || "-"}
                  </p>
                </div>
                <div className="py-2.5">
                  <p className="text-[11.5px] text-[#617368]">
                    Order Number / Struk POS
                  </p>
                  <p className="font-extrabold text-[16px] text-[#4D8B45]">
                    {ocrResult.orderNumber}
                  </p>
                </div>
                <div className="py-2.5">
                  <p className="text-[11.5px] text-[#617368]">Wahana</p>
                  <p className="font-bold text-[#183F2A]">
                    {ocrResult.kiosk || config.rideDisplayName}
                  </p>
                </div>
                <div className="py-2.5">
                  <p className="text-[11.5px] text-[#617368]">
                    Jumlah Peserta Terdeteksi
                  </p>
                  <p className="font-bold text-[#183F2A]">
                    {ocrResult.totalQuantity} orang ({ocrResult.adultCount ?? 0}{" "}
                    dewasa · {ocrResult.childCount ?? 0} anak)
                  </p>
                  {(ocrResult.detectedAttractionId === "adventure-ropes" ||
                    ocrResult.rollGliderCount !== undefined ||
                    ocrResult.ropeCourseCount !== undefined) && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {ocrResult.rollGliderCount !== undefined &&
                        ocrResult.rollGliderCount > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#EDF6E8] text-[#183F2A] border border-[#A8C943]/60 px-2.5 py-0.5 text-[11.5px] font-bold">
                            Roll Glider: {ocrResult.rollGliderCount}
                            {ocrResult.bundlingDetected && (
                              <span className="rounded-full bg-[#4D8B45] text-white px-1.5 py-0.2 text-[10px]">
                                Bundling SQP
                              </span>
                            )}
                          </span>
                        )}
                      {ocrResult.ropeCourseCount !== undefined &&
                        ocrResult.ropeCourseCount > 0 && (
                          <span className="inline-flex items-center rounded-full bg-[#FEF6E0] text-[#9C6500] border border-[#F2C94C] px-2.5 py-0.5 text-[11.5px] font-bold">
                            Rope Course: {ocrResult.ropeCourseCount}
                          </span>
                        )}
                    </div>
                  )}
                  {ocrResult.ignoredItems && ocrResult.ignoredItems.length > 0 && (
                    <p className="mt-1.5 text-[11.5px] text-[#617368]">
                      Diabaikan (non-wahana): {ocrResult.ignoredItems.join(", ")}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onUseOcrResult(ocrResult)}
                className="w-full h-[50px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[15px] rounded-[12px] cursor-pointer"
              >
                Gunakan Hasil &amp; Lanjut Buat Tiket →
              </button>

              <button
                type="button"
                onClick={handleResetScan}
                className="w-full h-[40px] bg-[#F7F9F6] hover:bg-[#EDF6E8] text-[#617368] font-bold text-[13px] rounded-xl cursor-pointer"
              >
                Scan Ulang
              </button>
            </div>
          )}

          {scanState === "failed" && ocrResult && (
            <div
              role="alert"
              className="bg-white border-2 border-[#C94B3C]/60 rounded-[16px] p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-[19px] text-[#183F2A]">
                  Hasil Scan Gagal
                </h3>
                <span className="bg-[#FDECE9] text-[#9B2C20] font-extrabold text-[11.5px] px-3 py-1 rounded-full">
                  ! {ocrResult.errorCode || "GAGAL"}
                </span>
              </div>

              <div className="bg-[#FDECE9]/70 border border-[#C94B3C]/30 rounded-2xl p-4 space-y-1.5 text-center">
                <p className="text-[28px]">⚠️</p>
                <p className="font-bold text-[15px] text-[#9B2C20]">
                  Data Struk Tidak Dapat Diproses
                </p>
                <p className="text-[13px] text-[#6D1E15] leading-snug">
                  {ocrResult.errorReason ||
                    "Struk tidak terbaca atau tidak cocok dengan aturan wahana."}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleResetScan}
                  className="h-[44px] bg-[#4D8B45] hover:bg-[#3d7236] text-white font-bold text-[13.5px] rounded-xl cursor-pointer"
                >
                  Coba Scan Lagi
                </button>
                <button
                  type="button"
                  onClick={onSwitchToManual}
                  className="h-[44px] bg-[#F7F9F6] hover:bg-[#EDF6E8] border border-[#DFE8DD] text-[#183F2A] font-bold text-[13.5px] rounded-xl cursor-pointer"
                >
                  Input Manual
                </button>
              </div>
            </div>
          )}

          {/* Panduan Tips Card (Figma 649:499) */}
          <div className="bg-white border border-[#DFE8DD] rounded-[16px] p-5 space-y-3">
            <h4 className="font-bold text-[15px] text-[#183F2A]">
              Panduan Scan Struk
            </h4>
            <ul className="space-y-2 text-[12.5px] text-[#617368]">
              <li className="flex items-start gap-2">
                <span className="text-[#4D8B45] font-bold">✓</span>
                <span>
                  Pastikan nomor struk / Order Number terbaca jelas di pencahayaan
                  cukup.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-[#4D8B45] font-bold">✓</span>
                <span>
                  Satu nomor struk hanya dapat diterbitkan 1x QR klaim.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-[#4D8B45] font-bold">✓</span>
                <span>
                  Khusus tiket {config.rideDisplayName}. Struk wahana lain akan
                  ditolak.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
