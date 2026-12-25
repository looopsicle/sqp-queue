import crypto from "node:crypto";
import {
  AdventureRopesStationQueueId,
  AdventureRopesSubId,
  AttractionId,
  QueueStationId,
  WorkerQrAttractionId,
} from "../data/dbTypes.js";
import { isTimeBasedTicketingEnabledSync } from "./parkSettingsService.js";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface WibDateParts {
  year: number;
  month: number; // 0-indexed (0..11)
  dayOfMonth: number;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  hour: number;
  minute: number;
  second: number;
  isWeekend: boolean;
  parkCloseHour: number;
}

export interface RideMetadataInfo {
  id: AttractionId;
  displayName: string;
  badgeLabel: string;
  activityName: string;
  canIssueQr: boolean;
  batchPrefix: string;
  shortHours: string;
}

export const RIDE_METADATA: Record<AttractionId, RideMetadataInfo> = {
  "sqp-express": {
    id: "sqp-express",
    displayName: "SQP Express",
    badgeLabel: "SQP Express",
    activityName: "SQP Express",
    canIssueQr: true,
    batchPrefix: "B",
    shortHours: "Weekdays 08:00-17:00 WIB · Weekends 08:00-18:00 WIB",
  },
  "adventure-ropes": {
    id: "adventure-ropes",
    displayName: "Adventure Rope",
    badgeLabel: "Adventure Rope • Roll Glider",
    activityName: "Roll Glider",
    canIssueQr: true,
    batchPrefix: "R",
    shortHours: "Weekdays 08:00-17:00 WIB · Weekends 08:00-18:00 WIB",
  },
  "wall-climbing": {
    id: "wall-climbing",
    displayName: "Wall Climbing",
    badgeLabel: "Wall Climbing • Free Pass",
    activityName: "Wall Climbing",
    canIssueQr: false,
    batchPrefix: "A",
    shortHours: "Weekdays 08:00-17:00 WIB · Weekends 08:00-18:00 WIB",
  },
};

export function isValidAttractionId(value: string): value is AttractionId {
  return (
    value === "sqp-express" ||
    value === "adventure-ropes" ||
    value === "wall-climbing"
  );
}

export const ROPES_SUB_ACTIVITIES: readonly AdventureRopesSubId[] = [
  "kiddy-rope",
  "rope-course",
  "roll-glider",
];

export const ROPES_STATION_QUERY_IDS: readonly string[] = [
  "adventure-ropes",
  "adventure-ropes:kiddy-rope",
  "adventure-ropes:rope-course",
  "adventure-ropes:roll-glider",
];

export interface StationQueueMetadata {
  stationId: QueueStationId;
  parentAttractionId: AttractionId;
  subActivityId: AdventureRopesSubId | null;
  displayName: string;
  shortLabel: string;
  batchPrefix: string;
}

export const STATION_QUEUE_META: Record<QueueStationId, StationQueueMetadata> = {
  "sqp-express": {
    stationId: "sqp-express",
    parentAttractionId: "sqp-express",
    subActivityId: null,
    displayName: "SQP Express",
    shortLabel: "SQP Express",
    batchPrefix: "B",
  },
  "wall-climbing": {
    stationId: "wall-climbing",
    parentAttractionId: "wall-climbing",
    subActivityId: null,
    displayName: "Wall Climbing",
    shortLabel: "Wall Climbing",
    batchPrefix: "A",
  },
  "adventure-ropes": {
    stationId: "adventure-ropes:roll-glider",
    parentAttractionId: "adventure-ropes",
    subActivityId: "roll-glider",
    displayName: "Adventure Ropes — Roll Glider",
    shortLabel: "Roll Glider",
    batchPrefix: "RG",
  },
  "adventure-ropes:kiddy-rope": {
    stationId: "adventure-ropes:kiddy-rope",
    parentAttractionId: "adventure-ropes",
    subActivityId: "kiddy-rope",
    displayName: "Adventure Ropes — Kiddy Rope",
    shortLabel: "Kiddy Rope",
    batchPrefix: "KR",
  },
  "adventure-ropes:rope-course": {
    stationId: "adventure-ropes:rope-course",
    parentAttractionId: "adventure-ropes",
    subActivityId: "rope-course",
    displayName: "Adventure Ropes — Rope Course",
    shortLabel: "Rope Course",
    batchPrefix: "RC",
  },
  "adventure-ropes:roll-glider": {
    stationId: "adventure-ropes:roll-glider",
    parentAttractionId: "adventure-ropes",
    subActivityId: "roll-glider",
    displayName: "Adventure Ropes — Roll Glider",
    shortLabel: "Roll Glider",
    batchPrefix: "RG",
  },
};

export function isValidRopesSubActivityId(
  value: unknown
): value is AdventureRopesSubId {
  return (
    value === "kiddy-rope" ||
    value === "rope-course" ||
    value === "roll-glider"
  );
}

export function toRopesStationQueueId(
  subId: AdventureRopesSubId
): AdventureRopesStationQueueId {
  return `adventure-ropes:${subId}`;
}

export function parseStationQueueId(stationId: string): StationQueueMetadata {
  if (stationId in STATION_QUEUE_META) {
    return STATION_QUEUE_META[stationId as QueueStationId];
  }
  return STATION_QUEUE_META["sqp-express"];
}

export function isValidQueueStationForRide(
  stationId: string,
  rideId: AttractionId
): boolean {
  const parsed = parseStationQueueId(stationId);
  return parsed.parentAttractionId === rideId;
}

export function getStationQueryFilterIds(
  parentAttractionId: AttractionId,
  subActivityId?: AdventureRopesSubId | undefined
): string[] {
  if (parentAttractionId !== "adventure-ropes") {
    return [parentAttractionId];
  }
  const sub = subActivityId ?? "roll-glider";
  if (sub === "roll-glider") {
    return ["adventure-ropes:roll-glider", "adventure-ropes"];
  }
  return [toRopesStationQueueId(sub)];
}

export function computeEligibleRopesCourses(input: {
  adultCount: number;
  childCount: number;
  activityName?: string | null | undefined;
}): AdventureRopesSubId[] {
  if (input.activityName === "Roll Glider Only") {
    return ["roll-glider"];
  }
  const courses: AdventureRopesSubId[] = [];
  if (input.childCount > 0 || input.adultCount <= 0) {
    courses.push("kiddy-rope");
  }
  courses.push("rope-course");
  courses.push("roll-glider");
  return courses;
}

export function isQrCapableAttraction(
  value: string
): value is WorkerQrAttractionId {
  return value === "sqp-express" || value === "adventure-ropes";
}

/**
 * Extracts calendar and wall-clock components in Asia/Jakarta (UTC+7).
 */
export function getWibParts(now: Date = new Date()): WibDateParts {
  const shifted = new Date(now.getTime() + WIB_OFFSET_MS);
  const dayOfWeek = shifted.getUTCDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    dayOfMonth: shifted.getUTCDate(),
    dayOfWeek,
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    isWeekend,
    parkCloseHour: isWeekend ? 18 : 17,
  };
}

/**
 * Computes the strict same-day park close timestamp in UTC for the given WIB date
 * (Weekday 17:00 WIB, Weekend 18:00 WIB — zero evening grace period).
 */
export function computeSameDayExpiryWib(now: Date = new Date()): Date {
  const p = getWibParts(now);
  const utcMs =
    Date.UTC(p.year, p.month, p.dayOfMonth, p.parkCloseHour, 0, 0, 0) -
    WIB_OFFSET_MS;
  return new Date(utcMs);
}

export function formatParkCloseLabelWib(now: Date = new Date()): string {
  const p = getWibParts(now);
  return p.isWeekend ? "18:00 WIB (Weekend)" : "17:00 WIB (Weekday)";
}

export function isPastParkCloseWib(now: Date = new Date()): boolean {
  return now.getTime() >= computeSameDayExpiryWib(now).getTime();
}

export function isQrExpired(
  expiresAt: Date | string | null | undefined,
  createdAt?: Date | string | null,
  now: Date = new Date()
): boolean {
  if (!isTimeBasedTicketingEnabledSync()) {
    return false;
  }
  if (expiresAt) {
    const exp = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
    return now.getTime() >= exp.getTime();
  }
  if (createdAt) {
    const created =
      createdAt instanceof Date ? createdAt : new Date(createdAt);
    return now.getTime() >= computeSameDayExpiryWib(created).getTime();
  }
  return isPastParkCloseWib(now);
}

export function formatTodayDateLineWib(now: Date = new Date()): string {
  const p = getWibParts(now);
  const dd = String(p.dayOfMonth).padStart(2, "0");
  const months = [
    "jan",
    "feb",
    "mar",
    "apr",
    "may",
    "jun",
    "jul",
    "aug",
    "sep",
    "oct",
    "nov",
    "dec",
  ];
  const m = months[p.month] || "nov";
  return `valid on ${dd} ${m} ${p.year}`;
}

export function formatShortUsedDateWib(now: Date = new Date()): string {
  const p = getWibParts(now);
  const dd = String(p.dayOfMonth).padStart(2, "0");
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const m = months[p.month] || "Nov";
  return `${dd} ${m} ${p.year}`;
}

export function formatTimeDotWib(now: Date = new Date()): string {
  const p = getWibParts(now);
  return `${String(p.hour).padStart(2, "0")}.${String(p.minute).padStart(
    2,
    "0"
  )}`;
}

export function formatTimeColonWib(now: Date = new Date()): string {
  const p = getWibParts(now);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(
    2,
    "0"
  )}`;
}

/**
 * Returns the WIB calendar day key ("YYYY-MM-DD") for daily counter rollovers.
 */
export function getWibDateKey(now: Date = new Date()): string {
  const p = getWibParts(now);
  const mm = String(p.month + 1).padStart(2, "0");
  const dd = String(p.dayOfMonth).padStart(2, "0");
  return `${p.year}-${mm}-${dd}`;
}

/**
 * Formats SQP Express batch ticket numbers as B{batch}N{seq} (e.g. B1N01, B2N10).
 */
export function formatQueueCodeFromBatch(
  batchNumber: number,
  ticketSeq: number
): string {
  const safeBatch = Math.max(1, Math.floor(batchNumber));
  const safeSeq = Math.max(1, Math.floor(ticketSeq));
  return `B${safeBatch}N${String(safeSeq).padStart(2, "0")}`;
}

/**
 * Parses SQP Express B{batch}N{seq} codes (returns null for KR-/RC-/RG-/A- formats).
 */
export function parseBatchTicketNumber(
  ticketNumber: string
): { batch: number; seq: number } | null {
  const match = ticketNumber.trim().match(/^B(\d+)N(\d+)$/i);
  if (!match?.[1] || !match[2]) return null;
  const batch = parseInt(match[1], 10);
  const seq = parseInt(match[2], 10);
  if (!Number.isFinite(batch) || !Number.isFinite(seq)) return null;
  return { batch, seq };
}

/**
 * Computes the estimated boarding wall-clock time ("HH:mm") in WIB.
 */
export function computeEstimatedBoardingClockWib(
  waitMinutes: number,
  now: Date = new Date()
): string {
  const safeMinutes = Number.isFinite(waitMinutes) ? Math.max(0, waitMinutes) : 0;
  return formatTimeColonWib(new Date(now.getTime() + safeMinutes * 60 * 1000));
}

export function getWibDayBoundsUtc(dateStr?: string): {
  start: Date;
  end: Date;
} {
  let year: number;
  let month: number;
  let day: number;

  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split("-").map((n) => parseInt(n, 10));
    year = y!;
    month = m! - 1;
    day = d!;
  } else {
    const p = getWibParts(new Date());
    year = p.year;
    month = p.month;
    day = p.dayOfMonth;
  }

  const startMs = Date.UTC(year, month, day, 0, 0, 0, 0) - WIB_OFFSET_MS;
  const endMs = startMs + 24 * 60 * 60 * 1000;
  return { start: new Date(startMs), end: new Date(endMs) };
}

export type WorkerCapMode = "per-ride" | "flat-group";

function parsePositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Resolves the active max participant cap per POS receipt, supporting both:
 * - Option 1 (`per-ride`, default): 10 SQP Express / 6 Roll Glider
 * - Option 4 (`flat-group`): 20 across both QR rides
 */
export function resolveParticipantCapConfig(
  attractionId: AttractionId,
  override?: {
    capModeOverride?: string | null;
    maxParticipantsCap?: number | null;
  }
): {
  capMode: WorkerCapMode;
  maxParticipantsCap: number;
} {
  const rawMode =
    override?.capModeOverride?.trim() ||
    process.env.WORKER_CAP_MODE?.trim() ||
    "per-ride";
  const capMode: WorkerCapMode =
    rawMode === "flat-group" ? "flat-group" : "per-ride";

  if (
    override?.maxParticipantsCap &&
    Number.isFinite(override.maxParticipantsCap) &&
    override.maxParticipantsCap > 0
  ) {
    return {
      capMode,
      maxParticipantsCap: override.maxParticipantsCap,
    };
  }

  if (capMode === "flat-group") {
    return {
      capMode,
      maxParticipantsCap: parsePositiveIntEnv("MAX_PARTICIPANTS_GROUP_CAP", 20),
    };
  }

  if (attractionId === "sqp-express") {
    return {
      capMode,
      maxParticipantsCap: parsePositiveIntEnv(
        "MAX_PARTICIPANTS_SQP_EXPRESS",
        10
      ),
    };
  }
  if (attractionId === "adventure-ropes") {
    return {
      capMode,
      maxParticipantsCap: parsePositiveIntEnv("MAX_PARTICIPANTS_ROLL_GLIDER", 6),
    };
  }

  return { capMode, maxParticipantsCap: 0 };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash.startsWith("scrypt$")) {
    return password === storedHash;
  }
  const parts = storedHash.split("$");
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}
