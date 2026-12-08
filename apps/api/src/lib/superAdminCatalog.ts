import { prisma } from "./prisma.js";

export const PARK_ATTRACTION_CATALOG_ROW_ID = "__park-attraction-catalog__";
export const PARK_VISIT_MODE_ROW_ID = "__park-visit-mode__";
export const DEFAULT_PEAK_BATCH_CAPACITY = 15;
export const DEFAULT_PEAK_BATCH_DURATION_MIN = 60;

export type VisitMode = "OFF_PEAK" | "PEAK";
export type GlobalVisitMode = "PER_RIDE" | "PEAK" | "OFF_PEAK";

export interface ParkVisitModeSettings {
  globalMode: GlobalVisitMode;
  defaultPeakCapacity: number;
  defaultPeakDurationMin: number;
  updatedAt: string;
}

export interface EffectiveRideVisitMode {
  rideVisitMode: VisitMode;
  globalMode: GlobalVisitMode;
  effectiveVisitMode: VisitMode;
  activeBatchCapacity: number;
  activeBatchDurationMin: number;
  peakBatchCapacity: number;
  peakBatchDurationMin: number;
  offPeakBatchCapacity: number;
  offPeakBatchDurationMin: number;
}

export interface AttractionProfileItem {
  id: string;
  name: string;
  category: string;
  location: string;
  capacity: number;
  sessionDurationMin: number;
  openTime: string;
  closeTime: string;
  imageUrl: string;
  isCore: boolean;
  visitMode?: VisitMode | undefined;
  peakBatchCapacity?: number | undefined;
  peakBatchDurationMin?: number | undefined;
}

export const DEFAULT_CORE_ATTRACTIONS: AttractionProfileItem[] = [
  {
    id: "sqp-express",
    name: "SQP Express",
    category: "Mini Train",
    location: "Area Mini Train",
    capacity: 100,
    sessionDurationMin: 10,
    openTime: "08:00",
    closeTime: "18:00",
    imageUrl: "/assets/visitor/sqp-express.png",
    isCore: true,
    visitMode: "OFF_PEAK",
    peakBatchCapacity: DEFAULT_PEAK_BATCH_CAPACITY,
    peakBatchDurationMin: DEFAULT_PEAK_BATCH_DURATION_MIN,
  },
  {
    id: "adventure-ropes",
    name: "Adventure Ropes",
    category: "Rope Course",
    location: "Area Adventure",
    capacity: 100,
    sessionDurationMin: 15,
    openTime: "08:00",
    closeTime: "18:00",
    imageUrl: "/assets/visitor/adventure-ropes.png",
    isCore: true,
    visitMode: "OFF_PEAK",
    peakBatchCapacity: DEFAULT_PEAK_BATCH_CAPACITY,
    peakBatchDurationMin: DEFAULT_PEAK_BATCH_DURATION_MIN,
  },
  {
    id: "wall-climbing",
    name: "Wall Climbing",
    category: "Climbing",
    location: "Area Wall Climbing",
    capacity: 100,
    sessionDurationMin: 8,
    openTime: "08:00",
    closeTime: "18:00",
    imageUrl: "/assets/visitor/wall-climbing.png",
    isCore: true,
    visitMode: "OFF_PEAK",
    peakBatchCapacity: DEFAULT_PEAK_BATCH_CAPACITY,
    peakBatchDurationMin: DEFAULT_PEAK_BATCH_DURATION_MIN,
  },
];

function slugifyAttractionName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || `wahana-${Date.now().toString(36)}`;
}

function normalizeTime(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  return /^\d{2}:\d{2}$/.test(trimmed) ? trimmed : fallback;
}

function parseCatalogJson(raw: string | null | undefined): AttractionProfileItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AttractionProfileItem =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as AttractionProfileItem).id === "string" &&
        typeof (item as AttractionProfileItem).name === "string"
    );
  } catch {
    return [];
  }
}

async function saveCatalog(items: AttractionProfileItem[], staffId?: string) {
  const json = JSON.stringify(items);
  await prisma.rideOperationalConfig.upsert({
    where: { id: PARK_ATTRACTION_CATALOG_ROW_ID },
    update: {
      displayName: json,
      operationalStatus: "CATALOG",
      updatedByStaffId: staffId ?? null,
    },
    create: {
      id: PARK_ATTRACTION_CATALOG_ROW_ID,
      displayName: json,
      operationalStatus: "CATALOG",
      activeBatchCode: "CAT-0",
      nextBatchSeq: 0,
      updatedByStaffId: staffId ?? null,
    },
  });
}

/**
 * Returns the full ordered list of attractions (the 3 core attractions merged
 * with any persisted overrides + any newly added custom attractions).
 */
export async function getAttractionCatalog(): Promise<AttractionProfileItem[]> {
  try {
    const row = await prisma.rideOperationalConfig.findUnique({
      where: { id: PARK_ATTRACTION_CATALOG_ROW_ID },
    });
    const saved = parseCatalogJson(row?.displayName);
    const savedMap = new Map(saved.map((item) => [item.id, item]));

    const mergedCore = DEFAULT_CORE_ATTRACTIONS.map((core) => {
      const override = savedMap.get(core.id);
      if (!override) return core;
      return {
        ...core,
        ...override,
        id: core.id,
        isCore: true,
      };
    });

    const coreIds = new Set(DEFAULT_CORE_ATTRACTIONS.map((c) => c.id));
    const customItems = saved
      .filter((item) => !coreIds.has(item.id))
      .map((item) => ({ ...item, isCore: false }));

    return [...mergedCore, ...customItems];
  } catch {
    return [...DEFAULT_CORE_ATTRACTIONS];
  }
}

export async function upsertAttractionProfile(
  attractionId: string,
  input: {
    name?: string | undefined;
    category?: string | undefined;
    location?: string | undefined;
    capacity?: number | undefined;
    sessionDurationMin?: number | undefined;
    openTime?: string | undefined;
    closeTime?: string | undefined;
    imageUrl?: string | undefined;
    operationalStatus?: "BUKA" | "JEDA" | "TUTUP" | undefined;
    visitMode?: VisitMode | undefined;
    peakBatchCapacity?: number | undefined;
    peakBatchDurationMin?: number | undefined;
  },
  staffId?: string
): Promise<AttractionProfileItem | null> {
  const catalog = await getAttractionCatalog();
  const idx = catalog.findIndex((item) => item.id === attractionId);
  const existing = idx >= 0 ? catalog[idx] : undefined;
  if (!existing) return null;
  const updated: AttractionProfileItem = {
    ...existing,
    name: input.name?.trim() || existing.name,
    category: input.category?.trim() || existing.category,
    location: input.location?.trim() || existing.location,
    capacity:
      typeof input.capacity === "number" && Number.isFinite(input.capacity) && input.capacity > 0
        ? Math.min(5000, Math.round(input.capacity))
        : existing.capacity,
    sessionDurationMin:
      typeof input.sessionDurationMin === "number" &&
      Number.isFinite(input.sessionDurationMin) &&
      input.sessionDurationMin > 0
        ? Math.min(240, Math.round(input.sessionDurationMin))
        : existing.sessionDurationMin,
    openTime: normalizeTime(input.openTime, existing.openTime),
    closeTime: normalizeTime(input.closeTime, existing.closeTime),
    imageUrl: input.imageUrl?.trim() || existing.imageUrl,
    visitMode:
      input.visitMode === "PEAK" || input.visitMode === "OFF_PEAK"
        ? input.visitMode
        : existing.visitMode ?? "OFF_PEAK",
    peakBatchCapacity:
      typeof input.peakBatchCapacity === "number" &&
      Number.isFinite(input.peakBatchCapacity) &&
      input.peakBatchCapacity > 0
        ? Math.min(200, Math.round(input.peakBatchCapacity))
        : existing.peakBatchCapacity ?? DEFAULT_PEAK_BATCH_CAPACITY,
    peakBatchDurationMin:
      typeof input.peakBatchDurationMin === "number" &&
      Number.isFinite(input.peakBatchDurationMin) &&
      input.peakBatchDurationMin > 0
        ? Math.min(240, Math.round(input.peakBatchDurationMin))
        : existing.peakBatchDurationMin ?? DEFAULT_PEAK_BATCH_DURATION_MIN,
  };

  const nextCatalog = [...catalog];
  nextCatalog[idx] = updated;
  await saveCatalog(nextCatalog, staffId);

  const existingRideCfg = await prisma.rideOperationalConfig.findUnique({
    where: { id: attractionId },
  });

  if (existingRideCfg) {
    await prisma.rideOperationalConfig.update({
      where: { id: attractionId },
      data: {
        displayName: updated.name,
        ...(input.operationalStatus ? { operationalStatus: input.operationalStatus } : {}),
        ...(typeof input.capacity === "number" && input.capacity > 0
          ? { maxParticipantsCap: updated.capacity }
          : {}),
        updatedByStaffId: staffId ?? null,
      },
    });
  } else {
    await prisma.rideOperationalConfig.create({
      data: {
        id: attractionId,
        displayName: updated.name,
        operationalStatus: input.operationalStatus ?? "BUKA",
        maxParticipantsCap: updated.capacity,
        activeBatchCode: `${attractionId.slice(0, 1).toUpperCase()}1`,
        nextBatchSeq: 1,
        updatedByStaffId: staffId ?? null,
      },
    });
  }

  return updated;
}

export async function getParkVisitModeSettings(): Promise<ParkVisitModeSettings> {
  const fallback: ParkVisitModeSettings = {
    globalMode: "PER_RIDE",
    defaultPeakCapacity: DEFAULT_PEAK_BATCH_CAPACITY,
    defaultPeakDurationMin: DEFAULT_PEAK_BATCH_DURATION_MIN,
    updatedAt: new Date(0).toISOString(),
  };
  try {
    const row = await prisma.rideOperationalConfig.findUnique({
      where: { id: PARK_VISIT_MODE_ROW_ID },
    });
    if (!row?.displayName) return fallback;
    const parsed = JSON.parse(row.displayName) as Partial<ParkVisitModeSettings>;
    const globalMode: GlobalVisitMode =
      parsed.globalMode === "PEAK" ||
      parsed.globalMode === "OFF_PEAK" ||
      parsed.globalMode === "PER_RIDE"
        ? parsed.globalMode
        : "PER_RIDE";
    return {
      globalMode,
      defaultPeakCapacity:
        typeof parsed.defaultPeakCapacity === "number" &&
        parsed.defaultPeakCapacity > 0
          ? Math.min(200, Math.round(parsed.defaultPeakCapacity))
          : DEFAULT_PEAK_BATCH_CAPACITY,
      defaultPeakDurationMin:
        typeof parsed.defaultPeakDurationMin === "number" &&
        parsed.defaultPeakDurationMin > 0
          ? Math.min(240, Math.round(parsed.defaultPeakDurationMin))
          : DEFAULT_PEAK_BATCH_DURATION_MIN,
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch {
    return fallback;
  }
}

export async function setParkVisitModeSettings(
  input: { globalMode: GlobalVisitMode },
  staffId?: string
): Promise<ParkVisitModeSettings> {
  const current = await getParkVisitModeSettings();
  const next: ParkVisitModeSettings = {
    globalMode: input.globalMode,
    defaultPeakCapacity: current.defaultPeakCapacity,
    defaultPeakDurationMin: current.defaultPeakDurationMin,
    updatedAt: new Date().toISOString(),
  };
  await prisma.rideOperationalConfig.upsert({
    where: { id: PARK_VISIT_MODE_ROW_ID },
    update: {
      displayName: JSON.stringify(next),
      operationalStatus: "VISIT_MODE",
      updatedByStaffId: staffId ?? null,
    },
    create: {
      id: PARK_VISIT_MODE_ROW_ID,
      displayName: JSON.stringify(next),
      operationalStatus: "VISIT_MODE",
      activeBatchCode: "VM-0",
      nextBatchSeq: 0,
      updatedByStaffId: staffId ?? null,
    },
  });
  return next;
}

export async function resolveEffectiveRideVisitMode(
  attractionId: string,
  profile?: AttractionProfileItem,
  globalSettings?: ParkVisitModeSettings
): Promise<EffectiveRideVisitMode> {
  const [resolvedProfile, resolvedGlobal] = await Promise.all([
    profile
      ? Promise.resolve(profile)
      : getAttractionCatalog().then((items) =>
          items.find((item) => item.id === attractionId)
        ),
    globalSettings ? Promise.resolve(globalSettings) : getParkVisitModeSettings(),
  ]);

  const rideVisitMode: VisitMode =
    resolvedProfile?.visitMode === "PEAK" ? "PEAK" : "OFF_PEAK";
  const effectiveVisitMode: VisitMode =
    resolvedGlobal.globalMode === "PEAK"
      ? "PEAK"
      : resolvedGlobal.globalMode === "OFF_PEAK"
        ? "OFF_PEAK"
        : rideVisitMode;

  const peakBatchCapacity =
    resolvedProfile?.peakBatchCapacity ?? resolvedGlobal.defaultPeakCapacity;
  const peakBatchDurationMin =
    resolvedProfile?.peakBatchDurationMin ?? resolvedGlobal.defaultPeakDurationMin;
  const offPeakBatchCapacity = resolvedProfile?.capacity ?? 100;
  const offPeakBatchDurationMin = resolvedProfile?.sessionDurationMin ?? 10;

  return {
    rideVisitMode,
    globalMode: resolvedGlobal.globalMode,
    effectiveVisitMode,
    activeBatchCapacity:
      effectiveVisitMode === "PEAK" ? peakBatchCapacity : offPeakBatchCapacity,
    activeBatchDurationMin:
      effectiveVisitMode === "PEAK"
        ? peakBatchDurationMin
        : offPeakBatchDurationMin,
    peakBatchCapacity,
    peakBatchDurationMin,
    offPeakBatchCapacity,
    offPeakBatchDurationMin,
  };
}

export async function createCustomAttraction(
  input: {
    name: string;
    category: string;
    location?: string | undefined;
    capacity: number;
    sessionDurationMin: number;
    openTime: string;
    closeTime: string;
    imageUrl?: string | undefined;
    operationalStatus?: "BUKA" | "JEDA" | "TUTUP" | undefined;
  },
  staffId?: string
): Promise<AttractionProfileItem> {
  const catalog = await getAttractionCatalog();
  const baseSlug = slugifyAttractionName(input.name);
  const existingIds = new Set(catalog.map((c) => c.id));
  let slug = baseSlug;
  let counter = 2;
  while (existingIds.has(slug)) {
    slug = `${baseSlug}-${counter}`;
    counter += 1;
  }

  const newItem: AttractionProfileItem = {
    id: slug,
    name: input.name.trim(),
    category: input.category.trim() || "Wahana Umum",
    location: input.location?.trim() || `Area ${input.name.trim()}`,
    capacity: Math.max(1, Math.min(5000, Math.round(input.capacity))),
    sessionDurationMin: Math.max(1, Math.min(240, Math.round(input.sessionDurationMin))),
    openTime: normalizeTime(input.openTime, "08:00"),
    closeTime: normalizeTime(input.closeTime, "18:00"),
    imageUrl: input.imageUrl?.trim() || "/assets/visitor/sqp-express.png",
    isCore: false,
  };

  await prisma.rideOperationalConfig.upsert({
    where: { id: slug },
    update: {
      displayName: newItem.name,
      operationalStatus: input.operationalStatus ?? "BUKA",
      maxParticipantsCap: newItem.capacity,
      updatedByStaffId: staffId ?? null,
    },
    create: {
      id: slug,
      displayName: newItem.name,
      operationalStatus: input.operationalStatus ?? "BUKA",
      maxParticipantsCap: newItem.capacity,
      activeBatchCode: `${slug.slice(0, 1).toUpperCase()}1`,
      nextBatchSeq: 1,
      updatedByStaffId: staffId ?? null,
    },
  });

  await saveCatalog([...catalog, newItem], staffId);
  return newItem;
}

const CORE_ATTRACTION_IDS = new Set(["sqp-express", "adventure-ropes", "wall-climbing"]);

export async function deleteCustomAttraction(
  attractionId: string,
  staffId?: string
): Promise<
  | { status: "CORE_PROTECTED" }
  | { status: "NOT_FOUND" }
  | { status: "DELETED"; deleted: AttractionProfileItem }
> {
  if (CORE_ATTRACTION_IDS.has(attractionId)) {
    return { status: "CORE_PROTECTED" };
  }

  const catalog = await getAttractionCatalog();
  const target = catalog.find((item) => item.id === attractionId);
  if (!target) {
    return { status: "NOT_FOUND" };
  }

  const nextCatalog = catalog.filter((item) => item.id !== attractionId);
  await saveCatalog(nextCatalog, staffId);
  await prisma.rideOperationalConfig.deleteMany({
    where: { id: attractionId },
  });

  return { status: "DELETED", deleted: target };
}
