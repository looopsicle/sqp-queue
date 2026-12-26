"use client";

export interface PreprocessedReceiptImage {
  uploadDataUrl: string;
  ocrDataUrl: string;
  width: number;
  height: number;
}

/**
 * Converts a raw image file or canvas frame into:
 * - `uploadDataUrl`: compressed JPEG suitable for Gemini Vision API upload
 * - `ocrDataUrl`: grayscale contrast-normalized + thresholded image for unbiased Tesseract OCR
 */
export async function preprocessReceiptSourceForOcr(
  source: File | HTMLVideoElement
): Promise<PreprocessedReceiptImage> {
  const maxDim = 1280;

  const drawFromElement = (
    el: HTMLImageElement | HTMLVideoElement,
    naturalW: number,
    naturalH: number
  ): PreprocessedReceiptImage => {
    const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));

    // 1. Clean compressed photo for Vision LLM
    const uploadCanvas = document.createElement("canvas");
    uploadCanvas.width = width;
    uploadCanvas.height = height;
    const uploadCtx = uploadCanvas.getContext("2d");
    if (uploadCtx) {
      uploadCtx.drawImage(el, 0, 0, width, height);
    }
    const uploadDataUrl = uploadCanvas.toDataURL("image/jpeg", 0.88);

    // 2. Grayscale + contrast stretch + binary enhancement for thermal receipt text
    const ocrCanvas = document.createElement("canvas");
    ocrCanvas.width = width;
    ocrCanvas.height = height;
    const ocrCtx = ocrCanvas.getContext("2d");
    if (ocrCtx) {
      ocrCtx.drawImage(el, 0, 0, width, height);
      const imageData = ocrCtx.getImageData(0, 0, width, height);
      const data = imageData.data;

      let minLum = 255;
      let maxLum = 0;
      const lumValues = new Uint8ClampedArray(width * height);

      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const lum = Math.round(
          0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
        );
        lumValues[p] = lum;
        if (lum < minLum) minLum = lum;
        if (lum > maxLum) maxLum = lum;
      }

      const span = Math.max(20, maxLum - minLum);
      for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const stretched = ((lumValues[p] - minLum) * 255) / span;
        // Soft adaptive contrast around mid-dark thermal ink
        const val = stretched < 142 ? Math.max(0, stretched * 0.5) : 255;
        data[i] = val;
        data[i + 1] = val;
        data[i + 2] = val;
        data[i + 3] = 255;
      }
      ocrCtx.putImageData(imageData, 0, 0);
    }
    const ocrDataUrl = ocrCanvas.toDataURL("image/png");

    return { uploadDataUrl, ocrDataUrl, width, height };
  };

  if (source instanceof HTMLVideoElement) {
    const w = source.videoWidth || 640;
    const h = source.videoHeight || 480;
    return drawFromElement(source, w, h);
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        resolve(drawFromElement(img, img.width, img.height));
      };
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(source);
  });
}

/**
 * Strict unbiased local Tesseract.js OCR runner.
 * Returns raw recognized text + genuine confidence (0..1) with NO fake fallbacks.
 */
export async function runStrictLocalTesseractOcr(
  ocrDataUrl: string,
  onProgress?: (pct: number) => void
): Promise<{ text: string; confidence: number }> {
  const Tesseract = await import("tesseract.js");
  const { data } = await Tesseract.recognize(ocrDataUrl, "eng", {
    logger: (m) => {
      if (m.status === "recognizing text" && onProgress) {
        onProgress(Math.round((m.progress || 0) * 100));
      }
    },
  });

  const conf =
    typeof data.confidence === "number"
      ? Math.max(0, Math.min(1, data.confidence / 100))
      : 0;
  return {
    text: (data.text || "").trim(),
    confidence: conf,
  };
}

export interface SampleReceiptTestFixture {
  id: string;
  label: string;
  badge: string;
  rawText: string;
}

/**
 * Explicit opt-in sample fixtures ONLY used when clicking "Test Sample Receipt"
 * for offline QA/demo testing. Never matched implicitly during real camera/file scans.
 */
export const SAMPLE_RECEIPT_TEST_FIXTURES: SampleReceiptTestFixture[] = [
  {
    id: "sample-express-valid",
    label: "Struk SQP Express (Valid)",
    badge: "Express • 3 org",
    rawText: [
      "SQP Park",
      "kiosk1 Kiosk Mini Train",
      "PROMO MINI TRAIN WEEKDAY",
      "3 x Rp 40.000 = 120.000",
      "TOTAL QRIS Rp 120.000",
      "Order Ref: SQP-261119101500UA",
      "Order Number: SQP-9104",
      "19/11/2026 10:15:00",
    ].join("\n"),
  },
  {
    id: "sample-rope-valid",
    label: "Struk Roll Glider (Valid)",
    badge: "Roll Glider • 2 org",
    rawText: [
      "SQP Park",
      "Kiosk Adventure ropes",
      "ROLL GLIDER WEEKEND",
      "2 x Rp 50.000 = 100.000",
      "TOTAL QRIS Rp 100.000",
      "Order Ref: SQP-261119102200IF",
      "Order Number: RG-7721",
      "19/11/2026 10:22:00",
    ].join("\n"),
  },
  {
    id: "sample-duplicate",
    label: "Struk Duplikat (#3569)",
    badge: "Uji Gagal Duplikat",
    rawText: [
      "SQP Park",
      "Kiosk Mini Train",
      "3 x Rp 40.000 = 120.000",
      "Order Number: 3569",
    ].join("\n"),
  },
  {
    id: "sample-unreadable",
    label: "Struk Buram / Tidak Lengkap",
    badge: "Uji Gagal Unreadable",
    rawText: "SQP ... total ... blur unreadable image",
  },
];
