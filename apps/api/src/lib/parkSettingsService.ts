import { prisma } from "./prisma.js";

export const PARK_SETTINGS_ROW_ID = "__park-settings__";
export const PARK_WEATHER_ROW_ID = "__park-weather__";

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
