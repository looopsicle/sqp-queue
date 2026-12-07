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

async function callGeminiVisionReceiptOcr(
  imageDataUrl: string,
  expectedAttractionId: WorkerQrAttractionId
): Promise<
  | { kind: "ok"; data: GeminiExtractedSchema }
  | { kind: "fallback"; reason: string }
> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return { kind: "fallback", reason: "GEMINI_API_KEY not configured" };
  }

  const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match || !match[1] || !match[2]) {
    return { kind: "fallback", reason: "Invalid image data URL" };
  }

  const mimeType = match[1];
  const base64Data = match[2];

  const prompt = [
    "You are inspecting a thermal POS ticket receipt for Scientia Square Park (SQP).",
    `The staff portal currently expects ride: ${expectedAttractionId}.`,
    "Extract ONLY facts directly visible in the image. NEVER fabricate, guess, or default missing values.",
    "Rules:",
    "1. Set readable=false if blurry, cut off, blank, not a SQP receipt, or missing a legible Order Number/POS Receipt Number or ticket quantity.",
    "2. Classify detectedAttractionId as 'sqp-express' (Mini Train / SQP Express), 'adventure-ropes' (Adventure Rope / Roll Glider), 'wall-climbing', or 'unknown'. Do NOT default unclear rides to sqp-express.",
    "3. Return strictly JSON matching this object shape:",
    '{"readable": boolean, "unreadableReason": string|null, "kiosk": string|null, "detectedAttractionId": "sqp-express"|"adventure-ropes"|"wall-climbing"|"unknown", "orderNumber": string|null, "orderRef": string|null, "timestamp": string|null, "adultCount": number|null, "childCount": number|null, "totalQuantity": number|null, "totalAmount": string|null, "confidence": number}',
  ].join("\n");

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      return {
        kind: "fallback",
        reason: `Gemini HTTP ${response.status}`,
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
    return { kind: "ok", data: parsed };
  } catch (err) {
    return {
      kind: "fallback",
      reason: err instanceof Error ? err.message : "Gemini request error",
    };
  }
}

async function validateExtractedReceiptForRide(params: {
  engine: "gemini-vision" | "tesseract-local";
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

/**
 * Runs Hybrid Receipt OCR for SQP Express or Roll Glider staff:
 * - Tries Gemini Flash Vision first when GEMINI_API_KEY is configured and imageDataUrl is present
 * - Falls back cleanly to strict unbiased local Tesseract OCR parsing
 */
export async function analyzeWorkerReceiptOcr(input: {
  expectedAttractionId: WorkerQrAttractionId;
  imageDataUrl?: string | undefined;
  clientOcrText?: string | undefined;
  clientConfidence?: number | undefined;
}): Promise<WorkerOcrResult> {
  // If client already ran local Tesseract fallback text and sent it for server validation
  if (typeof input.clientOcrText === "string") {
    const parsed = parseStrictReceiptText(input.clientOcrText);
    const hasCoreFields =
      Boolean(parsed.orderNumber) &&
      typeof parsed.totalQuantity === "number" &&
      parsed.totalQuantity > 0;

    return validateExtractedReceiptForRide({
      engine: "tesseract-local",
      expectedAttractionId: input.expectedAttractionId,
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
        typeof input.clientConfidence === "number"
          ? Math.max(0, Math.min(1, input.clientConfidence))
          : hasCoreFields
          ? 0.72
          : 0,
      rawText: input.clientOcrText,
    });
  }

  // Try Gemini Flash Vision when configured
  if (input.imageDataUrl) {
    const geminiRes = await callGeminiVisionReceiptOcr(
      input.imageDataUrl,
      input.expectedAttractionId
    );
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

    return {
      ok: false,
      engine: "tesseract-local",
      fallbackToLocalOcr: true,
      errorReason: geminiRes.reason,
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
