
import { prisma } from "../lib/prisma.js"

export class QueueOperationLogNotFoundError extends Error {
    constructor() {
        super("Queue Operation Log was not found.")
        this.name = "QueueOperationLogNotFoundError"
    }
}

export type QueueOperationLogFilters = {
    sessionId?: string | undefined
    staffId?: string | undefined
    action?: string | undefined
    dateFrom?: Date | undefined
    dateTo?: Date | undefined
    page: number
    limit: number
}

const queueOperationLogInclude = {
    queueEntry: {
        select: {
            id: true,
            ticketNumber: true,
            partySize: true,
            status: true,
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
    },
    shiftAssignment: {
        select: {
            id: true,
            staffProfile: {
                select: {
                    id: true,
                    userId: true,
                    employeeCode: true,
                    role: true,
                },
            },
            shift: {
                select: {
                    id: true,
                    startedAt: true,
                    endedAt: true,
                },
            },
        },
    },
}

export async function listQueueOperationLogs(
    filters: QueueOperationLogFilters,
) {
    const where = {
        ...(filters.sessionId
            ? {
                queueEntry: {
                    is: {
                        sessionId: filters.sessionId,
                    },
                },
            }
            : {}),
        ...(filters.staffId
            ? {
                shiftAssignment: {
                    is: {
                        staffProfile: {
                            is: {
                                userId: filters.staffId,
                            },
                        },
                    },
                },
            }
            : {}),
        ...(filters.action
            ? {
                action: filters.action,
            }
            : {}),
        ...(filters.dateFrom || filters.dateTo
            ? {
                createdAt: {
                    ...(filters.dateFrom
                        ? { gte: filters.dateFrom }
                        : {}),
                    ...(filters.dateTo
                        ? { lte: filters.dateTo }
                        : {}),
                },
            }
            : {}),
    }

    const skip = (filters.page - 1) * filters.limit

    const [logs, total] = await prisma.$transaction([
        prisma.queueOperationLog.findMany({
            where,
            include: queueOperationLogInclude,
            orderBy: {
                createdAt: "desc",
            },
            skip,
            take: filters.limit,
        }),
        prisma.queueOperationLog.count({
            where,
        }),
    ])

    return {
        logs,
        pagination: {
            page: filters.page,
            limit: filters.limit,
            total,
            totalPages: Math.ceil(total / filters.limit),
        },
    }
}

export async function findQueueOperationLogById(id: string) {
    const log = await prisma.queueOperationLog.findUnique({
        where: {
            id,
        },
        include: queueOperationLogInclude,
    })

    if (!log) {
        throw new QueueOperationLogNotFoundError()
    }

    return log
}
