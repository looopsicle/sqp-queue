import { prisma } from "./prisma.js";
import {
  AttractionId,
  WorkerOcrResult,
  WorkerQrAttractionId,
} from "../data/dbTypes.js";
import {
  RIDE_METADATA,
  formatParkCloseLabelWib,
  isPastParkCloseWib,
  resolveParticipantCapConfig,
} from "./workerRules.js";
import { getParkTicketingSettings } from "./parkSettingsService.js";

/**
 * Strict unbiased parser for raw OCR text (from local Tesseract or structured text).
 * Never fabricates default Order Numbers, default rides, or default quantities.
 */
export function parseStrictReceiptText(
  rawText: string
): {
  detectedAttractionId: AttractionId | "unknown";
  kiosk?: string | undefined;
  orderNumber?: string | undefined;
  orderRef?: string | undefined;
  timestamp?: string | undefined;
  adultCount?: number | undefined;
  childCount?: number | undefined;
  totalQuantity?: number | undefined;
  totalAmount?: string | undefined;
} {
  const normalized = rawText.replace(/\r/g, "");

  // Detect Ride ONLY from explicit keywords on the receipt
  let detectedAttractionId: AttractionId | "unknown" = "unknown";
  let kiosk: string | undefined;

  if (
    /Adventure\s*ropes|ROLL\s*GLIDER|HIGH\s*ROPES|KIDDY\s*ROPES|ROPE\s*COURSE/i.test(
      normalized
    )
  ) {
    detectedAttractionId = "adventure-ropes";
    kiosk = "Kiosk Adventure Ropes (Roll Glider)";
  } else if (
    /Mini\s*Train|SQP\s*Express|EXPRESS\s*TRAIN|KERETA/i.test(normalized)
  ) {
    detectedAttractionId = "sqp-express";
    kiosk = "Kiosk Mini Train (SQP Express)";
  } else if (/Wall\s*Climbing|CLIMBING/i.test(normalized)) {
    detectedAttractionId = "wall-climbing";
    kiosk = "Kiosk Wall Climbing";
  }

  // Extract Order Ref (optional)
  const orderRefMatch = normalized.match(
    /Order\s*Ref\s*[:.;#-]?\s*(SQP-[A-Z0-9-]{6,28})/i
  );
  const looseRefMatch =
    orderRefMatch?.[1] ||
    normalized.match(/\b(SQP-\d{8,18}[A-Z0-9]{1,5})\b/i)?.[1];
  const orderRef = looseRefMatch ? looseRefMatch.toUpperCase() : undefined;

  // Extract Order Number / POS Receipt Number
  const orderNumMatch = normalized.match(
    /(?:Order\s*Number|No\.?\s*Struk|Receipt\s*No\.?)\s*[:.;#-]?\s*([A-Z0-9-]{4,24})/i
  );
  const looseOrderMatch =
    orderNumMatch?.[1] ||
    normalized.match(/\b(SQP\d{8,18}|SQP-\d{3,8})\b/i)?.[1];
  const orderNumber = looseOrderMatch
    ? looseOrderMatch.toUpperCase()
    : undefined;

  // Extract Quantity lines cleanly (e.g. "3 x Rp 40.000 = 120.000" or "2 Dewasa", "1 Anak")
  let qtySum = 0;
  const lineQtyMatches = Array.from(
    normalized.matchAll(/(\d+)\s*[xX*]\s*Rp\.?\s*[\d.,]+/gi)
  );
  for (const m of lineQtyMatches) {
    const n = parseInt(m[1] || "0", 10);
    if (n > 0 && n <= 50) qtySum += n;
  }

  const adultExplicitMatch = normalized.match(/(\d+)\s*(?:dewasa|adult)/i);
  const childExplicitMatch = normalized.match(/(\d+)\s*(?:anak|child)/i);
  const explicitAdults = adultExplicitMatch?.[1]
    ? parseInt(adultExplicitMatch[1], 10)
    : 0;
  const explicitChildren = childExplicitMatch?.[1]
    ? parseInt(childExplicitMatch[1], 10)
    : 0;

  let adultCount: number | undefined;
  let childCount: number | undefined;
  let totalQuantity: number | undefined;

  if (explicitAdults > 0 || explicitChildren > 0) {
    adultCount = explicitAdults;
    childCount = explicitChildren;
    totalQuantity = explicitAdults + explicitChildren;
  } else if (qtySum > 0) {
    adultCount = qtySum;
    childCount = 0;
    totalQuantity = qtySum;
  }

  const dateMatch = normalized.match(
    /(\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}(?::\d{2})?)/
  );
  const totalMatch = normalized.match(/TOTAL\s+Rp\.?\s*([\d.,]+)/i);

  return {
    detectedAttractionId,
    kiosk,
    orderNumber,
    orderRef,
    timestamp: dateMatch?.[1],
    adultCount,
    childCount,
    totalQuantity,
    totalAmount: totalMatch?.[1] ? `Rp ${totalMatch[1]}` : undefined,
  };
}

export type BackupOcrProvider = "tesseract" | "paddleocr" | "none";

const MAX_OCR_IMAGE_BYTES = 5 * 1024 * 1024;
const DEFAULT_GEMINI_OCR_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_GEMINI_OCR_FALLBACK_MODEL = "gemini-3-flash-preview";

interface ValidatedReceiptImage {
  mimeType: string;
  base64Data: string;
  normalizedDataUrl: string;
}

/**
 * Validates receipt image data URLs for allowed MIME types and decoded payload size (<= 5 MB).
 */
function validateReceiptImageDataUrl(
  imageDataUrl: string
):
  | { ok: true; image: ValidatedReceiptImage }
  | { ok: false; reason: string } {
  const match = imageDataUrl
    .trim()
    .match(/^data:(image\/(?:jpeg|jpg|png|webp|heic|heif));base64,([A-Za-z0-9+/=\s]+)$/i);

  if (!match || !match[1] || !match[2]) {
    return {
      ok: false,
      reason:
        "Format gambar struk tidak valid. Gunakan JPEG, PNG, WebP, atau HEIC/HEIF.",
    };
  }

  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
  const base64Data = match[2].replace(/\s+/g, "");

  if (!base64Data) {
    return { ok: false, reason: "Data gambar struk kosong." };
  }

  const decodedBytes = Buffer.from(base64Data, "base64").length;
  if (decodedBytes <= 0) {
    return { ok: false, reason: "Data gambar struk tidak dapat didekode." };
  }
  if (decodedBytes > MAX_OCR_IMAGE_BYTES) {
    return {
      ok: false,
      reason:
        "Ukuran gambar struk melebihi batas maksimal 5 MB. Kompres atau foto ulang.",
    };
  }

  return {
    ok: true,
    image: {
      mimeType,
      base64Data,
      normalizedDataUrl: `data:${mimeType};base64,${base64Data}`,
    },
  };
}

function resolveGeminiOcrModel(): string {
  const configured = (process.env.GEMINI_OCR_MODEL || "").trim();
  if (!configured || !/^[a-zA-Z0-9._-]+$/.test(configured)) {
    return DEFAULT_GEMINI_OCR_MODEL;
  }
  return configured;
}

function resolveGeminiOcrFallbackModel(primaryModel: string): string | null {
  const raw = process.env.GEMINI_OCR_FALLBACK_MODEL;
  const configured = raw === undefined ? DEFAULT_GEMINI_OCR_FALLBACK_MODEL : raw.trim();
  if (!configured || configured.toLowerCase() === "none") {
    return null;
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(configured)) {
    return DEFAULT_GEMINI_OCR_FALLBACK_MODEL === primaryModel
      ? null
      : DEFAULT_GEMINI_OCR_FALLBACK_MODEL;
  }
  return configured === primaryModel ? null : configured;
}

export function resolveBackupOcrProvider(): BackupOcrProvider {
  const configured = (process.env.OCR_FALLBACK_PROVIDER || "tesseract")
    .trim()
    .toLowerCase();
  if (configured === "paddleocr") return "paddleocr";
  if (configured === "none") return "none";
  return "tesseract";
}

interface GeminiExtractedSchema {
  readable?: boolean;
  unreadableReason?: string | null;
  kiosk?: string | null;
  detectedAttractionId?: string | null;
  orderNumber?: string | null;
  orderRef?: string | null;
  timestamp?: string | null;
  adultCount?: number | null;
  childCount?: number | null;
  totalQuantity?: number | null;
  totalAmount?: string | null;
  confidence?: number | null;
}

const GEMINI_RECEIPT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    readable: { type: "BOOLEAN" },
    unreadableReason: { type: "STRING", nullable: true },
    kiosk: { type: "STRING", nullable: true },
    detectedAttractionId: {
      type: "STRING",
      enum: ["sqp-express", "adventure-ropes", "wall-climbing", "unknown"],
      nullable: true,
    },
    orderNumber: { type: "STRING", nullable: true },
    orderRef: { type: "STRING", nullable: true },
    timestamp: { type: "STRING", nullable: true },
    adultCount: { type: "INTEGER", nullable: true },
    childCount: { type: "INTEGER", nullable: true },
    totalQuantity: { type: "INTEGER", nullable: true },
    totalAmount: { type: "STRING", nullable: true },
    confidence: { type: "NUMBER", nullable: true },
  },
  required: ["readable", "detectedAttractionId", "confidence"],
};

async function callGeminiVisionReceiptOcr(
  image: ValidatedReceiptImage,
  expectedAttractionId: WorkerQrAttractionId,
  model: string
): Promise<
  | { kind: "ok"; data: GeminiExtractedSchema; model: string }
  | { kind: "fallback"; reason: string; missingKey?: boolean }
> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return {
      kind: "fallback",
      reason: "GEMINI_API_KEY not configured",
      missingKey: true,
    };
  }

  const prompt = [
    "You are inspecting a thermal POS ticket receipt for Scientia Square Park (SQP) in Indonesian or English.",
    `The staff portal currently expects ride: ${expectedAttractionId}.`,
    "Extract ONLY facts directly visible in the image. NEVER fabricate, guess, or default missing values.",
    "Rules:",
    "1. Set readable=false if blurry, cut off, blank, not an SQP receipt, or missing a legible Order Number / No. Struk / Receipt No. or ticket quantity.",
    "2. Classify detectedAttractionId as 'sqp-express' (Mini Train / SQP Express / Kereta), 'adventure-ropes' (Adventure Rope / Roll Glider / High Ropes / Kiddy Rope / Rope Course), 'wall-climbing', or 'unknown'. Do NOT default unclear rides to sqp-express.",
    "3. Extract orderNumber (e.g. 'Order Number', 'No. Struk', 'Receipt No.') and optional orderRef (e.g. 'Order Ref: SQP-...').",
    "4. Sum quantities across all matching attraction line items (e.g. '2 x Rp 40.000', '2 Dewasa', '1 Anak'); split adultCount and childCount only if explicitly shown, otherwise set adultCount=totalQuantity and childCount=0.",
    "5. Ignore promo/tax lines (such as PROMO or Total Tax) when counting participants.",
    "6. Return strictly JSON matching the response schema.",
  ].join("\n");

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: image.mimeType,
                  data: image.base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: GEMINI_RECEIPT_RESPONSE_SCHEMA,
        },
      }),
    });

    if (!response.ok) {
      return {
        kind: "fallback",
        reason: `Gemini (${model}) HTTP ${response.status}`,
      };
    }

    const json = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawJsonText = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJsonText) {
      return { kind: "fallback", reason: "Empty Gemini response" };
    }

    const parsed = JSON.parse(rawJsonText) as GeminiExtractedSchema;
    return { kind: "ok", data: parsed, model };
  } catch (err) {
    return {
      kind: "fallback",
      reason: err instanceof Error ? err.message : "Gemini request error",
    };
  }
}

async function callPaddleOcrBackup(
  image: ValidatedReceiptImage
): Promise<
  | {
      kind: "ok";
      rawText: string;
      confidence: number;
      parsed: ReturnType<typeof parseStrictReceiptText>;
    }
  | { kind: "unavailable"; reason: string }
> {
  const endpoint = (process.env.PADDLE_OCR_ENDPOINT || "").trim();
  if (!endpoint) {
    return {
      kind: "unavailable",
      reason: "PADDLE_OCR_ENDPOINT not configured",
    };
  }

  const paddleApiKey = (process.env.PADDLE_OCR_API_KEY || "").trim();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (paddleApiKey) {
    headers["Authorization"] = `Bearer ${paddleApiKey}`;
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        imageDataUrl: image.normalizedDataUrl,
        mimeType: image.mimeType,
        base64Data: image.base64Data,
      }),
    });

    if (!response.ok) {
      return {
        kind: "unavailable",
        reason: `PaddleOCR HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as {
      rawText?: string;
      text?: string;
      lines?: unknown[];
      confidence?: number;
    };

    const rawText =
      typeof data.rawText === "string"
        ? data.rawText
        : typeof data.text === "string"
        ? data.text
        : Array.isArray(data.lines)
        ? data.lines.filter((line): line is string => typeof line === "string").join("\n")
        : "";

    if (!rawText.trim()) {
      return {
        kind: "unavailable",
        reason: "Empty PaddleOCR response",
      };
    }

    const parsed = parseStrictReceiptText(rawText);
    const confidence =
      typeof data.confidence === "number"
        ? Math.max(0, Math.min(1, data.confidence))
        : 0.78;

    return {
      kind: "ok",
      rawText,
      confidence,
      parsed,
    };
  } catch (err) {
    return {
      kind: "unavailable",
      reason: err instanceof Error ? err.message : "PaddleOCR request error",
    };
  }
}

async function validateExtractedReceiptForRide(params: {
  engine: "gemini-vision" | "paddle-ocr" | "tesseract-local";
  expectedAttractionId: WorkerQrAttractionId;
  readable: boolean;
  unreadableReason?: string | undefined;
  detectedAttractionId: AttractionId | "unknown";
  kiosk?: string | undefined;
  orderNumber?: string | undefined;
  orderRef?: string | undefined;
  timestamp?: string | undefined;
  adultCount?: number | undefined;
  childCount?: number | undefined;
  totalQuantity?: number | undefined;
  totalAmount?: string | undefined;
  confidence: number;
  rawText?: string | undefined;
}): Promise<WorkerOcrResult> {
  const expectedMeta = RIDE_METADATA[params.expectedAttractionId];
  const policy = await getParkTicketingSettings();

  if (policy.timeBasedTicketingEnabled && isPastParkCloseWib(new Date())) {
    return {
      ok: false,
      engine: params.engine,
      errorCode: "PAST_CLOSE",
      errorReason: `Jam operasional hari ini sudah tutup pada ${formatParkCloseLabelWib(
        new Date()
      )}. Penerbitan tiket QR baru dinonaktifkan.`,
      detectedAttractionId: params.detectedAttractionId,
      confidence: params.confidence,
      rawText: params.rawText,
    };
  }

  if (
    !params.readable ||
    !params.orderNumber ||
    !params.totalQuantity ||
    params.totalQuantity <= 0
  ) {
    return {
      ok: false,
      engine: "unreadable",
      errorCode: "UNREADABLE",
      errorReason:
        params.unreadableReason ||
        "Struk tidak terbaca dengan jelas (Order Number / Nomor struk POS atau jumlah peserta tidak ditemukan). Foto ulang atau gunakan Input Manual.",
      detectedAttractionId: params.detectedAttractionId,
      confidence: params.confidence,
      rawText: params.rawText,
    };
  }

  if (params.detectedAttractionId === "unknown") {
    return {
      ok: false,
      engine: params.engine,
      errorCode: "CROSS_RIDE",
      errorReason: `Wahana pada struk tidak dapat dipastikan untuk ${expectedMeta.displayName}. Gunakan Input Manual atau foto struk secara penuh.`,
      detectedAttractionId: "unknown",
      orderNumber: params.orderNumber,
      confidence: params.confidence,
      rawText: params.rawText,
    };
  }

  if (params.detectedAttractionId !== params.expectedAttractionId) {
    const detectedName =
      RIDE_METADATA[params.detectedAttractionId]?.displayName ||
      params.detectedAttractionId;
    return {
      ok: false,
      engine: params.engine,
      errorCode: "CROSS_RIDE",
      errorReason: `Struk ini terdeteksi untuk wahana "${detectedName}", sedangkan akun Anda terkunci pada "${expectedMeta.displayName}".`,
      detectedAttractionId: params.detectedAttractionId,
      orderNumber: params.orderNumber,
      confidence: params.confidence,
      rawText: params.rawText,
    };
  }

  const normalizedOrder = params.orderNumber.trim().toUpperCase();
  const duplicate = await prisma.workerQrTicket.findUnique({
    where: {
      posReceiptNumber_attractionId: {
        posReceiptNumber: normalizedOrder,
        attractionId: params.expectedAttractionId,
      },
    },
  });

  if (duplicate) {
    return {
      ok: false,
      engine: params.engine,
      errorCode: "DUPLICATE_RECEIPT",
      errorReason: `Nomor struk "${normalizedOrder}" sudah pernah diterbitkan QR (${duplicate.claimCode}). Satu nomor struk tidak boleh diterbitkan dua kali.`,
      detectedAttractionId: params.detectedAttractionId,
      orderNumber: normalizedOrder,
      confidence: params.confidence,
      rawText: params.rawText,
    };
  }

  const rideCfg = await prisma.rideOperationalConfig.findUnique({
    where: { id: params.expectedAttractionId },
  });
  const capCfg = resolveParticipantCapConfig(
    params.expectedAttractionId,
    rideCfg ?? undefined
  );
  if (params.totalQuantity > capCfg.maxParticipantsCap) {
    return {
      ok: false,
      engine: params.engine,
      errorCode: "UNREADABLE",
      errorReason: `Jumlah peserta pada struk (${params.totalQuantity}) melebihi batas maksimal ${capCfg.maxParticipantsCap} peserta per struk untuk ${expectedMeta.activityName}.`,
      detectedAttractionId: params.detectedAttractionId,
      orderNumber: normalizedOrder,
      confidence: params.confidence,
      rawText: params.rawText,
    };
  }

  const adults =
    typeof params.adultCount === "number" && params.adultCount >= 0
      ? params.adultCount
      : params.totalQuantity;
  const children =
    typeof params.childCount === "number" && params.childCount >= 0
      ? params.childCount
      : Math.max(0, params.totalQuantity - adults);

  return {
    ok: true,
    engine: params.engine,
    detectedAttractionId: params.detectedAttractionId,
    kiosk: params.kiosk ?? expectedMeta.displayName,
    orderNumber: normalizedOrder,
    orderRef: params.orderRef,
    timestamp: params.timestamp,
    adultCount: adults,
    childCount: children,
    totalQuantity: params.totalQuantity,
    totalAmount: params.totalAmount,
    confidence: params.confidence,
    rawText: params.rawText,
  };
}

function validateParsedReceiptTextForRide(params: {
  engine: "paddle-ocr" | "tesseract-local";
  expectedAttractionId: WorkerQrAttractionId;
  rawText: string;
  confidence?: number | undefined;
}): Promise<WorkerOcrResult> {
  const parsed = parseStrictReceiptText(params.rawText);
  const hasCoreFields =
    Boolean(parsed.orderNumber) &&
    typeof parsed.totalQuantity === "number" &&
    parsed.totalQuantity > 0;

  return validateExtractedReceiptForRide({
    engine: params.engine,
    expectedAttractionId: params.expectedAttractionId,
    readable: hasCoreFields,
    detectedAttractionId: parsed.detectedAttractionId,
    kiosk: parsed.kiosk,
    orderNumber: parsed.orderNumber,
    orderRef: parsed.orderRef,
    timestamp: parsed.timestamp,
    adultCount: parsed.adultCount,
    childCount: parsed.childCount,
    totalQuantity: parsed.totalQuantity,
    totalAmount: parsed.totalAmount,
    confidence:
      typeof params.confidence === "number"
        ? Math.max(0, Math.min(1, params.confidence))
        : hasCoreFields
        ? 0.72
        : 0,
    rawText: params.rawText,
  });
}

/**
 * Runs Hybrid Receipt OCR for SQP Express or Roll Glider staff:
 * - Primary: Gemini Vision (configured via GEMINI_API_KEY + GEMINI_OCR_MODEL)
 * - Pluggable Backup (OCR_FALLBACK_PROVIDER): PaddleOCR HTTP adapter -> Tesseract local fallback -> none
 */
export async function analyzeWorkerReceiptOcr(input: {
  expectedAttractionId: WorkerQrAttractionId;
  imageDataUrl?: string | undefined;
  clientOcrText?: string | undefined;
  clientConfidence?: number | undefined;
}): Promise<WorkerOcrResult> {
  // If client already ran local Tesseract fallback text and sent it for server validation
  if (typeof input.clientOcrText === "string") {
    return validateParsedReceiptTextForRide({
      engine: "tesseract-local",
      expectedAttractionId: input.expectedAttractionId,
      rawText: input.clientOcrText,
      confidence: input.clientConfidence,
    });
  }

  // Primary: validate image then call Gemini Vision + configured backup provider
  if (input.imageDataUrl) {
    const validated = validateReceiptImageDataUrl(input.imageDataUrl);
    if (!validated.ok) {
      return {
        ok: false,
        engine: "unreadable",
        errorCode: "UNREADABLE",
        errorReason: validated.reason,
        detectedAttractionId: "unknown",
        confidence: 0,
      };
    }

    const primaryModel = resolveGeminiOcrModel();
    let geminiRes = await callGeminiVisionReceiptOcr(
      validated.image,
      input.expectedAttractionId,
      primaryModel
    );
    let combinedGeminiReason = geminiRes.kind === "fallback" ? geminiRes.reason : "";

    if (geminiRes.kind === "fallback" && !geminiRes.missingKey) {
      const fallbackModel = resolveGeminiOcrFallbackModel(primaryModel);
      if (fallbackModel) {
        const secondaryRes = await callGeminiVisionReceiptOcr(
          validated.image,
          input.expectedAttractionId,
          fallbackModel
        );
        if (secondaryRes.kind === "ok") {
          geminiRes = secondaryRes;
        } else {
          combinedGeminiReason = `${geminiRes.reason}; ${secondaryRes.reason}`;
        }
      }
    }

    if (geminiRes.kind === "ok") {
      const d = geminiRes.data;
      const detected: AttractionId | "unknown" =
        d.detectedAttractionId === "sqp-express" ||
        d.detectedAttractionId === "adventure-ropes" ||
        d.detectedAttractionId === "wall-climbing"
          ? d.detectedAttractionId
          : "unknown";
      const totalQty =
        typeof d.totalQuantity === "number" && d.totalQuantity > 0
          ? Math.round(d.totalQuantity)
          : (typeof d.adultCount === "number" ? d.adultCount : 0) +
            (typeof d.childCount === "number" ? d.childCount : 0);

      return validateExtractedReceiptForRide({
        engine: "gemini-vision",
        expectedAttractionId: input.expectedAttractionId,
        readable: Boolean(d.readable),
        unreadableReason: d.unreadableReason ?? undefined,
        detectedAttractionId: detected,
        kiosk: d.kiosk ?? undefined,
        orderNumber: d.orderNumber ?? undefined,
        orderRef: d.orderRef ?? undefined,
        timestamp: d.timestamp ?? undefined,
        adultCount:
          typeof d.adultCount === "number" ? Math.max(0, d.adultCount) : undefined,
        childCount:
          typeof d.childCount === "number" ? Math.max(0, d.childCount) : undefined,
        totalQuantity: totalQty > 0 ? totalQty : undefined,
        totalAmount: d.totalAmount ?? undefined,
        confidence: typeof d.confidence === "number" ? d.confidence : 0.85,
      });
    }

    const backupProvider = resolveBackupOcrProvider();
    if (backupProvider === "paddleocr") {
      const paddleRes = await callPaddleOcrBackup(validated.image);
      if (paddleRes.kind === "ok") {
        return validateParsedReceiptTextForRide({
          engine: "paddle-ocr",
          expectedAttractionId: input.expectedAttractionId,
          rawText: paddleRes.rawText,
          confidence: paddleRes.confidence,
        });
      }
      return {
        ok: false,
        engine: "tesseract-local",
        fallbackToLocalOcr: true,
        errorReason: `${combinedGeminiReason}; ${paddleRes.reason}`,
        detectedAttractionId: "unknown",
        confidence: 0,
      };
    }

    if (backupProvider === "tesseract") {
      return {
        ok: false,
        engine: "tesseract-local",
        fallbackToLocalOcr: true,
        errorReason: combinedGeminiReason,
        detectedAttractionId: "unknown",
        confidence: 0,
      };
    }

    return {
      ok: false,
      engine: "unreadable",
      errorCode: "UNREADABLE",
      errorReason: `Gemini OCR gagal (${combinedGeminiReason}) dan fallback OCR dinonaktifkan. Silakan foto ulang atau gunakan Input Manual.`,
      detectedAttractionId: "unknown",
      confidence: 0,
    };
  }

  return {
    ok: false,
    engine: "unreadable",
    errorCode: "UNREADABLE",
    errorReason: "Tidak ada gambar atau teks struk yang dikirimkan.",
    detectedAttractionId: "unknown",
    confidence: 0,
  };
}
