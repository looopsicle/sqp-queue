
import { prisma } from "../lib/prisma.js"
import type { Prisma } from "../generated/prisma/client.js"

type QueueEntryOwner =
    | { userId: string; guestSessionId?: never }
    | { guestSessionId: string; userId?: never }

export class QueuePassNotFoundError extends Error {
    constructor() {
        super("Queue Pass was not found.")
        this.name = "QueuePassNotFoundError"
    }
}

export class QueuePassNotOwnedError extends Error {
    constructor() {
        super("This Queue Pass does not belong to the current visitor.")
        this.name = "QueuePassNotOwnedError"
    }
}

export class QueuePassExpiredError extends Error {
    constructor() {
        super("Queue Pass has expired.")
        this.name = "QueuePassExpiredError"
    }
}

export class QueuePassAlreadyUsedError extends Error {
    constructor() {
        super("This Queue Pass has already been used to join a queue.")
        this.name = "QueuePassAlreadyUsedError"
    }
}

export class InvalidPartySizeError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "InvalidPartySizeError"
    }
}

export class QueueSessionUnavailableError extends Error {
    constructor() {
        super("Queue Session is not currently available.")
        this.name = "QueueSessionUnavailableError"
    }
}

export class QueueSessionAttractionMismatchError extends Error {
    constructor() {
        super("Queue Pass and Queue Session belong to different attractions.")
        this.name = "QueueSessionAttractionMismatchError"
    }
}

async function lockQueuePass(
    tx: Prisma.TransactionClient,
    queuePassId: string,
) {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM queue_pass
        WHERE id = ${queuePassId}::uuid
        FOR UPDATE
    `

    if (rows.length === 0) {
        throw new QueuePassNotFoundError()
    }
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
    `

    if (rows.length === 0) {
        throw new QueueSessionUnavailableError()
    }
}

export async function joinQueue(data: {
    queuePassId: string
    sessionId: string
    partySize: number
    owner: QueueEntryOwner
}) {
    if (!Number.isInteger(data.partySize) || data.partySize < 1) {
        throw new InvalidPartySizeError(
            "partySize must be a positive integer.",
        )
    }

    return prisma.$transaction(async (tx) => {
        // Lock Queue Pass to prevent it from being used twice.
        await lockQueuePass(tx, data.queuePassId)

        const queuePass = await tx.queuePass.findUnique({
            where: {
                id: data.queuePassId,
            },
            include: {
                queueEntry: {
                    select: {
                        id: true,
                    },
                },
            },
        })

        if (!queuePass) {
            throw new QueuePassNotFoundError()
        }

        // Verify Queue Pass ownership.
        const isOwner =
            "userId" in data.owner
                ? queuePass.userId === data.owner.userId
                : queuePass.guestSessionId === data.owner.guestSessionId

        if (!isOwner) {
            throw new QueuePassNotOwnedError()
        }

        if (queuePass.expiresAt <= new Date()) {
            throw new QueuePassExpiredError()
        }

        if (queuePass.queueEntry) {
            throw new QueuePassAlreadyUsedError()
        }

        const remainingEntitlement =
            queuePass.entitlementQuantity - queuePass.consumedQuantity

        if (
            remainingEntitlement <= 0 ||
            data.partySize !== remainingEntitlement
        ) {
            throw new InvalidPartySizeError(
                `partySize must equal the remaining Queue Pass entitlement (${remainingEntitlement}).`,
            )
        }

        // Lock Queue Session to serialize ticket number assignment.
        await lockQueueSession(tx, data.sessionId)

        const now = new Date()

        const session = await tx.queueSession.findUnique({
            where: {
                id: data.sessionId,
            },
            select: {
                id: true,
                attractionId: true,
                queueMode: true,
                startsAt: true,
                endsAt: true,
                status: true,
            },
        })

        if (
            !session ||
            session.status !== "ACTIVE" ||
            session.startsAt > now ||
            session.endsAt <= now
        ) {
            throw new QueueSessionUnavailableError()
        }

        if (queuePass.attractionId !== session.attractionId) {
            throw new QueueSessionAttractionMismatchError()
        }

        if (
            session.queueMode === "MANUAL_FIFO" &&
            data.partySize !== 1
        ) {
            throw new InvalidPartySizeError(
                "MANUAL_FIFO only accepts partySize of 1.",
            )
        }

        // Get the latest ticket number in this session.
        const latestEntry = await tx.queueEntry.aggregate({
            where: {
                sessionId: session.id,
            },
            _max: {
                ticketNumber: true,
            },
        })

        const ticketNumber =
            (latestEntry._max.ticketNumber ?? 0) + 1

        // Create Queue Entry.
        return tx.queueEntry.create({
            data: {
                queuePassId: queuePass.id,
                sessionId: session.id,
                userId: "userId" in data.owner
                    ? data.owner.userId
                    : null,
                guestSessionId: "guestSessionId" in data.owner
                    ? data.owner.guestSessionId
                    : null,
                partySize: data.partySize,
                ticketNumber,
                status: "WAITING",
            },
            include: {
                session: {
                    select: {
                        id: true,
                        queueMode: true,
                        attraction: {
                            select: {
                                id: true,
                                name: true,
                            },
                        },
                    },
                },
            },
        })
    })
}


export class QueueEntryNotFoundError extends Error {
    constructor() {
        super("Queue Entry was not found.")
        this.name = "QueueEntryNotFoundError"
    }
}

export async function listMyQueueEntries(owner: QueueEntryOwner) {
    return prisma.queueEntry.findMany({
        where: "userId" in owner
            ? { userId: owner.userId }
            : { guestSessionId: owner.guestSessionId },
        orderBy: {
            joinedAt: "desc",
        },
        include: {
            session: {
                select: {
                    id: true,
                    queueMode: true,
                    startsAt: true,
                    endsAt: true,
                    status: true,
                    attraction: {
                        select: {
                            id: true,
                            name: true,
                            category: true,
                        },
                    },
                },
            },
            queuePass: {
                select: {
                    id: true,
                    entitlementQuantity: true,
                    consumedQuantity: true,
                    expiresAt: true,
                },
            },
            attempts: {
                orderBy: {
                    attemptNumber: "asc",
                },
            },
        },
    })
}

export async function findMyQueueEntryById(
    id: string,
    owner: QueueEntryOwner,
) {
    const entry = await prisma.queueEntry.findFirst({
        where: {
            id,
            ...("userId" in owner
                ? { userId: owner.userId }
                : { guestSessionId: owner.guestSessionId }),
        },
        include: {
            session: {
                select: {
                    id: true,
                    queueMode: true,
                    startsAt: true,
                    endsAt: true,
                    status: true,
                    attraction: {
                        select: {
                            id: true,
                            name: true,
                            category: true,
                        },
                    },
                },
            },
            queuePass: {
                select: {
                    id: true,
                    entitlementQuantity: true,
                    consumedQuantity: true,
                    expiresAt: true,
                },
            },
            attempts: {
                orderBy: {
                    attemptNumber: "asc",
                },
                include: {
                    occupancies: true,
                },
            },
        },
    })

    if (!entry) {
        throw new QueueEntryNotFoundError()
    }

    return entry
}
