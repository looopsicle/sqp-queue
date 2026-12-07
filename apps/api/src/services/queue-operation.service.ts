
import { prisma } from "../lib/prisma.js"
import type { Prisma } from "../generated/prisma/client.js"

// ==========================================
// HELPER
// ==========================================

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

// ==========================================
// ERRORS
// ==========================================

export class QueueSessionNotFoundError extends Error {
    constructor() {
        super("Queue Session was not found.")
        this.name = "QueueSessionNotFoundError"
    }
}

export class QueueSessionNotActiveError extends Error {
    constructor() {
        super("Queue Session is not currently active.")
        this.name = "QueueSessionNotActiveError"
    }
}

export class StaffShiftNotActiveError extends Error {
    constructor() {
        super("Staff does not have an active shift assignment.")
        this.name = "StaffShiftNotActiveError"
    }
}

export class QueueAlreadyCalledError extends Error {
    constructor() {
        super("Another Queue Entry is still waiting to be processed.")
        this.name = "QueueAlreadyCalledError"
    }
}

export class QueueEmptyError extends Error {
    constructor() {
        super("There are no waiting Queue Entries.")
        this.name = "QueueEmptyError"
    }
}

export class QueueCapacityInsufficientError extends Error {
    constructor(
        public readonly required: number,
        public readonly available: number,
    ) {
        super(
            `Insufficient capacity. Required: ${required}, available: ${available}.`,
        )
        this.name = "QueueCapacityInsufficientError"
    }
}

export class QueueEntryNotCalledError extends Error {
    constructor() {
        super("Queue Entry is not currently called.")
        this.name = "QueueEntryNotCalledError"
    }
}

export class QueueEntryAttemptNotFoundError extends Error {
    constructor() {
        super("Active Queue Entry Attempt was not found.")
        this.name = "QueueEntryAttemptNotFoundError"
    }
}

export class InvalidBoardingQuantityError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "InvalidBoardingQuantityError"
    }
}

export class QueuePassMissingError extends Error {
    constructor() {
        super("Queue Entry does not have an associated Queue Pass.")
        this.name = "QueuePassMissingError"
    }
}

export class QueuePassNotFoundError extends Error {
    constructor() {
        super("Queue Pass was not found.")
        this.name = "QueuePassNotFoundError"
    }
}

export class QueuePassEntitlementExceededError extends Error {
    constructor() {
        super("Boarding quantity exceeds the remaining Queue Pass entitlement.")
        this.name = "QueuePassEntitlementExceededError"
    }
}

export class QueueOccupancyCapacityExceededError extends Error {
    constructor() {
        super("Boarding quantity exceeds the available attraction capacity.")
        this.name = "QueueOccupancyCapacityExceededError"
    }
}

export class InvalidQueueSessionConfigurationError extends Error {
    constructor() {
        super("Queue Session configuration is invalid.")
        this.name = "InvalidQueueSessionConfigurationError"
    }
}

export class QueueOccupancyNotFoundError extends Error {
    constructor() {
        super("Queue Occupancy was not found.")
        this.name = "QueueOccupancyNotFoundError"
    }
}

export class QueueOccupancyAlreadyCompletedError extends Error {
    constructor() {
        super("Queue Occupancy has already been completed.")
        this.name = "QueueOccupancyAlreadyCompletedError"
    }
}

// Import the shared Queue Entry error rather than defining a duplicate.
import { QueueEntryNotFoundError } from "./queue-entry.service.js"

// ==========================================
// STAFF VALIDATION HELPER
// ==========================================

async function findActiveShiftAssignment(
    tx: Prisma.TransactionClient,
    staffUserId: string,
    now: Date,
) {
    const staffProfile = await tx.staffProfile.findUnique({
        where: {
            userId: staffUserId,
        },
        select: {
            id: true,
            isActive: true,
        },
    })

    if (!staffProfile || !staffProfile.isActive) {
        throw new StaffShiftNotActiveError()
    }

    const activeAssignment = await tx.shiftAssignment.findFirst({
        where: {
            staffProfileId: staffProfile.id,
            shift: {
                startedAt: {
                    lte: now,
                },
                endedAt: {
                    gt: now,
                },
            },
        },
        select: {
            id: true,
        },
    })

    if (!activeAssignment) {
        throw new StaffShiftNotActiveError()
    }

    return activeAssignment
}

// ==========================================
// 5.1 CALL NEXT QUEUE
// ==========================================

export async function callNextQueue(data: {
    sessionId: string
    staffUserId: string
}) {
    return prisma.$transaction(async (tx) => {
        const lockedSessions = await tx.$queryRaw<
            Array<{ id: string }>
        >`
            SELECT id
            FROM queue_session
            WHERE id = ${data.sessionId}::uuid
            FOR UPDATE
        `

        if (lockedSessions.length === 0) {
            throw new QueueSessionNotFoundError()
        }

        const now = new Date()

        const session = await tx.queueSession.findUnique({
            where: {
                id: data.sessionId,
            },
        })

        if (
            !session ||
            session.status !== "ACTIVE" ||
            session.startsAt > now ||
            session.endsAt <= now
        ) {
            throw new QueueSessionNotActiveError()
        }

        const activeAssignment = await findActiveShiftAssignment(
            tx,
            data.staffUserId,
            now,
        )

        const existingCalledEntry = await tx.queueEntry.findFirst({
            where: {
                sessionId: session.id,
                status: "CALLED",
            },
            select: {
                id: true,
                ticketNumber: true,
            },
        })

        if (existingCalledEntry) {
            throw new QueueAlreadyCalledError()
        }

        const nextEntry = await tx.queueEntry.findFirst({
            where: {
                sessionId: session.id,
                status: "WAITING",
            },
            orderBy: {
                ticketNumber: "asc",
            },
        })

        if (!nextEntry) {
            throw new QueueEmptyError()
        }

        const activeOccupancy = await tx.queueOccupancy.count({
            where: {
                attempt: {
                    queueEntry: {
                        sessionId: session.id,
                    },
                },
                endedAt: null,
            },
        })

        const availableCapacity =
            session.capacity - activeOccupancy

        if (nextEntry.partySize > availableCapacity) {
            throw new QueueCapacityInsufficientError(
                nextEntry.partySize,
                Math.max(availableCapacity, 0),
            )
        }

        const latestAttempt = await tx.queueEntryAttempt.aggregate({
            where: {
                queueEntryId: nextEntry.id,
            },
            _max: {
                attemptNumber: true,
            },
        })

        const attemptNumber =
            (latestAttempt._max.attemptNumber ?? 0) + 1

        const attempt = await tx.queueEntryAttempt.create({
            data: {
                queueEntryId: nextEntry.id,
                attemptNumber,
                calledQuantity: nextEntry.partySize,
                boardedQuantity: 0,
                carriedForwardQuantity: 0,
                calledAt: now,
            },
        })

        const updatedEntry = await tx.queueEntry.update({
            where: {
                id: nextEntry.id,
            },
            data: {
                status: "CALLED",
            },
            include: {
                session: {
                    select: {
                        id: true,
                        queueMode: true,
                        capacity: true,
                        attraction: {
                            select: {
                                id: true,
                                name: true,
                            },
                        },
                    },
                },
                attempts: {
                    orderBy: {
                        attemptNumber: "asc",
                    },
                },
            },
        })

        await tx.queueOperationLog.create({
            data: {
                queueEntryId: nextEntry.id,
                shiftAssignmentId: activeAssignment.id,
                action: "CALL_NEXT",
            },
        })

        return {
            queueEntry: updatedEntry,
            attempt,
            capacity: {
                total: session.capacity,
                occupied: activeOccupancy,
                availableBeforeCall: availableCapacity,
                availableAfterCall: availableCapacity - nextEntry.partySize,
            },
        }
    })
}

// ==========================================
// 5.2 RECORD BOARDING
// ==========================================

export async function recordBoarding(data: {
    entryId: string
    attemptId: string
    boardedQuantity: number
    staffUserId: string
}) {
    if (
        !Number.isInteger(data.boardedQuantity) ||
        data.boardedQuantity < 0
    ) {
        throw new InvalidBoardingQuantityError(
            "boardedQuantity must be a non-negative integer.",
        )
    }

    return prisma.$transaction(async (tx) => {
        const initialEntry = await tx.queueEntry.findUnique({
            where: {
                id: data.entryId,
            },
            select: {
                id: true,
                sessionId: true,
            },
        })

        if (!initialEntry) {
            throw new QueueEntryNotFoundError()
        }

        const lockedSessions = await tx.$queryRaw<
            Array<{ id: string }>
        >`
            SELECT id
            FROM queue_session
            WHERE id = ${initialEntry.sessionId}::uuid
            FOR UPDATE
        `

        if (lockedSessions.length === 0) {
            throw new QueueSessionNotFoundError()
        }

        const now = new Date()

        const session = await tx.queueSession.findUnique({
            where: {
                id: initialEntry.sessionId,
            },
        })

        if (
            !session ||
            session.status !== "ACTIVE" ||
            session.startsAt > now ||
            session.endsAt <= now
        ) {
            throw new QueueSessionNotActiveError()
        }

        const activeAssignment = await findActiveShiftAssignment(
            tx,
            data.staffUserId,
            now,
        )

        const entry = await tx.queueEntry.findUnique({
            where: {
                id: data.entryId,
            },
            include: {
                queuePass: true,
            },
        })

        if (!entry) {
            throw new QueueEntryNotFoundError()
        }

        if (entry.status !== "CALLED") {
            throw new QueueEntryNotCalledError()
        }

        if (!entry.queuePass) {
            throw new QueuePassMissingError()
        }

        await lockQueuePass(tx, entry.queuePass.id)

        const queuePass = await tx.queuePass.findUnique({
            where: {
                id: entry.queuePass.id,
            },
        })

        if (!queuePass) {
            throw new QueuePassNotFoundError()
        }

        const attempt = await tx.queueEntryAttempt.findFirst({
            where: {
                id: data.attemptId,
                queueEntryId: entry.id,
                completedAt: null,
            },
        })

        if (!attempt) {
            throw new QueueEntryAttemptNotFoundError()
        }

        if (data.boardedQuantity > attempt.calledQuantity) {
            throw new InvalidBoardingQuantityError(
                `boardedQuantity cannot exceed calledQuantity (${attempt.calledQuantity}).`,
            )
        }

        const carriedForwardQuantity =
            attempt.calledQuantity - data.boardedQuantity

        const remainingEntitlement =
            queuePass.entitlementQuantity - queuePass.consumedQuantity

        if (data.boardedQuantity > remainingEntitlement) {
            throw new QueuePassEntitlementExceededError()
        }

        const activeOccupancy = await tx.queueOccupancy.count({
            where: {
                attempt: {
                    queueEntry: {
                        sessionId: session.id,
                    },
                },
                endedAt: null,
            },
        })

        const availableCapacity =
            session.capacity - activeOccupancy

        if (data.boardedQuantity > availableCapacity) {
            throw new QueueOccupancyCapacityExceededError()
        }

        let expectedEndAt: Date | null = null

        if (session.queueMode === "TIMED_ROLLING_CAPACITY") {
            if (
                !session.maxDurationMinutes ||
                session.maxDurationMinutes <= 0
            ) {
                throw new InvalidQueueSessionConfigurationError()
            }

            expectedEndAt = new Date(
                now.getTime() +
                session.maxDurationMinutes * 60 * 1000,
            )
        }

        if (data.boardedQuantity > 0) {
            await tx.queueOccupancy.createMany({
                data: Array.from(
                    { length: data.boardedQuantity },
                    () => ({
                        attemptId: attempt.id,
                        startedAt: now,
                        expectedEndAt,
                    }),
                ),
            })
        }

        const updatedAttempt = await tx.queueEntryAttempt.update({
            where: {
                id: attempt.id,
            },
            data: {
                boardedQuantity: data.boardedQuantity,
                carriedForwardQuantity,
                completedAt: now,
            },
        })

        const updatedQueuePass = await tx.queuePass.update({
            where: {
                id: queuePass.id,
            },
            data: {
                consumedQuantity: {
                    increment: data.boardedQuantity,
                },
            },
            select: {
                id: true,
                entitlementQuantity: true,
                consumedQuantity: true,
            },
        })

        const updatedEntry = await tx.queueEntry.update({
            where: {
                id: entry.id,
            },
            data: {
                ...(carriedForwardQuantity > 0
                    ? { partySize: carriedForwardQuantity }
                    : {}),
                status: carriedForwardQuantity > 0
                    ? "WAITING"
                    : "COMPLETED",
            },
            include: {
                attempts: {
                    orderBy: {
                        attemptNumber: "asc",
                    },
                    include: {
                        occupancies: true,
                    },
                },
                queuePass: {
                    select: {
                        id: true,
                        entitlementQuantity: true,
                        consumedQuantity: true,
                    },
                },
            },
        })

        await tx.queueOperationLog.create({
            data: {
                queueEntryId: entry.id,
                shiftAssignmentId: activeAssignment.id,
                action: "RECORD_BOARDING",
            },
        })

        return {
            queueEntry: updatedEntry,
            attempt: updatedAttempt,
            queuePass: updatedQueuePass,
            boarding: {
                calledQuantity: attempt.calledQuantity,
                boardedQuantity: data.boardedQuantity,
                carriedForwardQuantity,
            },
            capacity: {
                total: session.capacity,
                occupiedBeforeBoarding: activeOccupancy,
                availableBeforeBoarding: availableCapacity,
                occupiedAfterBoarding:
                    activeOccupancy + data.boardedQuantity,
                availableAfterBoarding:
                    availableCapacity - data.boardedQuantity,
            },
        }
    })
}

// ==========================================
// 5.4 COMPLETE OCCUPANCY
// ==========================================

export async function completeOccupancy(data: {
    occupancyId: string
    staffUserId: string
}) {
    return prisma.$transaction(async (tx) => {
        const initialOccupancy = await tx.queueOccupancy.findUnique({
            where: {
                id: data.occupancyId,
            },
            select: {
                id: true,
                attempt: {
                    select: {
                        queueEntry: {
                            select: {
                                id: true,
                                sessionId: true,
                            },
                        },
                    },
                },
            },
        })

        if (!initialOccupancy) {
            throw new QueueOccupancyNotFoundError()
        }

        const sessionId =
            initialOccupancy.attempt.queueEntry.sessionId

        const lockedSessions = await tx.$queryRaw<
            Array<{ id: string }>
        >`
            SELECT id
            FROM queue_session
            WHERE id = ${sessionId}::uuid
            FOR UPDATE
        `

        if (lockedSessions.length === 0) {
            throw new QueueSessionNotFoundError()
        }

        const session = await tx.queueSession.findUnique({
            where: {
                id: sessionId,
            },
            select: {
                id: true,
                capacity: true,
            },
        })

        if (!session) {
            throw new QueueSessionNotFoundError()
        }

        const lockedOccupancies = await tx.$queryRaw<
            Array<{ id: string }>
        >`
            SELECT id
            FROM queue_occupancy
            WHERE id = ${data.occupancyId}::uuid
            FOR UPDATE
        `

        if (lockedOccupancies.length === 0) {
            throw new QueueOccupancyNotFoundError()
        }

        const occupancy = await tx.queueOccupancy.findUnique({
            where: {
                id: data.occupancyId,
            },
            include: {
                attempt: {
                    select: {
                        id: true,
                        attemptNumber: true,
                        queueEntry: {
                            select: {
                                id: true,
                                sessionId: true,
                                ticketNumber: true,
                            },
                        },
                    },
                },
            },
        })

        if (!occupancy) {
            throw new QueueOccupancyNotFoundError()
        }

        if (occupancy.endedAt !== null) {
            throw new QueueOccupancyAlreadyCompletedError()
        }

        const now = new Date()

        const activeAssignment = await findActiveShiftAssignment(
            tx,
            data.staffUserId,
            now,
        )

        const updatedOccupancy = await tx.queueOccupancy.update({
            where: {
                id: occupancy.id,
            },
            data: {
                endedAt: now,
            },
            include: {
                attempt: {
                    select: {
                        id: true,
                        attemptNumber: true,
                        queueEntry: {
                            select: {
                                id: true,
                                sessionId: true,
                                ticketNumber: true,
                            },
                        },
                    },
                },
            },
        })

        await tx.queueOperationLog.create({
            data: {
                queueEntryId: occupancy.attempt.queueEntry.id,
                shiftAssignmentId: activeAssignment.id,
                action: "COMPLETE_OCCUPANCY",
            },
        })

        const activeOccupancy = await tx.queueOccupancy.count({
            where: {
                attempt: {
                    queueEntry: {
                        sessionId: session.id,
                    },
                },
                endedAt: null,
            },
        })

        return {
            occupancy: updatedOccupancy,
            capacity: {
                total: session.capacity,
                occupied: activeOccupancy,
                available: session.capacity - activeOccupancy,
            },
        }
    })
}
