import { prisma } from "./prisma.js";

export const PARK_ATTRACTION_CATALOG_ROW_ID = "__park-attraction-catalog__";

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
