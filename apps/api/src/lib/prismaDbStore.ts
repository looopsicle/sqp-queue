import fs from "node:fs";
import path from "node:path";
import QRCode from "qrcode";
import { prisma } from "./prisma.js";
import {
  ATTRACTIONS_TICKET_META,
  AdventureRopesSubId,
  AttractionId,
  DbAccountPublic,
  DbVisitorTicket,
  QrCreationSource,
  RideOperationalStatus,
  RideOperationalSummary,
  RopesTicketScope,
  SubCourseQueueState,
  TicketQueueStatus,
  VisitorTicket,
  WorkerQrAttractionId,
  WorkerQrStatus,
  WorkerQrTicketRecord,
} from "../data/dbTypes.js";
import {
  RIDE_METADATA,
  ROPES_STATION_QUERY_IDS,
  ROPES_SUB_ACTIVITIES,
  STATION_QUEUE_META,
  computeEligibleRopesCourses,
  computeEstimatedBoardingClockWib,
  computeSameDayExpiryWib,
  formatParkCloseLabelWib,
  formatShortUsedDateWib,
  formatTimeColonWib,
  formatTimeDotWib,
  formatTodayDateLineWib,
  getStationQueryFilterIds,
  isPastParkCloseWib,
  isQrCapableAttraction,
  isQrExpired,
  isValidAttractionId,
  parseStationQueueId,
  resolveParticipantCapConfig,
  toRopesStationQueueId,
} from "./workerRules.js";
import {
  getParkTicketingSettings,
  getParkWeatherSettings,
} from "./parkSettingsService.js";
import { resolveEffectiveRideVisitMode } from "./superAdminCatalog.js";
import {
  allocateNextQueueTicketNumber,
  compareActiveQueueEntries,
} from "./workerQueueService.js";

function resolveRepoRootDir(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, "apps", "api"))) {
    return cwd;
  }
  const parentTwo = path.resolve(cwd, "..", "..");
  if (fs.existsSync(path.join(parentTwo, "apps", "api"))) {
    return parentTwo;
  }
  return cwd;
}

function resolveWebRootDir(): string {
  return path.join(resolveRepoRootDir(), "apps", "web");
}

function normalizeLanOrigin(origin?: string): string {
  const raw = (origin || "http://192.168.1.8:3000").replace(/\/$/, "");
  if (
    raw.startsWith("http://localhost") ||
    raw.startsWith("https://localhost") ||
    raw.startsWith("http://127.0.0.1") ||
    raw.startsWith("https://127.0.0.1")
  ) {
    try {
      const u = new URL(raw);
      return `${u.protocol}//192.168.1.8${u.port ? `:${u.port}` : ""}`;
    } catch {
      return "http://192.168.1.8:3000";
    }
  }
  return raw;
}

export async function generateWorkerQrPngFile(
  claimCode: string,
  origin?: string
): Promise<{ qrImageUrl: string; claimUrl: string }> {
  const safeCode = claimCode.trim().toUpperCase();
  const base = normalizeLanOrigin(origin);
  const claimUrl = `${base}/?claim=${encodeURIComponent(safeCode)}`;
  const dir = path.join(resolveWebRootDir(), "public", "qr_codes");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const filePath = path.join(dir, `${safeCode}.png`);
  await QRCode.toFile(filePath, claimUrl, {
    errorCorrectionLevel: "M",
    width: 320,
    margin: 2,
    color: {
      dark: "#183F2A",
      light: "#FFFFFF",
    },
  });
  return {
    qrImageUrl: `/qr_codes/${safeCode}.png`,
    claimUrl,
  };
}

function parseJsonStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function mapDbVisitorTicket(row: {
  id: string;
  accountId: string;
  claimCode: string | null;
  workerQrTicketId: string | null;
  receiptId: string;
  orderRef: string | null;
  attractionId: string;
  attractionName: string;
  guestSummaryHome: string;
  guestSummaryMyTickets: string;
  holderName: string;
  membersLabel: string;
  validDateLine1: string;
  validDateLine2: string;
  includesJson: string;
  queueStatus: string;
  queuePosition: string;
  queueNodesJson: string;
  estimatedBoardingTime: string;
  joinedQueueAt: string;
  usedDateText?: string | null;
  usedAt?: Date | null;
  completedSubActivitiesJson?: string;
  expiresAt: Date | null;
  createdAt: Date;
}): DbVisitorTicket {
  const attractionId: AttractionId = isValidAttractionId(row.attractionId)
    ? row.attractionId
    : "sqp-express";
  const attrMeta = ATTRACTIONS_TICKET_META[attractionId];
  const cardThumb =
    attractionId === "wall-climbing"
      ? "/assets/visitor/ticket-wall-climbing.png"
      : attractionId === "sqp-express"
      ? "/assets/visitor/ticket-sqp-express.png"
      : "/assets/visitor/adventure-ropes.png";

  const expired =
    row.queueStatus !== "used" &&
    row.expiresAt !== null &&
    isQrExpired(row.expiresAt, row.createdAt);

  return {
    id: row.id,
    accountId: row.accountId,
    claimCode: row.claimCode ?? undefined,
    workerQrTicketId: row.workerQrTicketId ?? undefined,
    receiptId: row.receiptId,
    orderRef: row.orderRef ?? undefined,
    attractionId,
    attractionName: row.attractionName,
    cardThumbImage: cardThumb,
    myTicketsIllustration: attrMeta.ticketIllustration,
    myTicketsBg:
      row.queueStatus === "used" ? "#FFFFFF" : attrMeta.ticketCardBg,
    guestSummaryHome: row.guestSummaryHome,
    guestSummaryMyTickets: row.guestSummaryMyTickets,
    holderName: row.holderName,
    membersLabel: row.membersLabel,
    validDateLine1: row.validDateLine1,
    validDateLine2: row.validDateLine2,
    includes: parseJsonStringArray(row.includesJson),
    queueStatus: row.queueStatus as TicketQueueStatus,
    queuePosition: row.queuePosition,
    queueNodes: parseJsonStringArray(row.queueNodesJson),
    estimatedBoardingTime: row.estimatedBoardingTime,
    joinedQueueAt: row.joinedQueueAt,
    usedDateText: row.usedDateText ?? undefined,
    usedAt: row.usedAt ? row.usedAt.toISOString() : undefined,
    completedSubActivities: parseJsonStringArray(
      row.completedSubActivitiesJson ?? "[]"
    ),
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : undefined,
    isExpired: expired,
    createdAt: row.createdAt.toISOString(),
  };
}

const GUEST_ANIMAL_ADJECTIVES = [
  "Happy",
  "Sunny",
  "Brave",
  "Swift",
  "Lucky",
  "Clever",
  "Jolly",
  "Gentle",
  "Lively",
  "Curious",
  "Playful",
  "Bright",
  "Cheerful",
  "Nimble",
  "Friendly",
  "Breezy",
] as const;

const GUEST_ANIMALS = [
  "Capybara",
  "Alpaca",
  "Rabbit",
  "Koi",
  "Owl",
  "Turtle",
  "Otter",
  "Panda",
  "Fox",
  "Koala",
  "Penguin",
  "Dolphin",
  "Flamingo",
  "Peacock",
  "Deer",
  "Hedgehog",
  "Squirrel",
  "Butterfly",
  "Horse",
  "Meerkat",
  "Raccoon",
  "Gecko",
  "Parrot",
  "Quokka",
] as const;

function hashSeedString(seed: string, offset: number): number {
  let h = (2166136261 ^ offset) >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function generateAnimalGuestIdentity(seed: string): {
  username: string;
  fullName: string;
} {
  const safeSeed = seed || "sqp-guest";
  const adjIdx =
    hashSeedString(safeSeed, 17) % GUEST_ANIMAL_ADJECTIVES.length;
  const animalIdx = hashSeedString(safeSeed, 97) % GUEST_ANIMALS.length;
  const tagDigits = String(100 + (hashSeedString(safeSeed, 251) % 900));
  const adjective = GUEST_ANIMAL_ADJECTIVES[adjIdx] ?? "Happy";
  const animal = GUEST_ANIMALS[animalIdx] ?? "Capybara";
  const rawSuffix = safeSeed
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase()
    .slice(0, 4);
  const suffix =
    rawSuffix ||
    String(hashSeedString(safeSeed, 409) % 10000).padStart(4, "0");

  return {
    fullName: `${adjective} ${animal} #${tagDigits}`,
    username: `${adjective.toLowerCase()}_${animal.toLowerCase()}_${tagDigits}_${suffix}`,
  };
}

/**
 * Builds at most 3 live queue node labels centered around entryId.
 * Expects orderedRideEntries in FIFO front-to-back order (index 0 = calling/gate).
 * Returns display order Left = Back (Newest), Right = Front (Calling / Gate).
 */
export function buildLiveQueueWindow(
  orderedRideEntries: ReadonlyArray<{ id: string; ticketNumber: string }>,
  entryId: string
): string[] {
  const myIdx = orderedRideEntries.findIndex((r) => r.id === entryId);
  if (myIdx === -1) return ["YOU"];
  const total = orderedRideEntries.length;
  let windowEntries: ReadonlyArray<{ id: string; ticketNumber: string }>;
  if (total <= 3) {
    windowEntries = orderedRideEntries;
  } else if (myIdx === 0) {
    windowEntries = orderedRideEntries.slice(0, 3);
  } else if (myIdx === total - 1) {
    windowEntries = orderedRideEntries.slice(total - 3, total);
  } else {
    windowEntries = orderedRideEntries.slice(myIdx - 1, myIdx + 2);
  }
  return windowEntries
    .slice()
    .reverse()
    .map((r) => (r.id === entryId ? "YOU" : r.ticketNumber));
}

function resolveTicketParticipantInfo(
  ticket: {
    membersLabel: string;
    guestSummaryHome: string;
  },
  qr?: {
    adultCount: number;
    childCount: number;
    totalParticipants: number;
    activityName: string;
  }
): {
  adultCount: number;
  childCount: number;
  totalParticipants: number;
  ropesScope: RopesTicketScope;
} {
  if (qr) {
    const total = Math.max(1, qr.totalParticipants || qr.adultCount + qr.childCount || 1);
    return {
      adultCount: Math.max(0, qr.adultCount),
      childCount: Math.max(0, qr.childCount),
      totalParticipants: total,
      ropesScope:
        qr.activityName === "Roll Glider Only" ? "roll-glider-only" : "all-three",
    };
  }
  const adultMatch = ticket.membersLabel.match(/(\d+)\s*(?:dewasa|adult)/i);
  const childMatch = ticket.membersLabel.match(/(\d+)\s*(?:anak|child)/i);
  const fallbackTotal =
    parseInt(ticket.guestSummaryHome.replace(/\D/g, ""), 10) || 1;
  const parsedAdults = adultMatch?.[1] ? parseInt(adultMatch[1], 10) : 0;
  const parsedChildren = childMatch?.[1] ? parseInt(childMatch[1], 10) : 0;
  if (parsedAdults > 0 || parsedChildren > 0) {
    return {
      adultCount: parsedAdults,
      childCount: parsedChildren,
      totalParticipants: Math.max(1, parsedAdults + parsedChildren),
      ropesScope: "all-three",
    };
  }
  return {
    adultCount: fallbackTotal,
    childCount: 0,
    totalParticipants: fallbackTotal,
    ropesScope: "all-three",
  };
}

function getSubCourseDefaults(
  subId: AdventureRopesSubId,
  info: {
    adultCount: number;
    childCount: number;
    totalParticipants: number;
    ropesScope: RopesTicketScope;
  }
): {
  eligible: boolean;
  ineligibleReason?: string | undefined;
  defaultPartySize: number;
  maxPartySize: number;
} {
  if (subId === "roll-glider") {
    return {
      eligible: true,
      defaultPartySize: Math.max(1, info.totalParticipants),
      maxPartySize: Math.max(1, info.totalParticipants),
    };
  }
  if (info.ropesScope === "roll-glider-only") {
    return {
      eligible: false,
      ineligibleReason: "Tiket khusus Roll Glider",
      defaultPartySize: 1,
      maxPartySize: 1,
    };
  }
  if (subId === "kiddy-rope") {
    if (info.childCount <= 0 && info.adultCount > 0) {
      return {
        eligible: false,
        ineligibleReason: "Khusus peserta anak (0 anak pada tiket ini)",
        defaultPartySize: 1,
        maxPartySize: 1,
      };
    }
    const maxChild = Math.max(1, info.childCount || info.totalParticipants);
    return {
      eligible: true,
      defaultPartySize: maxChild,
      maxPartySize: maxChild,
    };
  }
  const defaultAdult = Math.max(
    1,
    info.adultCount > 0 ? info.adultCount : info.totalParticipants
  );
  return {
    eligible: true,
    defaultPartySize: defaultAdult,
    maxPartySize: Math.max(1, info.totalParticipants),
  };
}

async function enrichTicketsWithQueueCallState(
  tickets: DbVisitorTicket[]
): Promise<DbVisitorTicket[]> {
  if (tickets.length === 0) return tickets;
  const ticketIds = tickets.map((t) => t.id);
  const qrIds = tickets
    .map((t) => t.workerQrTicketId)
    .filter((id): id is string => Boolean(id));

  const [entries, activeRideEntries, qrRows] = await Promise.all([
    prisma.workerQueueEntry.findMany({
      where: { visitorTicketId: { in: ticketIds } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.workerQueueEntry.findMany({
      where: { status: { in: ["QUEUED", "CALLED"] } },
      orderBy: { createdAt: "asc" },
    }),
    qrIds.length > 0
      ? prisma.workerQrTicket.findMany({
          where: { id: { in: qrIds } },
          select: {
            id: true,
            bundlingName: true,
            adultCount: true,
            childCount: true,
            totalParticipants: true,
            activityName: true,
          },
        })
      : Promise.resolve([]),
  ]);

  const latestByTicketId = new Map<string, (typeof entries)[number]>();
  const latestRopesByKey = new Map<string, (typeof entries)[number]>();
  for (const entry of entries) {
    if (!entry.visitorTicketId) continue;
    if (!latestByTicketId.has(entry.visitorTicketId)) {
      latestByTicketId.set(entry.visitorTicketId, entry);
    }
    const parsedMeta = parseStationQueueId(entry.attractionId);
    if (parsedMeta.parentAttractionId === "adventure-ropes") {
      const subKey = `${entry.visitorTicketId}:${parsedMeta.subActivityId ?? "roll-glider"}`;
      if (!latestRopesByKey.has(subKey)) {
        latestRopesByKey.set(subKey, entry);
      }
    }
  }
  const qrById = new Map(qrRows.map((q) => [q.id, q]));

  const visitModeCache = new Map<
    string,
    Awaited<ReturnType<typeof resolveEffectiveRideVisitMode>>
  >();
  for (const t of tickets) {
    if (!visitModeCache.has(t.attractionId)) {
      visitModeCache.set(
        t.attractionId,
        await resolveEffectiveRideVisitMode(t.attractionId)
      );
    }
  }

  return tickets.map((ticket) => {
    const qrRow = ticket.workerQrTicketId
      ? qrById.get(ticket.workerQrTicketId)
      : undefined;
    const bundlingName = qrRow?.bundlingName ?? undefined;
    const participantInfo = resolveTicketParticipantInfo(ticket, qrRow);
    const visitMode = visitModeCache.get(ticket.attractionId);
    const cap = Math.max(1, visitMode?.activeBatchCapacity ?? 15);
    const dur = Math.max(1, visitMode?.activeBatchDurationMin ?? 60);

    if (ticket.attractionId === "adventure-ropes") {
      const completedSet = new Set(ticket.completedSubActivities ?? []);
      const subQueues = {} as Record<AdventureRopesSubId, SubCourseQueueState>;
      const activeSubStates: SubCourseQueueState[] = [];

      for (const subId of ROPES_SUB_ACTIVITIES) {
        const stationQueueId = toRopesStationQueueId(subId);
        const courseDefaults = getSubCourseDefaults(subId, participantInfo);
        const subEntry = latestRopesByKey.get(`${ticket.id}:${subId}`);
        const isCompleted =
          completedSet.has(subId) || ticket.queueStatus === "used";
        const filterIds = getStationQueryFilterIds("adventure-ropes", subId);

        let subQueueStatus: TicketQueueStatus = isCompleted
          ? "used"
          : "not_joined";
        let subPos = "-";
        let subNodes: string[] = ["YOU"];
        let subCallStatus: SubCourseQueueState["queueCallStatus"];
        let subCalledAt: string | undefined;
        let subCalledTicketNumber: string | undefined;
        let subAhead: number | undefined;
        let subWait: number | undefined;
        let subBoardingClock: string | undefined;
        let subPartySize = courseDefaults.defaultPartySize;

        if (subEntry) {
          subPartySize = Math.max(1, subEntry.partySize || subPartySize);
          subCallStatus =
            subEntry.status === "CALLED" ||
            subEntry.status === "COMPLETED" ||
            subEntry.status === "MISSED" ||
            subEntry.status === "QUEUED"
              ? subEntry.status
              : undefined;
          subCalledAt = subEntry.calledAt
            ? subEntry.calledAt.toISOString()
            : undefined;
          subCalledTicketNumber = subEntry.ticketNumber;

          if (
            !isCompleted &&
            (subEntry.status === "QUEUED" || subEntry.status === "CALLED")
          ) {
            subQueueStatus = "in_queue";
            subPos = subEntry.ticketNumber;
            const orderedStationEntries = activeRideEntries
              .filter((r) => filterIds.includes(r.attractionId))
              .slice()
              .sort(compareActiveQueueEntries);
            const myIdx = orderedStationEntries.findIndex(
              (r) => r.id === subEntry.id
            );
            subNodes = buildLiveQueueWindow(orderedStationEntries, subEntry.id);
            if (subEntry.status === "CALLED") {
              subAhead = 0;
              subWait = 0;
              subBoardingClock = "Now!";
            } else {
              const ahead =
                myIdx > 0 ? orderedStationEntries.slice(0, myIdx) : [];
              subAhead = ahead.reduce(
                (sum, r) => sum + Math.max(1, r.partySize || 1),
                0
              );
              subWait =
                subAhead === 0 ? dur : Math.ceil(subAhead / cap) * dur;
              subBoardingClock = computeEstimatedBoardingClockWib(subWait);
            }
          }
        }

        const stateObj: SubCourseQueueState = {
          subActivityId: subId,
          stationQueueId,
          eligible: courseDefaults.eligible,
          ...(courseDefaults.ineligibleReason
            ? { ineligibleReason: courseDefaults.ineligibleReason }
            : {}),
          defaultPartySize: courseDefaults.defaultPartySize,
          maxPartySize: courseDefaults.maxPartySize,
          partySize: subPartySize,
          completed: isCompleted,
          queueStatus: subQueueStatus,
          queuePosition: subPos,
          queueNodes: subNodes,
          ...(subCallStatus ? { queueCallStatus: subCallStatus } : {}),
          ...(subCalledAt ? { calledAt: subCalledAt } : {}),
          ...(subCalledTicketNumber
            ? { calledTicketNumber: subCalledTicketNumber }
            : {}),
          ...(subAhead !== undefined ? { peopleAheadCount: subAhead } : {}),
          ...(subWait !== undefined ? { estimatedWaitMinutes: subWait } : {}),
          ...(subBoardingClock ? { estimatedBoardingClock: subBoardingClock } : {}),
        };
        subQueues[subId] = stateObj;
        if (stateObj.queueStatus === "in_queue") {
          activeSubStates.push(stateObj);
        }
      }

      const prioritizedActive =
        activeSubStates.find((s) => s.queueCallStatus === "CALLED") ??
        activeSubStates[0];

      const effectiveQueueStatus: TicketQueueStatus =
        ticket.queueStatus === "used"
          ? "used"
          : activeSubStates.length > 0
            ? "in_queue"
            : "not_joined";

      return {
        ...ticket,
        ...(bundlingName ? { bundlingName } : {}),
        adultCount: participantInfo.adultCount,
        childCount: participantInfo.childCount,
        totalParticipants: participantInfo.totalParticipants,
        ropesScope: participantInfo.ropesScope,
        subQueues,
        queueStatus: effectiveQueueStatus,
        ...(prioritizedActive
          ? {
              queuePosition: prioritizedActive.queuePosition,
              queueNodes: prioritizedActive.queueNodes,
              queueCallStatus: prioritizedActive.queueCallStatus,
              calledAt: prioritizedActive.calledAt,
              calledTicketNumber: prioritizedActive.calledTicketNumber,
              ...(prioritizedActive.estimatedWaitMinutes !== undefined
                ? {
                    estimatedWaitMinutes:
                      prioritizedActive.estimatedWaitMinutes,
                  }
                : {}),
              ...(prioritizedActive.peopleAheadCount !== undefined
                ? { peopleAheadCount: prioritizedActive.peopleAheadCount }
                : {}),
              ...(prioritizedActive.estimatedBoardingClock
                ? {
                    estimatedBoardingClock:
                      prioritizedActive.estimatedBoardingClock,
                    estimatedBoardingTime:
                      prioritizedActive.estimatedBoardingClock,
                  }
                : {}),
            }
          : effectiveQueueStatus === "not_joined"
            ? {
                queuePosition: "-",
                queueNodes: ["YOU"],
              }
            : {}),
      };
    }

    const entry = latestByTicketId.get(ticket.id);
    if (!entry) {
      return {
        ...ticket,
        ...(bundlingName ? { bundlingName } : {}),
        adultCount: participantInfo.adultCount,
        childCount: participantInfo.childCount,
        totalParticipants: participantInfo.totalParticipants,
      };
    }

    const callStatus =
      entry.status === "CALLED" ||
      entry.status === "COMPLETED" ||
      entry.status === "MISSED" ||
      entry.status === "QUEUED"
        ? entry.status
        : undefined;

    let estimatedWaitMinutes = ticket.estimatedWaitMinutes;
    let peopleAheadCount = ticket.peopleAheadCount;
    let estimatedBoardingClock: string | undefined;
    let liveQueueNodes = ticket.queueNodes;

    if (
      ticket.queueStatus === "in_queue" &&
      (entry.status === "QUEUED" || entry.status === "CALLED")
    ) {
      const orderedRideEntries = activeRideEntries
        .filter((r) => r.attractionId === ticket.attractionId)
        .slice()
        .sort(compareActiveQueueEntries);
      const myIdx = orderedRideEntries.findIndex((r) => r.id === entry.id);
      liveQueueNodes = buildLiveQueueWindow(orderedRideEntries, entry.id);

      if (entry.status === "CALLED") {
        peopleAheadCount = 0;
        estimatedWaitMinutes = 0;
        estimatedBoardingClock = "Now!";
      } else {
        const ahead = myIdx > 0 ? orderedRideEntries.slice(0, myIdx) : [];
        peopleAheadCount = ahead.reduce(
          (sum, r) => sum + Math.max(1, r.partySize || 1),
          0
        );
        estimatedWaitMinutes =
          peopleAheadCount === 0
            ? dur
            : Math.ceil(peopleAheadCount / cap) * dur;
        estimatedBoardingClock =
          computeEstimatedBoardingClockWib(estimatedWaitMinutes);
      }
    }

    return {
      ...ticket,
      ...(bundlingName ? { bundlingName } : {}),
      adultCount: participantInfo.adultCount,
      childCount: participantInfo.childCount,
      totalParticipants: participantInfo.totalParticipants,
      queuePosition: entry.ticketNumber || ticket.queuePosition,
      queueNodes: liveQueueNodes,
      queueCallStatus: callStatus,
      calledAt: entry.calledAt ? entry.calledAt.toISOString() : undefined,
      calledTicketNumber: entry.ticketNumber,
      ...(estimatedWaitMinutes !== undefined ? { estimatedWaitMinutes } : {}),
      ...(peopleAheadCount !== undefined ? { peopleAheadCount } : {}),
      ...(estimatedBoardingClock
        ? {
            estimatedBoardingClock,
            estimatedBoardingTime: estimatedBoardingClock,
          }
        : {}),
    };
  });
}

/**
 * Marks AVAILABLE WorkerQrTicket rows whose same-day WIB park-close cutoff has
 * elapsed as EXPIRED.
 */
export async function expireStaleWorkerQrs(
  attractionId?: WorkerQrAttractionId
): Promise<number> {
  const policy = await getParkTicketingSettings();
  if (!policy.timeBasedTicketingEnabled) return 0;

  const now = new Date();
  const candidates = await prisma.workerQrTicket.findMany({
    where: {
      status: "AVAILABLE",
      ...(attractionId ? { attractionId } : {}),
    },
    select: { id: true, expiresAt: true, createdAt: true },
  });

  const expiredIds = candidates
    .filter((c) => isQrExpired(c.expiresAt, c.createdAt, now))
    .map((c) => c.id);

  if (expiredIds.length === 0) return 0;

  await prisma.workerQrTicket.updateMany({
    where: { id: { in: expiredIds } },
    data: { status: "EXPIRED" },
  });
  return expiredIds.length;
}

export async function getRideStatusesMap(): Promise<
  Record<AttractionId, RideOperationalSummary>
> {
  const [rows, weather, activeEntries, expressMode, ropesMode, climbMode] =
    await Promise.all([
      prisma.rideOperationalConfig.findMany(),
      getParkWeatherSettings(),
      prisma.workerQueueEntry.findMany({
        where: { status: { in: ["QUEUED", "CALLED"] } },
        select: { attractionId: true, status: true, partySize: true },
      }),
      resolveEffectiveRideVisitMode("sqp-express"),
      resolveEffectiveRideVisitMode("adventure-ropes"),
      resolveEffectiveRideVisitMode("wall-climbing"),
    ]);

  const modeByRide: Record<
    AttractionId,
    Awaited<ReturnType<typeof resolveEffectiveRideVisitMode>>
  > = {
    "sqp-express": expressMode,
    "adventure-ropes": ropesMode,
    "wall-climbing": climbMode,
  };

  const countWaitAndCall = (rideId: AttractionId) => {
    const rideRows =
      rideId === "adventure-ropes"
        ? activeEntries.filter((e) => ROPES_STATION_QUERY_IDS.includes(e.attractionId))
        : activeEntries.filter((e) => e.attractionId === rideId);
    const waitingRows = rideRows.filter((e) => e.status === "QUEUED");
    const calledRows = rideRows.filter((e) => e.status === "CALLED");
    const waitingPeople = waitingRows.reduce(
      (sum, r) => sum + Math.max(1, r.partySize || 1),
      0
    );
    const mode = modeByRide[rideId];
    const cap = Math.max(1, mode.activeBatchCapacity);
    const dur = Math.max(1, mode.activeBatchDurationMin);
    const estWait =
      waitingPeople === 0 ? 0 : Math.ceil(waitingPeople / cap) * dur;
    return {
      waitingCount: waitingRows.length,
      calledCount: calledRows.length,
      activeBatchCapacity: cap,
      activeBatchDurationMin: dur,
      estimatedWaitMinutes: estWait,
      effectiveVisitMode: mode.effectiveVisitMode,
    };
  };

  const expressStats = countWaitAndCall("sqp-express");
  const ropesStats = countWaitAndCall("adventure-ropes");
  const climbStats = countWaitAndCall("wall-climbing");

  const defaults: Record<AttractionId, RideOperationalSummary> = {
    "sqp-express": {
      attractionId: "sqp-express",
      displayName: "SQP Express",
      operationalStatus: "BUKA",
      activeBatchCode: "B-012",
      updatedAt: new Date().toISOString(),
      ...expressStats,
    },
    "adventure-ropes": {
      attractionId: "adventure-ropes",
      displayName: "Adventure Rope",
      operationalStatus: "BUKA",
      activeBatchCode: "R-008",
      updatedAt: new Date().toISOString(),
      ...ropesStats,
      weatherSuspended: weather.adventureRopesRainSuspended,
      weatherNotice: weather.rainWarningMessageId,
    },
    "wall-climbing": {
      attractionId: "wall-climbing",
      displayName: "Wall Climbing",
      operationalStatus: "BUKA",
      activeBatchCode: "A-017",
      updatedAt: new Date().toISOString(),
      ...climbStats,
    },
  };

  for (const row of rows) {
    if (!isValidAttractionId(row.id)) continue;
    const status: RideOperationalStatus =
      row.operationalStatus === "JEDA" || row.operationalStatus === "TUTUP"
        ? row.operationalStatus
        : "BUKA";
    const stats = countWaitAndCall(row.id);
    defaults[row.id] = {
      attractionId: row.id,
      displayName: row.displayName,
      operationalStatus: status,
      activeBatchCode: row.activeBatchCode,
      updatedAt: row.updatedAt.toISOString(),
      ...stats,
      estimatedWaitMinutes: status === "BUKA" ? stats.estimatedWaitMinutes : 0,
      ...(row.id === "adventure-ropes"
        ? {
            weatherSuspended: weather.adventureRopesRainSuspended,
            weatherNotice: weather.rainWarningMessageId,
          }
        : {}),
    };
  }
  return defaults;
}

export async function listAccounts(): Promise<DbAccountPublic[]> {
  const accounts = await prisma.account.findMany({
    where: {
      NOT: { id: { startsWith: "guest-" } },
    },
    include: { tickets: { select: { queueStatus: true } } },
    orderBy: { createdAt: "asc" },
  });

  return accounts.map((acc) => ({
    id: acc.id,
    username: acc.username,
    fullName: acc.fullName,
    email: acc.email,
    phone: acc.phone,
    isGuest: acc.isGuest,
    createdAt: acc.createdAt.toISOString(),
    updatedAt: acc.updatedAt.toISOString(),
    activeTicketCount: acc.tickets.filter((t) => t.queueStatus !== "used")
      .length,
    historyTicketCount: acc.tickets.filter((t) => t.queueStatus === "used")
      .length,
  }));
}

export async function listNonGuestAccounts(): Promise<DbAccountPublic[]> {
  const accounts = await prisma.account.findMany({
    where: { isGuest: false },
    include: { tickets: { select: { queueStatus: true } } },
    orderBy: { createdAt: "asc" },
  });

  return accounts.map((acc) => ({
    id: acc.id,
    username: acc.username,
    fullName: acc.fullName,
    email: acc.email,
    phone: acc.phone,
    isGuest: acc.isGuest,
    createdAt: acc.createdAt.toISOString(),
    updatedAt: acc.updatedAt.toISOString(),
    activeTicketCount: acc.tickets.filter((t) => t.queueStatus !== "used")
      .length,
    historyTicketCount: acc.tickets.filter((t) => t.queueStatus === "used")
      .length,
  }));
}

export async function ensureGuestAccountForSession(
  guestSessionId: string
): Promise<{
  account: DbAccountPublic | null;
  activeTickets: DbVisitorTicket[];
  historyTickets: DbVisitorTicket[];
}> {
  const accountId = `guest-${guestSessionId}`;
  const shortId = guestSessionId.slice(0, 8);
  const animalIdentity = generateAnimalGuestIdentity(guestSessionId);
  await prisma.account.upsert({
    where: { id: accountId },
    update: {},
    create: {
      id: accountId,
      username: animalIdentity.username,
      fullName: animalIdentity.fullName,
      email: `guest.${shortId}@guest.sqpqueue.local`,
      phone: "",
      passwordHash: "guest-session-locked",
      isGuest: true,
    },
  });
  return getAccountWithTickets(accountId);
}

export async function upsertGoogleLinkedAccount(input: {
  email: string;
  name?: string | undefined;
  providerAccountId: string;
}): Promise<{ id: string; username: string; fullName: string; email: string }> {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.account.findFirst({
    where: {
      isGuest: false,
      email: { equals: email, mode: "insensitive" },
    },
    select: { id: true, username: true, fullName: true, email: true },
  });
  if (existing) {
    return existing;
  }

  const rawBase = (input.name || email.split("@")[0] || "visitor")
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .slice(0, 22);
  const baseUsername = rawBase.length >= 3 ? rawBase : `visitor_${rawBase || "sqp"}`;
  const usernameTaken = await prisma.account.findFirst({
    where: { username: { equals: baseUsername, mode: "insensitive" } },
    select: { id: true },
  });
  const suffix = input.providerAccountId.slice(-4) || Math.random().toString(36).slice(2, 6);
  const username = usernameTaken ? `${baseUsername}_${suffix}` : baseUsername;
  const fullName = input.name?.trim() || email.split("@")[0] || username;

  return prisma.account.create({
    data: {
      id: `acc-g-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      username,
      fullName,
      email,
      phone: "",
      passwordHash: "google-oauth-linked",
      isGuest: false,
    },
    select: { id: true, username: true, fullName: true, email: true },
  });
}

export async function migrateGuestTicketsToAccount(
  guestAccountId: string,
  targetAccountId: string
): Promise<{ migratedCount: number }> {
  if (!guestAccountId || !targetAccountId || guestAccountId === targetAccountId) {
    return { migratedCount: 0 };
  }

  return prisma.$transaction(async (tx) => {
    const targetAccount = await tx.account.findUnique({
      where: { id: targetAccountId },
      select: { id: true, username: true, isGuest: true },
    });
    if (!targetAccount) {
      return { migratedCount: 0 };
    }

    const holderName = targetAccount.isGuest ? "Guest" : targetAccount.username;
    const movedTickets = await tx.visitorTicket.updateMany({
      where: { accountId: guestAccountId },
      data: {
        accountId: targetAccount.id,
        holderName,
      },
    });

    await tx.workerQrTicket.updateMany({
      where: { claimedByAccountId: guestAccountId },
      data: { claimedByAccountId: targetAccount.id },
    });

    return { migratedCount: movedTickets.count };
  });
}

export async function getAccountWithTickets(accountId: string): Promise<{
  account: DbAccountPublic | null;
  activeTickets: DbVisitorTicket[];
  historyTickets: DbVisitorTicket[];
}> {
  await getParkTicketingSettings();
  const found = await prisma.account.findUnique({
    where: { id: accountId },
    include: {
      tickets: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!found) {
    return { account: null, activeTickets: [], historyTickets: [] };
  }

  const mapped = await enrichTicketsWithQueueCallState(
    found.tickets.map(mapDbVisitorTicket)
  );
  const activeTickets = mapped.filter((t) => t.queueStatus !== "used");
  const historyTickets = mapped.filter((t) => t.queueStatus === "used");

  return {
    account: {
      id: found.id,
      username: found.username,
      fullName: found.fullName,
      email: found.email,
      phone: found.phone,
      isGuest: found.isGuest,
      createdAt: found.createdAt.toISOString(),
      updatedAt: found.updatedAt.toISOString(),
      activeTicketCount: activeTickets.length,
      historyTicketCount: historyTickets.length,
    },
    activeTickets,
    historyTickets,
  };
}

export async function registerAccount(input: {
  username: string;
  fullName?: string | undefined;
  email: string;
  phone?: string | undefined;
  password: string;
}): Promise<{
  ok: boolean;
  error?: string | undefined;
  account?: DbAccountPublic | undefined;
  activeTickets?: DbVisitorTicket[] | undefined;
  historyTickets?: DbVisitorTicket[] | undefined;
}> {
  const username = input.username.trim();
  const email = input.email.trim().toLowerCase();
  const phone = (input.phone || "").trim();
  const password = input.password;

  if (!username || username.length < 3) {
    return { ok: false, error: "Username minimal 3 karakter." };
  }
  if (!email || !email.includes("@")) {
    return { ok: false, error: "Email tidak valid." };
  }
  if (
    !password ||
    password.length < 8 ||
    !/[a-zA-Z]/.test(password) ||
    !/\d/.test(password)
  ) {
    return {
      ok: false,
      error: "Password minimal 8 karakter dan mengandung huruf dan angka.",
    };
  }

  const duplicate = await prisma.account.findFirst({
    where: {
      isGuest: false,
      OR: [
        { username: { equals: username, mode: "insensitive" } },
        { email: { equals: email, mode: "insensitive" } },
      ],
    },
  });

  if (duplicate) {
    return {
      ok: false,
      error: "Username atau email sudah terdaftar di database.",
    };
  }

  const created = await prisma.account.create({
    data: {
      id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      username,
      fullName: (input.fullName || username).trim(),
      email,
      phone: phone || "+62 812-0000-0000",
      passwordHash: password,
      isGuest: false,
    },
  });

  return {
    ok: true,
    account: {
      id: created.id,
      username: created.username,
      fullName: created.fullName,
      email: created.email,
      phone: created.phone,
      isGuest: created.isGuest,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
      activeTicketCount: 0,
      historyTicketCount: 0,
    },
    activeTickets: [],
    historyTickets: [],
  };
}

export async function loginAccount(input: {
  identifier?: string | undefined;
  password?: string | undefined;
  accountId?: string | undefined;
  bypassPassword?: boolean | undefined;
}): Promise<{
  ok: boolean;
  error?: string | undefined;
  account?: DbAccountPublic | undefined;
  activeTickets?: DbVisitorTicket[] | undefined;
  historyTickets?: DbVisitorTicket[] | undefined;
}> {
  let found = null;
  if (input.accountId) {
    found = await prisma.account.findUnique({
      where: { id: input.accountId },
      include: { tickets: { orderBy: { createdAt: "desc" } } },
    });
  } else if (input.identifier) {
    const id = input.identifier.trim();
    found = await prisma.account.findFirst({
      where: {
        isGuest: false,
        OR: [
          { username: { equals: id, mode: "insensitive" } },
          { email: { equals: id, mode: "insensitive" } },
        ],
      },
      include: { tickets: { orderBy: { createdAt: "desc" } } },
    });
  }

  if (!found) {
    return { ok: false, error: "Akun tidak ditemukan di database." };
  }

  if (!found.isGuest && !input.bypassPassword) {
    if (!input.password || found.passwordHash !== input.password) {
      return { ok: false, error: "Username/email atau password salah." };
    }
  }

  await getParkTicketingSettings();
  const mapped = await enrichTicketsWithQueueCallState(
    found.tickets.map(mapDbVisitorTicket)
  );
  const activeTickets = mapped.filter((t) => t.queueStatus !== "used");
  const historyTickets = mapped.filter((t) => t.queueStatus === "used");

  return {
    ok: true,
    account: {
      id: found.id,
      username: found.username,
      fullName: found.fullName,
      email: found.email,
      phone: found.phone,
      isGuest: found.isGuest,
      createdAt: found.createdAt.toISOString(),
      updatedAt: found.updatedAt.toISOString(),
      activeTicketCount: activeTickets.length,
      historyTicketCount: historyTickets.length,
    },
    activeTickets,
    historyTickets,
  };
}

export async function updateAccountProfile(input: {
  accountId: string;
  username?: string | undefined;
  fullName?: string | undefined;
  email?: string | undefined;
  phone?: string | undefined;
  currentPassword?: string | undefined;
  newPassword?: string | undefined;
}): Promise<{
  ok: boolean;
  error?: string | undefined;
  account?: DbAccountPublic | undefined;
}> {
  const existing = await prisma.account.findUnique({
    where: { id: input.accountId },
  });
  if (!existing) {
    return { ok: false, error: "Akun tidak ditemukan." };
  }
  if (existing.isGuest) {
    return { ok: false, error: "Akun Guest tidak dapat diubah." };
  }

  const updateData: {
    username?: string;
    fullName?: string;
    email?: string;
    phone?: string;
    passwordHash?: string;
  } = {};

  if (input.newPassword !== undefined) {
    if (
      input.currentPassword !== undefined &&
      existing.passwordHash !== input.currentPassword
    ) {
      return { ok: false, error: "Password saat ini salah." };
    }
    if (input.newPassword.length < 8) {
      return { ok: false, error: "Password baru minimal 8 karakter." };
    }
    updateData.passwordHash = input.newPassword;
  }

  if (input.username && input.username.trim()) {
    updateData.username = input.username.trim();
  }
  if (input.fullName && input.fullName.trim()) {
    updateData.fullName = input.fullName.trim();
  }
  if (input.email && input.email.trim()) {
    updateData.email = input.email.trim().toLowerCase();
  }
  if (input.phone !== undefined) {
    updateData.phone = input.phone.trim();
  }

  const updated = await prisma.account.update({
    where: { id: existing.id },
    data: updateData,
    include: { tickets: { select: { queueStatus: true } } },
  });

  if (updateData.username) {
    await prisma.visitorTicket.updateMany({
      where: { accountId: existing.id, queueStatus: { not: "used" } },
      data: { holderName: updateData.username },
    });
  }

  return {
    ok: true,
    account: {
      id: updated.id,
      username: updated.username,
      fullName: updated.fullName,
      email: updated.email,
      phone: updated.phone,
      isGuest: updated.isGuest,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      activeTicketCount: updated.tickets.filter((t) => t.queueStatus !== "used")
        .length,
      historyTicketCount: updated.tickets.filter(
        (t) => t.queueStatus === "used"
      ).length,
    },
  };
}

export async function listWorkerQrTicketsWithPng(
  origin?: string,
  attractionId?: WorkerQrAttractionId
): Promise<WorkerQrTicketRecord[]> {
  await expireStaleWorkerQrs(attractionId);

  const rows = await prisma.workerQrTicket.findMany({
    ...(attractionId ? { where: { attractionId } } : {}),
    include: {
      claimedByAccount: { select: { username: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const base = normalizeLanOrigin(origin);
  const claimCodes = rows.map((r) => r.claimCode);
  const visitorRows =
    claimCodes.length > 0
      ? await prisma.visitorTicket.findMany({
          where: { claimCode: { in: claimCodes } },
          select: { claimCode: true, queueStatus: true },
        })
      : [];
  const visitorStatusMap = new Map<string, TicketQueueStatus>();
  for (const v of visitorRows) {
    if (v.claimCode) {
      visitorStatusMap.set(v.claimCode, v.queueStatus as TicketQueueStatus);
    }
  }

  const results: WorkerQrTicketRecord[] = [];
  for (const r of rows) {
    const filePath = path.join(
      resolveWebRootDir(),
      "public",
      "qr_codes",
      `${r.claimCode}.png`
    );
    let qrImageUrl = `/qr_codes/${r.claimCode}.png`;
    let claimUrl = `${base}/?claim=${encodeURIComponent(r.claimCode)}`;
    if (!fs.existsSync(filePath)) {
      const gen = await generateWorkerQrPngFile(r.claimCode, origin);
      qrImageUrl = gen.qrImageUrl;
      claimUrl = gen.claimUrl;
    }

    const attrId: WorkerQrAttractionId =
      r.attractionId === "adventure-ropes" ? "adventure-ropes" : "sqp-express";
    const status: WorkerQrStatus =
      r.status === "CLAIMED" || r.status === "EXPIRED" ? r.status : "AVAILABLE";

    results.push({
      id: r.id,
      claimCode: r.claimCode,
      posReceiptNumber: r.posReceiptNumber,
      attractionId: attrId,
      attractionName: r.attractionName,
      activityName:
        attrId === "sqp-express"
          ? "SQP Express"
          : r.activityName === "Roll Glider Only"
            ? "Roll Glider Only"
            : r.activityName === "Adventure Ropes"
              ? "Adventure Ropes"
              : "Roll Glider",
      bundlingName: r.bundlingName ?? undefined,
      creationSource:
        (r.creationSource as QrCreationSource) ||
        (r.bundlingName ? "BUNDLING_MANUAL" : "POS_MANUAL"),
      adultCount: r.adultCount,
      childCount: r.childCount,
      totalParticipants: r.totalParticipants,
      status,
      qrImageUrl,
      claimUrl,
      issuedByWorker: r.issuedByWorker,
      claimedByAccountId: r.claimedByAccountId ?? undefined,
      claimedByUsername: r.claimedByAccount
        ? r.claimedByAccount.username
        : undefined,
      createdAt: r.createdAt.toISOString(),
      claimedAt: r.claimedAt ? r.claimedAt.toISOString() : undefined,
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : undefined,
      visitorQueueStatus: visitorStatusMap.get(r.claimCode),
    });
  }

  return results;
}

export async function createWorkerQrTicket(input: {
  posReceiptNumber?: string | undefined;
  attractionId: string;
  adultCount: number;
  childCount: number;
  bundlingName?: string | undefined;
  creationSource?: QrCreationSource | undefined;
  ropesActivityScope?: RopesTicketScope | undefined;
  issuedByWorker?: string | undefined;
  staffAccountId?: string | undefined;
}): Promise<{
  ok: boolean;
  statusCode?: number | undefined;
  error?: string | undefined;
  qr?: WorkerQrTicketRecord | undefined;
}> {
  if (!isQrCapableAttraction(input.attractionId)) {
    return {
      ok: false,
      statusCode: 403,
      error:
        "Pembuatan QR Petugas hanya berlaku untuk wahana SQP Express dan Roll Glider (Wall Climbing memakai Free Pass visitor).",
    };
  }

  if (input.attractionId === "adventure-ropes") {
    const weather = await getParkWeatherSettings();
    if (weather.adventureRopesRainSuspended) {
      return {
        ok: false,
        statusCode: 409,
        error: `${weather.rainWarningMessageId} Penerbitan QR dihentikan sementara hingga hujan reda.`,
      };
    }
  }

  const policy = await getParkTicketingSettings();
  const now = new Date();
  if (policy.timeBasedTicketingEnabled && isPastParkCloseWib(now)) {
    return {
      ok: false,
      statusCode: 400,
      error: `Jam operasional penerbitan QR hari ini sudah tutup pada ${formatParkCloseLabelWib(
        now
      )}. Tiket QR baru tidak dapat diterbitkan setelah wahana tutup.`,
    };
  }

  const attractionId: WorkerQrAttractionId = input.attractionId;
  const adultCount = Math.max(0, Math.floor(Number(input.adultCount) || 0));
  const childCount = Math.max(0, Math.floor(Number(input.childCount) || 0));
  const totalParticipants = adultCount + childCount;

  if (totalParticipants <= 0) {
    return {
      ok: false,
      statusCode: 400,
      error: "Minimal harus ada 1 peserta.",
    };
  }

  const rideCfg = await prisma.rideOperationalConfig.findUnique({
    where: { id: attractionId },
  });
  const capCfg = resolveParticipantCapConfig(attractionId, rideCfg ?? undefined);
  if (totalParticipants > capCfg.maxParticipantsCap) {
    return {
      ok: false,
      statusCode: 400,
      error: `Jumlah peserta (${totalParticipants}) melebihi batas maksimal ${capCfg.maxParticipantsCap} peserta per struk untuk ${RIDE_METADATA[attractionId].activityName}.`,
    };
  }

  const rawReceipt = (input.posReceiptNumber || "").trim().toUpperCase();
  const bundling = input.bundlingName?.trim();
  const resolvedSource: QrCreationSource = bundling
    ? "BUNDLING_MANUAL"
    : input.creationSource === "POS_OCR" ||
        input.creationSource === "ADMIN_MANUAL" ||
        input.creationSource === "POS_MANUAL"
      ? input.creationSource
      : "POS_MANUAL";
  const sourceLabel =
    resolvedSource === "POS_OCR"
      ? "Struk POS (OCR)"
      : resolvedSource === "BUNDLING_MANUAL"
        ? "Manual Bundling"
        : resolvedSource === "ADMIN_MANUAL"
          ? "Manual Superadmin"
          : "Input Manual POS";
  const totalExistingCount = await prisma.workerQrTicket.count();
  const seq = totalExistingCount + 1;
  const posReceiptNumber =
    rawReceipt ||
    (bundling ? `BNDL-${String(seq).padStart(4, "0")}` : "");

  if (!posReceiptNumber) {
    return {
      ok: false,
      statusCode: 400,
      error: "Nomor struk POS wajib diisi atau pilih paket bundling.",
    };
  }

  const alreadyIssued = await prisma.workerQrTicket.findUnique({
    where: {
      posReceiptNumber_attractionId: {
        posReceiptNumber,
        attractionId,
      },
    },
  });

  if (alreadyIssued) {
    return {
      ok: false,
      statusCode: 409,
      error: `Nomor struk POS "${posReceiptNumber}" sudah pernah diterbitkan QR (${alreadyIssued.claimCode}). Satu nomor struk tidak boleh diterbitkan dua kali.`,
    };
  }

  const cleanCode = posReceiptNumber.replace(/[^A-Z0-9]/g, "") || "0000";
  const rideTag = attractionId === "sqp-express" ? "EXPRESS" : "ROPE";
  const claimCode = `SQP-CLAIM-${cleanCode}-${rideTag}-${String(seq).padStart(
    5,
    "0"
  )}`;
  const expiresAt = policy.timeBasedTicketingEnabled
    ? computeSameDayExpiryWib(now)
    : null;

  const resolvedActivityName: WorkerQrTicketRecord["activityName"] =
    attractionId === "sqp-express"
      ? "SQP Express"
      : input.ropesActivityScope === "roll-glider-only"
        ? "Roll Glider Only"
        : "Adventure Ropes";

  const created = await prisma.$transaction(async (tx) => {
    const qrRow = await tx.workerQrTicket.create({
      data: {
        claimCode,
        posReceiptNumber,
        attractionId,
        attractionName:
          attractionId === "sqp-express"
            ? "SQP Express"
            : resolvedActivityName === "Roll Glider Only"
              ? "Adventure Ropes (Roll Glider)"
              : "Adventure Ropes",
        activityName: resolvedActivityName,
        bundlingName: bundling || null,
        creationSource: resolvedSource,
        adultCount,
        childCount,
        totalParticipants,
        status: "AVAILABLE",
        issuedByWorker:
          input.issuedByWorker ||
          (attractionId === "sqp-express"
            ? "kevin.sqp"
            : "raka.rope"),
        expiresAt,
      },
    });

    await tx.workerActivityLog.create({
      data: {
        attractionId,
        staffAccountId: input.staffAccountId ?? null,
        category: "QR_ISSUED",
        referenceCode: `REF-${posReceiptNumber}`,
        summary: `Tiket QR ${resolvedActivityName} diterbitkan (${totalParticipants} peserta) · Sumber: ${sourceLabel}`,
        statusBadge: "AVAILABLE",
        metadataJson: JSON.stringify({
          claimCode,
          posReceiptNumber,
          creationSource: resolvedSource,
          activityName: resolvedActivityName,
          adultCount,
          childCount,
          expiresAt: expiresAt ? expiresAt.toISOString() : null,
        }),
      },
    });

    return qrRow;
  });

  return {
    ok: true,
    qr: {
      id: created.id,
      claimCode: created.claimCode,
      posReceiptNumber: created.posReceiptNumber,
      attractionId,
      attractionName: created.attractionName,
      activityName: resolvedActivityName,
      bundlingName: created.bundlingName ?? undefined,
      creationSource: resolvedSource,
      adultCount: created.adultCount,
      childCount: created.childCount,
      totalParticipants: created.totalParticipants,
      status: "AVAILABLE",
      issuedByWorker: created.issuedByWorker,
      createdAt: created.createdAt.toISOString(),
      expiresAt: created.expiresAt ? created.expiresAt.toISOString() : undefined,
    },
  };
}

export async function claimWorkerQrToAccount(input: {
  claimCode: string;
  accountId: string;
}): Promise<{
  ok: boolean;
  statusCode?: number | undefined;
  error?: string | undefined;
  qr?: WorkerQrTicketRecord | undefined;
  ticket?: DbVisitorTicket | undefined;
  activeTickets?: DbVisitorTicket[] | undefined;
  historyTickets?: DbVisitorTicket[] | undefined;
}> {
  const normalizedCode = input.claimCode.trim().toUpperCase();
  if (!normalizedCode) {
    return {
      ok: false,
      statusCode: 400,
      error: "Kode QR klaim tidak boleh kosong.",
    };
  }

  await expireStaleWorkerQrs();

  const account = await prisma.account.findUnique({
    where: { id: input.accountId },
  });
  if (!account) {
    return {
      ok: false,
      statusCode: 404,
      error: "Akun tidak ditemukan di database.",
    };
  }

  const qr = await prisma.workerQrTicket.findFirst({
    where: {
      OR: [
        { claimCode: { equals: normalizedCode, mode: "insensitive" } },
        { posReceiptNumber: { equals: normalizedCode, mode: "insensitive" } },
      ],
    },
    include: { claimedByAccount: { select: { username: true } } },
  });

  if (!qr) {
    return {
      ok: false,
      statusCode: 404,
      error: `Kode QR "${normalizedCode}" tidak terdaftar di sistem petugas.`,
    };
  }

  const policy = await getParkTicketingSettings();
  const now = new Date();
  if (
    policy.timeBasedTicketingEnabled &&
    (qr.status === "EXPIRED" || isQrExpired(qr.expiresAt, qr.createdAt, now))
  ) {
    if (qr.status === "AVAILABLE") {
      await prisma.workerQrTicket.update({
        where: { id: qr.id },
        data: { status: "EXPIRED" },
      });
    }
    return {
      ok: false,
      statusCode: 410,
      error: `QR "${qr.claimCode}" sudah EXPIRED. Tiket QR SQP hanya berlaku pada hari penerbitan hingga jam tutup (${formatParkCloseLabelWib(
        qr.expiresAt ?? qr.createdAt
      )}).`,
    };
  }

  if (qr.status === "CLAIMED") {
    return {
      ok: false,
      statusCode: 409,
      error: `QR "${qr.claimCode}" sudah diklaim oleh ${
        qr.claimedByAccount?.username || "pengunjung lain"
      } dan tidak dapat digunakan ulang.`,
    };
  }

  const holderName = account.isGuest
    ? account.fullName && account.fullName !== "Guest"
      ? account.fullName
      : generateAnimalGuestIdentity(account.id).fullName
    : account.username;
  const attrId: WorkerQrAttractionId =
    qr.attractionId === "adventure-ropes" ? "adventure-ropes" : "sqp-express";
  const attrMeta = ATTRACTIONS_TICKET_META[attrId];
  const isExpress = attrId === "sqp-express";
  const unitWord = isExpress ? "Passengers" : "Guests";

  const breakdownText =
    qr.adultCount > 0 && qr.childCount > 0
      ? `${qr.adultCount} dewasa · ${qr.childCount} anak`
      : qr.childCount > 0
      ? `${qr.childCount} anak`
      : `${qr.adultCount} dewasa`;

  const position = "-";
  const nodes = ["YOU"];
  const includes = isExpress
    ? [
        `${qr.totalParticipants} passengers (${breakdownText})`,
        "1x Train Ride per Passenger",
        `POS Receipt #${qr.posReceiptNumber}`,
        `Claim QR: ${qr.claimCode}`,
      ]
    : [
        `${qr.totalParticipants} Roll Glider riders (${breakdownText})`,
        "Full safety harness & helmet included",
        `POS Receipt #${qr.posReceiptNumber}`,
        `Claim QR: ${qr.claimCode}`,
      ];

  const validLine2 = policy.timeBasedTicketingEnabled
    ? `08.00 - ${formatParkCloseLabelWib(now).slice(0, 5)}`
    : "24 Jam (Mode Uji)";

  const result = await prisma.$transaction(async (tx) => {
    const claimed = await tx.workerQrTicket.updateMany({
      where: { id: qr.id, status: "AVAILABLE" },
      data: {
        status: "CLAIMED",
        claimedByAccountId: account.id,
        claimedAt: now,
      },
    });
    if (claimed.count !== 1) {
      return null;
    }
    const updatedQr = await tx.workerQrTicket.findUniqueOrThrow({
      where: { id: qr.id },
    });

    const createdTicket = await tx.visitorTicket.create({
      data: {
        id: `tkt-${qr.claimCode.toLowerCase()}-${Date.now()}`,
        accountId: account.id,
        claimCode: qr.claimCode,
        workerQrTicketId: qr.id,
        receiptId: qr.posReceiptNumber,
        orderRef: qr.claimCode,
        attractionId: attrId,
        attractionName: isExpress
          ? "SQP Express"
          : qr.activityName === "Roll Glider Only"
            ? "Adventure Ropes (Roll Glider)"
            : "Adventure Ropes",
        guestSummaryHome:
          qr.totalParticipants === 1
            ? "1 Person"
            : `${qr.totalParticipants} members`,
        guestSummaryMyTickets: `1 Ticket • ${qr.totalParticipants} ${unitWord}`,
        holderName,
        membersLabel: `${qr.totalParticipants} ${
          qr.totalParticipants === 1 ? "Member" : "Members"
        } (${breakdownText})`,
        validDateLine1: formatTodayDateLineWib(now),
        validDateLine2: validLine2,
        includesJson: JSON.stringify(includes),
        queueStatus: "not_joined",
        queuePosition: position,
        queueNodesJson: JSON.stringify(nodes),
        estimatedBoardingTime: "16:30",
        joinedQueueAt: formatTimeDotWib(now),
        expiresAt: policy.timeBasedTicketingEnabled
          ? (qr.expiresAt ?? computeSameDayExpiryWib(now))
          : null,
      },
    });

    await tx.workerActivityLog.create({
      data: {
        attractionId: attrId,
        category: "QR_CLAIMED",
        referenceCode: `REF-${qr.posReceiptNumber}`,
        summary: `QR diklaim oleh ${holderName} (${qr.totalParticipants} peserta)`,
        statusBadge: "CLAIMED",
        metadataJson: JSON.stringify({
          claimCode: qr.claimCode,
          holderName,
        }),
      },
    });

    return { updatedQr, createdTicket };
  });

  if (!result) {
    return {
      ok: false,
      statusCode: 409,
      error: `QR "${qr.claimCode}" sudah diklaim dan tidak dapat digunakan ulang.`,
    };
  }

  const details = await getAccountWithTickets(account.id);

  return {
    ok: true,
    qr: {
      id: result.updatedQr.id,
      claimCode: result.updatedQr.claimCode,
      posReceiptNumber: result.updatedQr.posReceiptNumber,
      attractionId: attrId,
      attractionName: result.updatedQr.attractionName,
      activityName:
        attrId === "sqp-express"
          ? "SQP Express"
          : result.updatedQr.activityName === "Roll Glider Only"
            ? "Roll Glider Only"
            : result.updatedQr.activityName === "Adventure Ropes"
              ? "Adventure Ropes"
              : "Roll Glider",
      bundlingName: result.updatedQr.bundlingName ?? undefined,
      adultCount: result.updatedQr.adultCount,
      childCount: result.updatedQr.childCount,
      totalParticipants: result.updatedQr.totalParticipants,
      status: "CLAIMED",
      issuedByWorker: result.updatedQr.issuedByWorker,
      claimedByAccountId: account.id,
      claimedByUsername: holderName,
      createdAt: result.updatedQr.createdAt.toISOString(),
      claimedAt: result.updatedQr.claimedAt
        ? result.updatedQr.claimedAt.toISOString()
        : undefined,
      expiresAt: result.updatedQr.expiresAt
        ? result.updatedQr.expiresAt.toISOString()
        : undefined,
    },
    ticket:
      details.activeTickets.find((t) => t.id === result.createdTicket.id) ?? {
        ...mapDbVisitorTicket(result.createdTicket),
        myTicketsIllustration: attrMeta.ticketIllustration,
        myTicketsBg: attrMeta.ticketCardBg,
      },
    activeTickets: details.activeTickets,
    historyTickets: details.historyTickets,
  };
}

export async function addTicketsToAccount(input: {
  accountId: string;
  tickets: VisitorTicket[];
}): Promise<{
  ok: boolean;
  error?: string | undefined;
  activeTickets?: DbVisitorTicket[] | undefined;
  historyTickets?: DbVisitorTicket[] | undefined;
}> {
  const account = await prisma.account.findUnique({
    where: { id: input.accountId },
  });
  if (!account) {
    return { ok: false, error: "Akun tidak ditemukan." };
  }

  const policy = await getParkTicketingSettings();
  const now = new Date();
  const sameDayExpiry = policy.timeBasedTicketingEnabled
    ? computeSameDayExpiryWib(now)
    : null;
  const holderName = account.isGuest
    ? account.fullName && account.fullName !== "Guest"
      ? account.fullName
      : generateAnimalGuestIdentity(account.id).fullName
    : account.username;

  for (let i = 0; i < input.tickets.length; i++) {
    const t = input.tickets[i];
    if (!t) continue;
    await prisma.visitorTicket.create({
      data: {
        id: `tkt-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        accountId: account.id,
        receiptId: t.receiptId,
        orderRef: t.orderRef ?? null,
        attractionId: t.attractionId,
        attractionName: t.attractionName,
        guestSummaryHome: t.guestSummaryHome,
        guestSummaryMyTickets: t.guestSummaryMyTickets,
        holderName,
        membersLabel: t.membersLabel,
        validDateLine1: t.validDateLine1,
        validDateLine2: t.validDateLine2,
        includesJson: JSON.stringify(t.includes),
        queueStatus: t.queueStatus || "not_joined",
        queuePosition: t.queuePosition,
        queueNodesJson: JSON.stringify(t.queueNodes),
        estimatedBoardingTime: t.estimatedBoardingTime,
        joinedQueueAt: t.joinedQueueAt,
        usedDateText: t.usedDateText ?? null,
        expiresAt: sameDayExpiry,
      },
    });
  }

  const details = await getAccountWithTickets(account.id);
  return {
    ok: true,
    activeTickets: details.activeTickets,
    historyTickets: details.historyTickets,
  };
}

export async function updateAccountTicketAction(input: {
  accountId: string;
  ticketId: string;
  action:
    | "join_queue"
    | "toggle_queue"
    | "leave_queue"
    | "use_ticket"
    | "complete_sub_activity"
    | "finish_ropes_early";
  subActivityId?: AdventureRopesSubId | undefined;
  partySize?: number | undefined;
}): Promise<{
  ok: boolean;
  statusCode?: number | undefined;
  error?: string | undefined;
  ticket?: DbVisitorTicket | undefined;
  activeTickets?: DbVisitorTicket[] | undefined;
  historyTickets?: DbVisitorTicket[] | undefined;
}> {
  const target = await prisma.visitorTicket.findFirst({
    where: { id: input.ticketId, accountId: input.accountId },
  });
  if (!target) {
    return {
      ok: false,
      statusCode: 404,
      error: "Tiket tidak ditemukan di akun ini.",
    };
  }

  const linkedQr = target.workerQrTicketId
    ? await prisma.workerQrTicket.findUnique({
        where: { id: target.workerQrTicketId },
        select: {
          adultCount: true,
          childCount: true,
          totalParticipants: true,
          activityName: true,
        },
      })
    : null;
  const participantInfo = resolveTicketParticipantInfo(
    target,
    linkedQr ?? undefined
  );
  const policy = await getParkTicketingSettings();
  const now = new Date();
  const isRopesTicket = target.attractionId === "adventure-ropes";
  const requestedSub: AdventureRopesSubId | undefined = isRopesTicket
    ? (input.subActivityId ?? "roll-glider")
    : undefined;

  const isLeaving =
    input.action === "leave_queue" ||
    (input.action === "toggle_queue" &&
      !isRopesTicket &&
      target.queueStatus === "in_queue");

  const isJoining =
    input.action === "join_queue" ||
    (input.action === "toggle_queue" && !isLeaving);

  if (isJoining) {
    if (target.queueStatus === "used") {
      return {
        ok: false,
        statusCode: 409,
        error: "Tiket sudah diredeem dan tidak dapat masuk antrean lagi.",
      };
    }
    if (
      policy.timeBasedTicketingEnabled &&
      target.expiresAt &&
      isQrExpired(target.expiresAt, target.createdAt, now)
    ) {
      return {
        ok: false,
        statusCode: 400,
        error: `Tiket ini sudah EXPIRED (${formatParkCloseLabelWib(
          target.expiresAt
        )}). Tidak dapat bergabung ke antrean.`,
      };
    }

    const rideCfg = await prisma.rideOperationalConfig.findUnique({
      where: { id: target.attractionId },
    });
    if (rideCfg?.operationalStatus === "JEDA") {
      return {
        ok: false,
        statusCode: 409,
        error: `Antrean ${rideCfg.displayName} sedang DIJEDA oleh petugas. Pengunjung baru belum dapat bergabung ke antrean.`,
      };
    }
    if (rideCfg?.operationalStatus === "TUTUP") {
      return {
        ok: false,
        statusCode: 409,
        error: `Antrean ${rideCfg.displayName} sudah DITUTUP oleh petugas.`,
      };
    }
    if (isRopesTicket) {
      const weather = await getParkWeatherSettings();
      if (weather.adventureRopesRainSuspended) {
        return {
          ok: false,
          statusCode: 409,
          error: weather.rainWarningMessageId,
        };
      }
      const subId = requestedSub ?? "roll-glider";
      const completed = parseJsonStringArray(
        target.completedSubActivitiesJson ?? "[]"
      );
      if (completed.includes(subId)) {
        return {
          ok: false,
          statusCode: 409,
          error: "Aktivitas ini sudah selesai di-redeem pada tiket Anda.",
        };
      }
      const courseDefaults = getSubCourseDefaults(subId, participantInfo);
      if (!courseDefaults.eligible) {
        return {
          ok: false,
          statusCode: 400,
          error:
            courseDefaults.ineligibleReason ||
            "Aktivitas ini tidak tersedia untuk komposisi tiket Anda.",
        };
      }
    }
  }

  let updatedRow = target;

  if (isLeaving) {
    const filterIds = isRopesTicket
      ? getStationQueryFilterIds("adventure-ropes", requestedSub ?? "roll-glider")
      : [target.attractionId];
    updatedRow = await prisma.$transaction(async (tx) => {
      await tx.workerQueueEntry.deleteMany({
        where: {
          visitorTicketId: target.id,
          attractionId: { in: filterIds },
          status: { in: ["QUEUED", "CALLED"] },
        },
      });
      const remainingActive = await tx.workerQueueEntry.count({
        where: {
          visitorTicketId: target.id,
          status: { in: ["QUEUED", "CALLED"] },
        },
      });
      return tx.visitorTicket.update({
        where: { id: target.id },
        data: {
          queueStatus: remainingActive > 0 ? "in_queue" : "not_joined",
          ...(remainingActive === 0 ? { queuePosition: "-", joinedQueueAt: "" } : {}),
        },
      });
    });
  } else if (isJoining) {
    const attrId: AttractionId = isValidAttractionId(target.attractionId)
      ? target.attractionId
      : "sqp-express";
    const stationId = isRopesTicket
      ? toRopesStationQueueId(requestedSub ?? "roll-glider")
      : attrId;
    const filterIds = isRopesTicket
      ? getStationQueryFilterIds("adventure-ropes", requestedSub ?? "roll-glider")
      : [attrId];
    const stationMeta = STATION_QUEUE_META[stationId];

    let joinPartySize = Math.max(1, participantInfo.totalParticipants);
    if (isRopesTicket) {
      const courseDefaults = getSubCourseDefaults(
        requestedSub ?? "roll-glider",
        participantInfo
      );
      const requestedSize =
        input.partySize !== undefined && Number.isFinite(Number(input.partySize))
          ? Math.floor(Number(input.partySize))
          : courseDefaults.defaultPartySize;
      joinPartySize = Math.max(
        1,
        Math.min(courseDefaults.maxPartySize, requestedSize)
      );
    }

    const existingEntry = await prisma.workerQueueEntry.findFirst({
      where: {
        visitorTicketId: target.id,
        attractionId: { in: filterIds },
        status: { in: ["QUEUED", "CALLED"] },
      },
    });

    if (!existingEntry) {
      const visitMode = await resolveEffectiveRideVisitMode(attrId);
      const batchCapacity = Math.max(1, visitMode.activeBatchCapacity || 10);
      updatedRow = await prisma.$transaction(async (tx) => {
        const allocated = await allocateNextQueueTicketNumber(tx, {
          stationId,
          partySize: joinPartySize,
          batchCapacity,
          now,
        });
        const ticketNo = allocated.ticketNumber;
        const batchLabel = allocated.batchCode;

        await tx.workerQueueEntry.create({
          data: {
            attractionId: stationId,
            batchCode: batchLabel,
            ticketNumber: ticketNo,
            participantName: target.holderName || "Visitor",
            partySize: joinPartySize,
            status: "QUEUED",
            visitorTicketId: target.id,
          },
        });

        return tx.visitorTicket.update({
          where: { id: target.id },
          data: {
            queueStatus: "in_queue",
            joinedQueueAt: formatTimeDotWib(now),
            queuePosition: ticketNo,
          },
        });
      });
    } else {
      updatedRow = await prisma.visitorTicket.update({
        where: { id: target.id },
        data: { queueStatus: "in_queue" },
      });
    }
  } else if (input.action === "use_ticket") {
    const activeEntry = await prisma.workerQueueEntry.findFirst({
      where: {
        visitorTicketId: target.id,
        status: { in: ["QUEUED", "CALLED"] },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!activeEntry || target.queueStatus !== "in_queue") {
      return {
        ok: false,
        statusCode: 409,
        error:
          "Tiket belum berada dalam antrean aktif (atau giliran sebelumnya terlewat). Silakan gabung antrean kembali terlebih dahulu.",
      };
    }
    if (activeEntry.status !== "CALLED") {
      return {
        ok: false,
        statusCode: 409,
        error:
          "Giliran Anda belum dipanggil petugas. Mohon tunggu hingga status tiket menjadi Dipanggil (CALLED).",
      };
    }

    const redeemedTicket = await prisma.$transaction(async (tx) => {
      const redeemed = await tx.visitorTicket.updateMany({
        where: {
          id: target.id,
          accountId: input.accountId,
          queueStatus: "in_queue",
        },
        data: {
          queueStatus: "used",
          usedDateText: formatShortUsedDateWib(now),
          usedAt: now,
          estimatedBoardingTime: formatTimeColonWib(now),
        },
      });
      if (redeemed.count !== 1) {
        return null;
      }
      await tx.workerQueueEntry.updateMany({
        where: { visitorTicketId: target.id, status: { in: ["QUEUED", "CALLED"] } },
        data: { status: "COMPLETED", completedAt: now },
      });
      return tx.visitorTicket.findUniqueOrThrow({ where: { id: target.id } });
    });
    if (!redeemedTicket) {
      return {
        ok: false,
        statusCode: 409,
        error: "Tiket sudah diredeem atau tidak lagi berada dalam antrean aktif.",
      };
    }
    updatedRow = redeemedTicket;
  } else if (input.action === "complete_sub_activity") {
    const subId = input.subActivityId;
    if (
      subId !== "kiddy-rope" &&
      subId !== "rope-course" &&
      subId !== "roll-glider"
    ) {
      return {
        ok: false,
        statusCode: 400,
        error: "Pilih aktivitas Adventure Ropes yang valid.",
      };
    }
    const filterIds = getStationQueryFilterIds("adventure-ropes", subId);
    const activeSubEntry = await prisma.workerQueueEntry.findFirst({
      where: {
        visitorTicketId: target.id,
        attractionId: { in: filterIds },
        status: { in: ["QUEUED", "CALLED"] },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!activeSubEntry) {
      return {
        ok: false,
        statusCode: 409,
        error:
          "Anda belum bergabung dalam antrean wahana ini. Silakan gabung antrean terlebih dahulu.",
      };
    }
    if (activeSubEntry.status !== "CALLED") {
      return {
        ok: false,
        statusCode: 409,
        error:
          "Giliran Anda untuk wahana ini belum dipanggil petugas. Mohon tunggu hingga status menjadi Dipanggil (CALLED).",
      };
    }

    const currentCompleted = parseJsonStringArray(
      target.completedSubActivitiesJson ?? "[]"
    );
    const nextCompleted = currentCompleted.includes(subId)
      ? currentCompleted
      : [...currentCompleted, subId];
    const eligibleCourses = computeEligibleRopesCourses({
      adultCount: participantInfo.adultCount,
      childCount: participantInfo.childCount,
      activityName: linkedQr?.activityName,
    });
    const allEligibleDone = eligibleCourses.every((id) =>
      nextCompleted.includes(id)
    );

    updatedRow = await prisma.$transaction(async (tx) => {
      await tx.workerQueueEntry.update({
        where: { id: activeSubEntry.id },
        data: { status: "COMPLETED", completedAt: now },
      });

      if (allEligibleDone) {
        await tx.workerQueueEntry.updateMany({
          where: {
            visitorTicketId: target.id,
            status: { in: ["QUEUED", "CALLED"] },
          },
          data: { status: "COMPLETED", completedAt: now },
        });
        return tx.visitorTicket.update({
          where: { id: target.id },
          data: {
            completedSubActivitiesJson: JSON.stringify(nextCompleted),
            queueStatus: "used",
            usedDateText: formatShortUsedDateWib(now),
            usedAt: now,
            estimatedBoardingTime: formatTimeColonWib(now),
          },
        });
      }

      const otherActiveCount = await tx.workerQueueEntry.count({
        where: {
          visitorTicketId: target.id,
          status: { in: ["QUEUED", "CALLED"] },
        },
      });
      return tx.visitorTicket.update({
        where: { id: target.id },
        data: {
          completedSubActivitiesJson: JSON.stringify(nextCompleted),
          queueStatus: otherActiveCount > 0 ? "in_queue" : "not_joined",
        },
      });
    });
  } else if (input.action === "finish_ropes_early") {
    const currentCompleted = parseJsonStringArray(
      target.completedSubActivitiesJson ?? "[]"
    );
    if (currentCompleted.length === 0) {
      return {
        ok: false,
        statusCode: 400,
        error:
          "Selesaikan minimal 1 wahana (misal Kiddy Rope atau Rope Course) sebelum mengakhiri tiket.",
      };
    }
    updatedRow = await prisma.$transaction(async (tx) => {
      await tx.workerQueueEntry.updateMany({
        where: { visitorTicketId: target.id, status: { in: ["QUEUED", "CALLED"] } },
        data: { status: "COMPLETED", completedAt: now },
      });
      return tx.visitorTicket.update({
        where: { id: target.id },
        data: {
          queueStatus: "used",
          usedDateText: formatShortUsedDateWib(now),
          usedAt: now,
          estimatedBoardingTime: formatTimeColonWib(now),
        },
      });
    });
  }

  const details = await getAccountWithTickets(input.accountId);
  const enrichedTicket =
    details.activeTickets.find((t) => t.id === updatedRow.id) ??
    details.historyTickets.find((t) => t.id === updatedRow.id) ??
    mapDbVisitorTicket(updatedRow);
  return {
    ok: true,
    ticket: enrichedTicket,
    activeTickets: details.activeTickets,
    historyTickets: details.historyTickets,
  };
}
