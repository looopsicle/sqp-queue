
import { prisma } from "../lib/prisma.js";
import type { Prisma } from "../generated/prisma/client.js";

export type QueueMode =
    | "MANUAL_FIFO"
    | "ROLLING_CAPACITY"
    | "TIMED_ROLLING_CAPACITY";

export type QueueSessionStatus =
    | "SCHEDULED"
    | "ACTIVE"
    | "PAUSED"
    | "COMPLETED"
    | "CANCELLED";

const ACTIVE_SCHEDULE_STATUSES: QueueSessionStatus[] = [
    "SCHEDULED",
    "ACTIVE",
    "PAUSED",
]

const VALID_TRANSITIONS: Record<
    QueueSessionStatus,
    QueueSessionStatus[]
> = {
    SCHEDULED: ["ACTIVE", "CANCELLED"],
    ACTIVE: ["PAUSED", "COMPLETED", "CANCELLED"],
    PAUSED: ["ACTIVE", "COMPLETED", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
}

export class QueueSessionNotFoundError extends Error {
    constructor() {
        super("Queue session was not found.")
        this.name = "QueueSessionNotFoundError"
    }
}

export class AttractionNotFoundError extends Error {
    constructor() {
        super("Attraction was not found.")
        this.name = "AttractionNotFoundError"
    }
}

export class InvalidQueueSessionTimeError extends Error {
    constructor() {
        super("Session start time must be earlier than end time.")
        this.name = "InvalidQueueSessionTimeError"
    }
}

export class InvalidQueueModeConfigurationError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "InvalidQueueModeConfigurationError"
    }
}

export class QueueSessionOverlapError extends Error {
    constructor() {
        super("Another active or scheduled session overlaps this time.")
        this.name = "QueueSessionOverlapError"
    }
}

export class QueueSessionHasEntriesError extends Error {
    constructor() {
        super("Queue session has entries and cannot be deleted.")
        this.name = "QueueSessionHasEntriesError"
    }
}

export class QueueSessionConfigurationLockedError extends Error {
    constructor() {
        super("Queue session configuration cannot be changed after entries have been created.")
        this.name = "QueueSessionConfigurationLockedError"
    }
}

export class InvalidQueueSessionStatusError extends Error {
    constructor() {
        super("Invalid queue session status.")
        this.name = "InvalidQueueSessionStatusError"
    }
}

export class InvalidQueueSessionTransitionError extends Error {
    constructor() {
        super("This queue session status transition is not allowed.")
        this.name = "InvalidQueueSessionTransitionError"
    }
}

export class QueueSessionCannotBeDeletedError extends Error {
    constructor() {
        super("Only SCHEDULED or CANCELLED sessions can be deleted.")
        this.name = "QueueSessionCannotBeDeletedError"
    }
}

function validateSessionTime(startsAt: Date, endsAt: Date) {
    if (
        !Number.isFinite(startsAt.getTime()) ||
        !Number.isFinite(endsAt.getTime()) ||
        startsAt >= endsAt
    ) {
        throw new InvalidQueueSessionTimeError()
    }
}

function validateQueueModeConfiguration(
    queueMode: QueueMode,
    capacity: number,
    maxDurationMinutes: number | null,
) {
    if (!Number.isInteger(capacity) || capacity < 1) {
        throw new InvalidQueueModeConfigurationError(
            "Capacity must be a positive integer.",
        )
    }

    if (queueMode === "MANUAL_FIFO") {
        if (capacity !== 1 || maxDurationMinutes !== null) {
            throw new InvalidQueueModeConfigurationError(
                "MANUAL_FIFO requires capacity 1 and maxDurationMinutes null.",
            )
        }
        return
    }

    if (queueMode === "ROLLING_CAPACITY") {
        if (maxDurationMinutes !== null) {
            throw new InvalidQueueModeConfigurationError(
                "ROLLING_CAPACITY requires maxDurationMinutes null.",
            )
        }
        return
    }

    if (queueMode === "TIMED_ROLLING_CAPACITY") {
        if (
            maxDurationMinutes === null ||
            !Number.isInteger(maxDurationMinutes) ||
            maxDurationMinutes <= 0
        ) {
            throw new InvalidQueueModeConfigurationError(
                "TIMED_ROLLING_CAPACITY requires a positive maxDurationMinutes.",
            )
        }
        return
    }

    throw new InvalidQueueModeConfigurationError(
        "Unsupported queue mode.",
    )
}

function isQueueSessionStatus(
    value: string,
): value is QueueSessionStatus {
    return [
        "SCHEDULED",
        "ACTIVE",
        "PAUSED",
        "COMPLETED",
        "CANCELLED",
    ].includes(value)
}

async function lockQueueSession(
    tx: Prisma.TransactionClient,
    sessionId: string,
) {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM queue_session
        WHERE id = ${sessionId}::uuid
        FOR UPDATE
    `;

    if (rows.length === 0) {
        throw new QueueSessionNotFoundError()
    }
}

async function lockAttraction(
    tx: Prisma.TransactionClient,
    attractionId: string,
) {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM attraction
        WHERE id = ${attractionId}::uuid
        FOR UPDATE
    `;

    if (rows.length === 0) {
        throw new AttractionNotFoundError()
    }
}

async function ensureNoOverlappingSession(
    tx: Prisma.TransactionClient,
    data: {
        attractionId: string;
        startsAt: Date;
        endsAt: Date;
        excludeSessionId?: string;
    },
) {
    console.log("CHECKING QUEUE SESSION OVERLAP")
    console.log({
        attractionId: data.attractionId,
        startsAt: data.startsAt.toISOString(),
        endsAt: data.endsAt.toISOString(),
        excludeSessionId: data.excludeSessionId,
    })
    
    const overlappingSession = await tx.queueSession.findFirst({
        where: {
            attractionId: data.attractionId,
            status: {
                in: ACTIVE_SCHEDULE_STATUSES,
            },
            startsAt: {
                lt: data.endsAt,
            },
            endsAt: {
                gt: data.startsAt,
            },
            ...(data.excludeSessionId
                ? { id: { not: data.excludeSessionId } }
                : {}),
        },
        select: {
            id: true,
        },
    })

    console.log("OVERLAPPING SESSION RESULT:", overlappingSession)

    if (overlappingSession) {
        throw new QueueSessionOverlapError()
    }
}

export async function listQueueSessions(filters?: {
    attractionId?: string;
    status?: QueueSessionStatus;
}) {
    return prisma.queueSession.findMany({
        where: {
            ...(filters?.attractionId
                ? { attractionId: filters.attractionId }
                : {}),
            ...(filters?.status
                ? { status: filters.status }
                : {}),
        },
        orderBy: {
            startsAt: "desc",
        },
        include: {
            attraction: {
                select: {
                    id: true,
                    name: true,
                    category: true,
                    parentAttractionId: true,
                },
            },
            _count: {
                select: {
                    entries: true,
                },
            },
        },
    })
}

export async function findQueueSessionById(id: string) {
    const session = await prisma.queueSession.findUnique({
        where: { id },
        include: {
            attraction: {
                select: {
                    id: true,
                    name: true,
                    category: true,
                    parentAttractionId: true,
                },
            },
            _count: {
                select: {
                    entries: true,
                },
            },
        },
    })

    if (!session) {
        throw new QueueSessionNotFoundError()
    }

    return session
}

export async function createQueueSession(data: {
    attractionId: string;
    queueMode: QueueMode;
    capacity: number;
    maxDurationMinutes: number | null;
    startsAt: Date;
    endsAt: Date;
}) {
    validateSessionTime(data.startsAt, data.endsAt)

    validateQueueModeConfiguration(
        data.queueMode,
        data.capacity,
        data.maxDurationMinutes,
    )

    return prisma.$transaction(async (tx) => {
        // Semua pembuatan sesi untuk attraction yang sama
        // akan terserialisasi melalui row lock ini.
        await lockAttraction(tx, data.attractionId);

        await ensureNoOverlappingSession(tx, {
            attractionId: data.attractionId,
            startsAt: data.startsAt,
            endsAt: data.endsAt,
        })

        return tx.queueSession.create({
            data: {
                attractionId: data.attractionId,
                queueMode: data.queueMode,
                capacity: data.capacity,
                maxDurationMinutes: data.maxDurationMinutes,
                startsAt: data.startsAt,
                endsAt: data.endsAt,
                status: "SCHEDULED",
            },
            include: {
                attraction: {
                    select: {
                        id: true,
                        name: true,
                        category: true,
                    },
                },
            },
        })
    })
}

export async function updateQueueSession(
    id: string,
    data: {
        attractionId?: string;
        queueMode?: QueueMode;
        capacity?: number;
        maxDurationMinutes?: number | null;
        startsAt?: Date;
        endsAt?: Date;
    },
) {
    return prisma.$transaction(async (tx) => {
        await lockQueueSession(tx, id)

        const current = await tx.queueSession.findUnique({
            where: { id },
            include: {
                _count: {
                    select: {
                        entries: true,
                    },
                },
            },
        })

        if (!current) {
            throw new QueueSessionNotFoundError()
        }

        const next = {
            attractionId: data.attractionId ?? current.attractionId,
            queueMode: data.queueMode ?? current.queueMode,
            capacity: data.capacity ?? current.capacity,
            maxDurationMinutes:
                data.maxDurationMinutes === undefined
                    ? current.maxDurationMinutes
                    : data.maxDurationMinutes,
            startsAt: data.startsAt ?? current.startsAt,
            endsAt: data.endsAt ?? current.endsAt,
        }

        validateSessionTime(next.startsAt, next.endsAt)

        validateQueueModeConfiguration(
            next.queueMode,
            next.capacity,
            next.maxDurationMinutes,
        )

        if (current._count.entries > 0) {
            throw new QueueSessionConfigurationLockedError()
        }

        // Lock attraction lama dan baru dalam urutan konsisten.
        const attractionIds = [
            ...new Set([
                current.attractionId,
                next.attractionId,
            ]),
        ].sort()

        for (const attractionId of attractionIds) {
            await lockAttraction(tx, attractionId)
        }

        await ensureNoOverlappingSession(tx, {
            attractionId: next.attractionId,
            startsAt: next.startsAt,
            endsAt: next.endsAt,
            excludeSessionId: id,
        })

        return tx.queueSession.update({
            where: { id },
            data: next,
            include: {
                attraction: {
                    select: {
                        id: true,
                        name: true,
                        category: true,
                    },
                },
            },
        })
    })
}

export async function updateQueueSessionStatus(
    id: string,
    nextStatus: QueueSessionStatus,
) {
    if (!isQueueSessionStatus(nextStatus)) {
        throw new InvalidQueueSessionStatusError()
    }

    return prisma.$transaction(async (tx) => {
        await lockQueueSession(tx, id)

        const current = await tx.queueSession.findUnique({
            where: { id },
            select: {
                id: true,
                status: true,
            },
        })

        if (!current) {
            throw new QueueSessionNotFoundError()
        }

        if (!isQueueSessionStatus(current.status)) {
            throw new InvalidQueueSessionStatusError()
        }

        if (!VALID_TRANSITIONS[current.status].includes(nextStatus)) {
            throw new InvalidQueueSessionTransitionError()
        }

        return tx.queueSession.update({
            where: { id },
            data: {
                status: nextStatus,
            },
            include: {
                attraction: {
                    select: {
                        id: true,
                        name: true,
                        category: true,
                    },
                },
            },
        })
    })
}

export async function deleteQueueSession(id: string) {
    return prisma.$transaction(async (tx) => {
        await lockQueueSession(tx, id)

        const session = await tx.queueSession.findUnique({
            where: { id },
            select: {
                status: true,
                _count: {
                    select: {
                        entries: true,
                    },
                },
            },
        })

        if (!session) {
            throw new QueueSessionNotFoundError()
        }

        if (session._count.entries > 0) {
            throw new QueueSessionHasEntriesError()
        }

        if (
            session.status !== "SCHEDULED" &&
            session.status !== "CANCELLED"
        ) {
            throw new QueueSessionCannotBeDeletedError()
        }

        return tx.queueSession.delete({
            where: { id },
        })
    })
}

export async function getAvailableQueueSessions(
    attractionId?: string
) {
    const now = new Date()

    const queueSessions = await prisma.queueSession.findMany({
        where: {
            status: "ACTIVE",
            startsAt: {
                lte: now
            },
            endsAt: {
                gt: now
            },
            ...(attractionId ? { attractionId } : {})
        },
        select: {
            id: true,
            attractionId: true,
            queueMode: true,
            capacity: true,
            maxDurationMinutes: true,
            startsAt: true,
            endsAt: true,
            status: true,

            attraction: {
                select: {
                id: true,
                name: true,
                category: true,
                parentAttractionId: true
                }
            }
        },
            orderBy: {
            startsAt: "asc"
        }
    })

    return queueSessions
}