import { prisma } from "./prisma.js";
import { computeSameDayExpiryWib, getWibParts } from "./workerRules.js";

export const PARK_SETTINGS_ROW_ID = "__park-settings__";
export const PARK_WEATHER_ROW_ID = "__park-weather__";
export const PARK_SHIFT_POLICY_ROW_ID = "__park-shift-policy__";
export const PARK_STAFF_HEARTBEATS_ROW_ID = "__staff-heartbeats__";
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export const RAIN_WARNING_ID =
  "Wahana Adventure Ropes tidak beroperasi saat hujan demi keamanan saat bermain.";
export const RAIN_WARNING_EN =
  "Adventure Ropes does not operate during rain for your safety while playing.";

export interface ParkTicketingSettings {
  timeBasedTicketingEnabled: boolean;
  updatedAt: string;
  updatedByStaffId: string | null;
}

export interface ParkWeatherSettings {
  adventureRopesRainSuspended: boolean;
  rainWarningMessageId: string;
  rainWarningMessageEn: string;
  updatedAt: string;
  updatedByStaffId: string | null;
}

export function getDefaultTimeBasedEnabled(): boolean {
  const raw = (process.env.ENFORCE_TIME_BASED_TICKETING || "")
    .trim()
    .toLowerCase();
  return raw !== "false" && raw !== "0";
}

let cachedTimeBasedTicketingEnabled: boolean = getDefaultTimeBasedEnabled();

/**
 * Synchronous read of the latest cached time-based ticketing policy flag.
 * Hydrated from PostgreSQL at API startup and on every settings read/write.
 */
export function isTimeBasedTicketingEnabledSync(): boolean {
  return cachedTimeBasedTicketingEnabled;
}

/**
 * Reads the park-wide ticketing time-cutoff policy from PostgreSQL
 * (stored in RideOperationalConfig singleton row `__park-settings__`).
 */
export async function getParkTicketingSettings(): Promise<ParkTicketingSettings> {
  try {
    const row = await prisma.rideOperationalConfig.findUnique({
      where: { id: PARK_SETTINGS_ROW_ID },
    });

    if (!row) {
      cachedTimeBasedTicketingEnabled = getDefaultTimeBasedEnabled();
      return {
        timeBasedTicketingEnabled: cachedTimeBasedTicketingEnabled,
        updatedAt: new Date().toISOString(),
        updatedByStaffId: null,
      };
    }

    const enabled = row.operationalStatus !== "UNRESTRICTED";
    cachedTimeBasedTicketingEnabled = enabled;
    return {
      timeBasedTicketingEnabled: enabled,
      updatedAt: row.updatedAt.toISOString(),
      updatedByStaffId: row.updatedByStaffId ?? null,
    };
  } catch {
    return {
      timeBasedTicketingEnabled: cachedTimeBasedTicketingEnabled,
      updatedAt: new Date().toISOString(),
      updatedByStaffId: null,
    };
  }
}

/**
 * Updates the park-wide time-based ticketing policy in PostgreSQL and
 * records an audit entry in WorkerActivityLog.
 */
export async function setTimeBasedTicketingEnabled(
  enabled: boolean,
  staffAccountId?: string | null
): Promise<ParkTicketingSettings> {
  const operationalStatus = enabled ? "TIME_BASED" : "UNRESTRICTED";

  const row = await prisma.rideOperationalConfig.upsert({
    where: { id: PARK_SETTINGS_ROW_ID },
    update: {
      operationalStatus,
      updatedByStaffId: staffAccountId ?? null,
    },
    create: {
      id: PARK_SETTINGS_ROW_ID,
      displayName: "Park Ticketing Policy",
      operationalStatus,
      activeBatchCode: "POLICY",
      updatedByStaffId: staffAccountId ?? null,
    },
  });

  cachedTimeBasedTicketingEnabled = enabled;

  await prisma.workerActivityLog
    .create({
      data: {
        attractionId: "sqp-express",
        staffAccountId: staffAccountId ?? null,
        category: "QUEUE_STATUS",
        referenceCode: "POLICY-TIME",
        summary: enabled
          ? "Kebijakan penambahan tiket berbasis jam operasional (08:00-17:00/18:00 WIB) DIAKTIFKAN"
          : "Mode prototipe Bebas Jam (24 jam) DIAKTIFKAN — penambahan tiket tidak dibatasi jam tutup",
        statusBadge: enabled ? "TIME_BASED" : "24H_OPEN",
        metadataJson: JSON.stringify({
          timeBasedTicketingEnabled: enabled,
          updatedByStaffId: staffAccountId ?? null,
        }),
      },
    })
    .catch(() => undefined);

  return {
    timeBasedTicketingEnabled: enabled,
    updatedAt: row.updatedAt.toISOString(),
    updatedByStaffId: row.updatedByStaffId ?? null,
  };
}

let cachedAdventureRopesRainSuspended = false;

/**
 * Synchronous read of the latest cached Adventure Ropes rain suspension flag.
 */
export function isAdventureRopesRainSuspendedSync(): boolean {
  return cachedAdventureRopesRainSuspended;
}

/**
 * Reads the Adventure Ropes rain safety status from PostgreSQL
 * (stored in RideOperationalConfig singleton row `__park-weather__`).
 */
export async function getParkWeatherSettings(): Promise<ParkWeatherSettings> {
  try {
    const row = await prisma.rideOperationalConfig.findUnique({
      where: { id: PARK_WEATHER_ROW_ID },
    });

    if (!row) {
      cachedAdventureRopesRainSuspended = false;
      return {
        adventureRopesRainSuspended: false,
        rainWarningMessageId: RAIN_WARNING_ID,
        rainWarningMessageEn: RAIN_WARNING_EN,
        updatedAt: new Date().toISOString(),
        updatedByStaffId: null,
      };
    }

    const isRaining = row.operationalStatus === "RAINING";
    cachedAdventureRopesRainSuspended = isRaining;
    return {
      adventureRopesRainSuspended: isRaining,
      rainWarningMessageId: RAIN_WARNING_ID,
      rainWarningMessageEn: RAIN_WARNING_EN,
      updatedAt: row.updatedAt.toISOString(),
      updatedByStaffId: row.updatedByStaffId ?? null,
    };
  } catch {
    return {
      adventureRopesRainSuspended: cachedAdventureRopesRainSuspended,
      rainWarningMessageId: RAIN_WARNING_ID,
      rainWarningMessageEn: RAIN_WARNING_EN,
      updatedAt: new Date().toISOString(),
      updatedByStaffId: null,
    };
  }
}

/**
 * Updates the Adventure Ropes rain safety status in PostgreSQL and
 * records an audit entry in WorkerActivityLog.
 */
export async function setAdventureRopesRainSuspended(
  isRaining: boolean,
  staffAccountId?: string | null
): Promise<ParkWeatherSettings> {
  const operationalStatus = isRaining ? "RAINING" : "CLEAR";

  const row = await prisma.rideOperationalConfig.upsert({
    where: { id: PARK_WEATHER_ROW_ID },
    update: {
      operationalStatus,
      updatedByStaffId: staffAccountId ?? null,
    },
    create: {
      id: PARK_WEATHER_ROW_ID,
      displayName: "Park Weather Policy",
      operationalStatus,
      activeBatchCode: "WEATHER",
      updatedByStaffId: staffAccountId ?? null,
    },
  });

  cachedAdventureRopesRainSuspended = isRaining;

  await prisma.workerActivityLog
    .create({
      data: {
        attractionId: "adventure-ropes",
        staffAccountId: staffAccountId ?? null,
        category: "QUEUE_STATUS",
        referenceCode: "WEATHER-RAIN",
        summary: isRaining
          ? "Mode Hujan AKTIF: Wahana Adventure Ropes tidak beroperasi saat hujan demi keamanan saat bermain."
          : "Cuaca Cerah: Wahana Adventure Ropes kembali beroperasi normal.",
        statusBadge: isRaining ? "HUJAN" : "CERAH",
        metadataJson: JSON.stringify({
          adventureRopesRainSuspended: isRaining,
          updatedByStaffId: staffAccountId ?? null,
        }),
      },
    })
    .catch(() => undefined);

  return {
    adventureRopesRainSuspended: isRaining,
    rainWarningMessageId: RAIN_WARNING_ID,
    rainWarningMessageEn: RAIN_WARNING_EN,
    updatedAt: row.updatedAt.toISOString(),
    updatedByStaffId: row.updatedByStaffId ?? null,
  };
}

export interface ParkShiftPolicySettings {
  autoClockOutEnabled: boolean;
  idleTimeoutMinutes: number;
  shiftCutoffTimesWib: string[];
  enforceParkCloseCutoff: boolean;
  updatedAt: string;
  updatedByStaffId: string | null;
}

const DEFAULT_SHIFT_POLICY: Omit<ParkShiftPolicySettings, "updatedAt" | "updatedByStaffId"> = {
  autoClockOutEnabled: true,
  idleTimeoutMinutes: 60,
  shiftCutoffTimesWib: [],
  enforceParkCloseCutoff: true,
};

export function normalizeShiftCutoffTimes(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const valid = new Set<string>();
  for (const item of list) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    const m = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
    if (!m) continue;
    const hh = Number.parseInt(m[1]!, 10);
    const mm = Number.parseInt(m[2]!, 10);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) continue;
    valid.add(`${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`);
  }
  return Array.from(valid).sort();
}

export async function getParkShiftPolicySettings(): Promise<ParkShiftPolicySettings> {
  try {
    const row = await prisma.rideOperationalConfig.findUnique({
      where: { id: PARK_SHIFT_POLICY_ROW_ID },
    });
    if (!row) {
      return {
        ...DEFAULT_SHIFT_POLICY,
        updatedAt: new Date(0).toISOString(),
        updatedByStaffId: null,
      };
    }
    const parsed = JSON.parse(row.displayName) as Partial<ParkShiftPolicySettings>;
    const idleRaw = Number(parsed.idleTimeoutMinutes);
    const idleTimeoutMinutes =
      Number.isFinite(idleRaw) && idleRaw >= 5 && idleRaw <= 480
        ? Math.round(idleRaw)
        : DEFAULT_SHIFT_POLICY.idleTimeoutMinutes;
    return {
      autoClockOutEnabled:
        typeof parsed.autoClockOutEnabled === "boolean"
          ? parsed.autoClockOutEnabled
          : DEFAULT_SHIFT_POLICY.autoClockOutEnabled,
      idleTimeoutMinutes,
      shiftCutoffTimesWib: normalizeShiftCutoffTimes(parsed.shiftCutoffTimesWib),
      enforceParkCloseCutoff:
        typeof parsed.enforceParkCloseCutoff === "boolean"
          ? parsed.enforceParkCloseCutoff
          : DEFAULT_SHIFT_POLICY.enforceParkCloseCutoff,
      updatedAt: row.updatedAt.toISOString(),
      updatedByStaffId: row.updatedByStaffId ?? null,
    };
  } catch {
    return {
      ...DEFAULT_SHIFT_POLICY,
      updatedAt: new Date(0).toISOString(),
      updatedByStaffId: null,
    };
  }
}

export async function setParkShiftPolicySettings(
  input: {
    autoClockOutEnabled?: boolean | undefined;
    idleTimeoutMinutes?: number | undefined;
    shiftCutoffTimesWib?: string[] | string | undefined;
    enforceParkCloseCutoff?: boolean | undefined;
  },
  staffAccountId?: string | null
): Promise<ParkShiftPolicySettings> {
  const current = await getParkShiftPolicySettings();
  const rawIdle =
    input.idleTimeoutMinutes !== undefined
      ? Number(input.idleTimeoutMinutes)
      : current.idleTimeoutMinutes;
  const idleTimeoutMinutes = Number.isFinite(rawIdle)
    ? Math.max(5, Math.min(480, Math.round(rawIdle)))
    : current.idleTimeoutMinutes;

  const nextPayload = {
    autoClockOutEnabled:
      typeof input.autoClockOutEnabled === "boolean"
        ? input.autoClockOutEnabled
        : current.autoClockOutEnabled,
    idleTimeoutMinutes,
    shiftCutoffTimesWib:
      input.shiftCutoffTimesWib !== undefined
        ? normalizeShiftCutoffTimes(input.shiftCutoffTimesWib)
        : current.shiftCutoffTimesWib,
    enforceParkCloseCutoff:
      typeof input.enforceParkCloseCutoff === "boolean"
        ? input.enforceParkCloseCutoff
        : current.enforceParkCloseCutoff,
  };

  const row = await prisma.rideOperationalConfig.upsert({
    where: { id: PARK_SHIFT_POLICY_ROW_ID },
    update: {
      displayName: JSON.stringify(nextPayload),
      operationalStatus: "SHIFT_POLICY",
      updatedByStaffId: staffAccountId ?? null,
    },
    create: {
      id: PARK_SHIFT_POLICY_ROW_ID,
      displayName: JSON.stringify(nextPayload),
      operationalStatus: "SHIFT_POLICY",
      activeBatchCode: "SHIFT",
      updatedByStaffId: staffAccountId ?? null,
    },
  });

  await prisma.workerActivityLog
    .create({
      data: {
        attractionId: "sqp-express",
        staffAccountId: staffAccountId ?? null,
        category: "QUEUE_STATUS",
        referenceCode: "SHIFT-POLICY",
        summary: `Kebijakan auto clock-out diperbarui: ${nextPayload.autoClockOutEnabled ? "AKTIF" : "NONAKTIF"} · idle ${nextPayload.idleTimeoutMinutes} mnt · cutoff ${nextPayload.shiftCutoffTimesWib.join(", ") || "tidak diatur"}`,
        statusBadge: nextPayload.autoClockOutEnabled ? "ACTIVE" : "OFF",
      },
    })
    .catch(() => undefined);

  return {
    ...nextPayload,
    updatedAt: row.updatedAt.toISOString(),
    updatedByStaffId: row.updatedByStaffId ?? null,
  };
}

const staffHeartbeatCache = new Map<string, number>();
let staffHeartbeatsHydrated = false;
let lastHeartbeatPersistAt = 0;

async function ensureHeartbeatsHydrated(): Promise<void> {
  if (staffHeartbeatsHydrated) return;
  staffHeartbeatsHydrated = true;
  try {
    const row = await prisma.rideOperationalConfig.findUnique({
      where: { id: PARK_STAFF_HEARTBEATS_ROW_ID },
    });
    if (!row) return;
    const parsed = JSON.parse(row.displayName) as Record<string, number>;
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [sid, ts] of Object.entries(parsed)) {
      if (typeof ts === "number" && ts >= cutoff) {
        staffHeartbeatCache.set(sid, ts);
      }
    }
  } catch {
    // Ignore hydration error
  }
}

async function persistHeartbeatsIfNeeded(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastHeartbeatPersistAt < 30_000) return;
  lastHeartbeatPersistAt = now;
  const cutoff = now - 24 * 60 * 60 * 1000;
  const payloadObj: Record<string, number> = {};
  for (const [sid, ts] of staffHeartbeatCache.entries()) {
    if (ts >= cutoff) {
      payloadObj[sid] = ts;
    } else {
      staffHeartbeatCache.delete(sid);
    }
  }
  try {
    await prisma.rideOperationalConfig.upsert({
      where: { id: PARK_STAFF_HEARTBEATS_ROW_ID },
      update: {
        displayName: JSON.stringify(payloadObj),
        operationalStatus: "HEARTBEATS",
      },
      create: {
        id: PARK_STAFF_HEARTBEATS_ROW_ID,
        displayName: JSON.stringify(payloadObj),
        operationalStatus: "HEARTBEATS",
        activeBatchCode: "HB",
      },
    });
  } catch {
    // Non-fatal persistence failure
  }
}

export async function recordStaffSessionInteraction(
  sessionId: string,
  now: Date = new Date()
): Promise<void> {
  if (!sessionId) return;
  await ensureHeartbeatsHydrated();
  const prev = staffHeartbeatCache.get(sessionId) ?? 0;
  const nowMs = now.getTime();
  staffHeartbeatCache.set(sessionId, nowMs);
  if (nowMs - prev >= 30_000) {
    await persistHeartbeatsIfNeeded(false);
  }
}

export async function getStaffSessionLastInteraction(
  sessionId: string,
  fallbackDate: Date
): Promise<number> {
  await ensureHeartbeatsHydrated();
  return staffHeartbeatCache.get(sessionId) ?? fallbackDate.getTime();
}

export async function clearStaffSessionInteraction(
  sessionId: string
): Promise<void> {
  if (!sessionId) return;
  await ensureHeartbeatsHydrated();
  if (staffHeartbeatCache.delete(sessionId)) {
    await persistHeartbeatsIfNeeded(true);
  }
}

export interface StaffShiftExpiryEvaluation {
  expired: boolean;
  reason: "IDLE" | "SHIFT_CUTOFF" | "PARK_CLOSE" | null;
  secondsRemaining: number | null;
  nextCutoffLabelWib?: string | undefined;
}

function formatWibClockFromUtcMs(utcMs: number): string {
  const p = getWibParts(new Date(utcMs));
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")} WIB`;
}

export function evaluateStaffSessionShiftExpiry(input: {
  sessionCreatedAt: Date;
  lastInteractionMs: number;
  now?: Date | undefined;
  policy: ParkShiftPolicySettings;
  timeBasedTicketingEnabled: boolean;
}): StaffShiftExpiryEvaluation {
  const nowMs = (input.now ?? new Date()).getTime();
  if (!input.policy.autoClockOutEnabled) {
    return { expired: false, reason: null, secondsRemaining: null };
  }

  const candidates: Array<{
    deadlineMs: number;
    reason: "IDLE" | "SHIFT_CUTOFF" | "PARK_CLOSE";
    label?: string | undefined;
  }> = [];

  const idleDeadlineMs =
    input.lastInteractionMs + input.policy.idleTimeoutMinutes * 60_000;
  candidates.push({
    deadlineMs: idleDeadlineMs,
    reason: "IDLE",
    label: formatWibClockFromUtcMs(idleDeadlineMs),
  });

  // Shift cutoffs strictly after sessionCreatedAt + 60s grace
  if (input.policy.shiftCutoffTimesWib.length > 0) {
    const startParts = getWibParts(input.sessionCreatedAt);
    const minCutoffMs = input.sessionCreatedAt.getTime() + 60_000;
    let earliestCutoffMs: number | null = null;
    let earliestLabel: string | undefined;

    for (const dayOffset of [0, 1]) {
      for (const hhmm of input.policy.shiftCutoffTimesWib) {
        const [hhStr, mmStr] = hhmm.split(":");
        const hh = Number.parseInt(hhStr ?? "", 10);
        const mm = Number.parseInt(mmStr ?? "", 10);
        if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
        const cutoffUtcMs =
          Date.UTC(
            startParts.year,
            startParts.month,
            startParts.dayOfMonth + dayOffset,
            hh,
            mm,
            0,
            0
          ) - WIB_OFFSET_MS;
        if (cutoffUtcMs > minCutoffMs) {
          if (earliestCutoffMs === null || cutoffUtcMs < earliestCutoffMs) {
            earliestCutoffMs = cutoffUtcMs;
            earliestLabel = `${hhmm} WIB`;
          }
        }
      }
    }

    if (earliestCutoffMs !== null) {
      candidates.push({
        deadlineMs: earliestCutoffMs,
        reason: "SHIFT_CUTOFF",
        label: earliestLabel,
      });
    }
  }

  if (input.policy.enforceParkCloseCutoff && input.timeBasedTicketingEnabled) {
    const parkCloseMs = computeSameDayExpiryWib(input.sessionCreatedAt).getTime();
    if (input.sessionCreatedAt.getTime() < parkCloseMs) {
      candidates.push({
        deadlineMs: parkCloseMs,
        reason: "PARK_CLOSE",
        label: formatWibClockFromUtcMs(parkCloseMs),
      });
    }
  }

  candidates.sort((a, b) => a.deadlineMs - b.deadlineMs);
  const nearest = candidates[0];
  if (!nearest) {
    return { expired: false, reason: null, secondsRemaining: null };
  }
  const remainingSec = Math.round((nearest.deadlineMs - nowMs) / 1000);
  if (remainingSec <= 0) {
    return {
      expired: true,
      reason: nearest.reason,
      secondsRemaining: 0,
      nextCutoffLabelWib: nearest.label,
    };
  }
  return {
    expired: false,
    reason: nearest.reason,
    secondsRemaining: remainingSec,
    nextCutoffLabelWib: nearest.label,
  };
}
