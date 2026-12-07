
import type { NextFunction, Request, Response } from "express"
import {
    createQueueSession,
    deleteQueueSession,
    findQueueSessionById,
    AttractionNotFoundError,
    InvalidQueueModeConfigurationError,
    InvalidQueueSessionStatusError,
    InvalidQueueSessionTimeError,
    InvalidQueueSessionTransitionError,
    listQueueSessions,
    QueueSessionCannotBeDeletedError,
    QueueSessionConfigurationLockedError,
    QueueSessionHasEntriesError,
    QueueSessionNotFoundError,
    QueueSessionOverlapError,
    updateQueueSession,
    updateQueueSessionStatus,
    type QueueMode,
    type QueueSessionStatus,
    getAvailableQueueSessions 
} from "../services/queue-session.service.js"

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const QUEUE_MODES: QueueMode[] = [
    "MANUAL_FIFO",
    "ROLLING_CAPACITY",
    "TIMED_ROLLING_CAPACITY",
]

const SESSION_STATUSES: QueueSessionStatus[] = [
    "SCHEDULED",
    "ACTIVE",
    "PAUSED",
    "COMPLETED",
    "CANCELLED",
]

function isObject(value: unknown): value is Record<string, unknown> {
    return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
    )
}

function getParamId(req: Request, paramName: string): string | null {
    const value = req.params[paramName]

    if (typeof value !== "string" || !UUID_REGEX.test(value)) {
        return null
    }

    return value
}

function parseDate(value: unknown): Date | null {
    if (typeof value !== "string" || value.trim() === "") {
        return null
    }

    // Date harus memiliki timezone agar tidak bergantung pada timezone server
    const hasTimezone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value)

    if (!hasTimezone) {
        return null
    }

    const date = new Date(value)

    if (!Number.isFinite(date.getTime())) {
        return null
    }

    return date
}

function isQueueMode(value: unknown): value is QueueMode {
    return (
        typeof value === "string" &&
        QUEUE_MODES.includes(value as QueueMode)
    )
}

function isSessionStatus(value: unknown): value is QueueSessionStatus {
    return (
        typeof value === "string" &&
        SESSION_STATUSES.includes(value as QueueSessionStatus)
    )
}

function isPositiveInteger(value: unknown): value is number {
    return (
        typeof value === "number" &&
        Number.isInteger(value) &&
        value > 0
    )
}

function handleQueueSessionError(res: Response, error: unknown) {
    if (error instanceof QueueSessionNotFoundError) {
        return res.status(404).json({
            success: false,
            code: "QUEUE_SESSION_NOT_FOUND",
            message: error.message,
        })
    }

    if (error instanceof AttractionNotFoundError) {
        return res.status(404).json({
            success: false,
            code: "ATTRACTION_NOT_FOUND",
            message: error.message,
        })
    }

    if (error instanceof InvalidQueueSessionTimeError) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_SESSION_TIME",
            message: error.message,
        })
    }

    if (error instanceof InvalidQueueModeConfigurationError) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_MODE_CONFIGURATION",
            message: error.message,
        })
    }

    if (error instanceof QueueSessionOverlapError) {
        return res.status(409).json({
            success: false,
            code: "QUEUE_SESSION_OVERLAP",
            message: error.message,
        })
    }

    if (error instanceof QueueSessionHasEntriesError) {
        return res.status(409).json({
            success: false,
            code: "QUEUE_SESSION_HAS_ENTRIES",
            message: error.message,
        })
    }

    if (error instanceof QueueSessionConfigurationLockedError) {
        return res.status(409).json({
            success: false,
            code: "QUEUE_SESSION_CONFIGURATION_LOCKED",
            message: error.message,
        })
    }

    if (error instanceof InvalidQueueSessionStatusError) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_SESSION_STATUS",
            message: error.message,
        })
    }

    if (error instanceof InvalidQueueSessionTransitionError) {
        return res.status(409).json({
            success: false,
            code: "INVALID_QUEUE_SESSION_TRANSITION",
            message: error.message,
        })
    }

    if (error instanceof QueueSessionCannotBeDeletedError) {
        return res.status(409).json({
            success: false,
            code: "QUEUE_SESSION_CANNOT_BE_DELETED",
            message: error.message,
        })
    }

    if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2003"
    ) {
        return res.status(409).json({
            success: false,
            code: "RELATED_RECORD_EXISTS",
            message: "This session is referenced by another record.",
        })
    }

    console.error("Queue session controller error:", error)

    return res.status(500).json({
        success: false,
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred.",
    })
}

// GET /api/queue-sessions
export async function getQueueSessions(req: Request, res: Response) {
    const attractionId = req.query.attractionId
    const status = req.query.status

    if (
        attractionId !== undefined &&
        (
            typeof attractionId !== "string" ||
            !UUID_REGEX.test(attractionId)
        )
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_ATTRACTION_ID",
            message: "A valid attractionId is required.",
        })
    }

    if (status !== undefined && !isSessionStatus(status)) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_SESSION_STATUS",
            message: "Invalid queue session status filter.",
        })
    }

    try {
        const filters = {
            ...(typeof attractionId === "string" ? { attractionId } : {}),
            ...(isSessionStatus(status) ? { status } : {}),
        }

        const sessions = await listQueueSessions(filters)

        return res.status(200).json({
            success: true,
            data: sessions,
        })
    } catch (error) {
        return handleQueueSessionError(res, error)
    }
}

// GET /api/queue-sessions/:id
export async function getQueueSessionById(req: Request, res: Response) {
    const id = getParamId(req, "id")

    if (!id) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_SESSION_ID",
            message: "A valid queue session ID is required.",
        })
    }

    try {
        const session = await findQueueSessionById(id)

        return res.status(200).json({
            success: true,
            data: session,
        })
    } catch (error) {
        return handleQueueSessionError(res, error)
    }
}

// POST /api/queue-sessions
export async function createQueueSessionController(
    req: Request,
    res: Response,
) {
    const body = req.body

    if (!isObject(body)) {
        return res.status(400).json({
            success: false,
            code: "INVALID_REQUEST_BODY",
            message: "A valid request body is required.",
        })
    }

    const {
        attractionId,
        queueMode,
        capacity,
        maxDurationMinutes,
        startsAt,
        endsAt,
    } = body

    if (
        typeof attractionId !== "string" ||
        !UUID_REGEX.test(attractionId)
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_ATTRACTION_ID",
            message: "A valid attractionId is required.",
        })
    }

    if (!isQueueMode(queueMode)) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_MODE",
            message: "A valid queueMode is required.",
        })
    }

    if (!isPositiveInteger(capacity)) {
        return res.status(400).json({
            success: false,
            code: "INVALID_CAPACITY",
            message: "Capacity must be a positive integer.",
        })
    }

    if (
        maxDurationMinutes !== null &&
        !isPositiveInteger(maxDurationMinutes)
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_MAX_DURATION",
            message: "maxDurationMinutes must be a positive integer or null.",
        })
    }

    const parsedStartsAt = parseDate(startsAt)
    const parsedEndsAt = parseDate(endsAt)

    if (!parsedStartsAt || !parsedEndsAt) {
        return res.status(400).json({
            success: false,
            code: "INVALID_SESSION_DATE",
            message: "startsAt and endsAt must be ISO 8601 dates with timezone.",
        })
    }

    try {
        const session = await createQueueSession({
            attractionId,
            queueMode,
            capacity,
            maxDurationMinutes,
            startsAt: parsedStartsAt,
            endsAt: parsedEndsAt,
        })

        return res.status(201).json({
            success: true,
            data: session,
        })
    } catch (error) {
        return handleQueueSessionError(res, error)
    }
}

// PATCH /api/queue-sessions/:id
export async function updateQueueSessionController(
    req: Request,
    res: Response,
) {
    const id = getParamId(req, "id")
    const body = req.body

    if (!id) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_SESSION_ID",
            message: "A valid queue session ID is required.",
        })
    }

    if (!isObject(body) || Object.keys(body).length === 0) {
        return res.status(400).json({
            success: false,
            code: "INVALID_REQUEST_BODY",
            message: "At least one field must be provided.",
        })
    }

    const allowedFields = [
        "attractionId",
        "queueMode",
        "capacity",
        "maxDurationMinutes",
        "startsAt",
        "endsAt",
    ]

    const unknownFields = Object.keys(body).filter(
        (key) => !allowedFields.includes(key),
    )

    if (unknownFields.length > 0) {
        return res.status(400).json({
            success: false,
            code: "UNKNOWN_FIELDS",
            message: `Unsupported fields: ${unknownFields.join(", ")}`,
        })
    }

    const data: {
        attractionId?: string
        queueMode?: QueueMode
        capacity?: number
        maxDurationMinutes?: number | null
        startsAt?: Date
        endsAt?: Date
    } = {}

    if ("attractionId" in body) {
        if (
            typeof body.attractionId !== "string" ||
            !UUID_REGEX.test(body.attractionId)
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_ATTRACTION_ID",
                message: "A valid attractionId is required.",
            })
        }

        data.attractionId = body.attractionId
    }

    if ("queueMode" in body) {
        if (!isQueueMode(body.queueMode)) {
            return res.status(400).json({
                success: false,
                code: "INVALID_QUEUE_MODE",
                message: "A valid queueMode is required.",
            })
        }

        data.queueMode = body.queueMode
    }

    if ("capacity" in body) {
        if (!isPositiveInteger(body.capacity)) {
            return res.status(400).json({
                success: false,
                code: "INVALID_CAPACITY",
                message: "Capacity must be a positive integer.",
            })
        }

        data.capacity = body.capacity
    }

    if ("maxDurationMinutes" in body) {
        const value = body.maxDurationMinutes

        if (value !== null && !isPositiveInteger(value)) {
            return res.status(400).json({
                success: false,
                code: "INVALID_MAX_DURATION",
                message: "maxDurationMinutes must be a positive integer or null.",
            })
        }

        data.maxDurationMinutes = value
    }

    if ("startsAt" in body) {
        const parsed = parseDate(body.startsAt)

        if (!parsed) {
            return res.status(400).json({
                success: false,
                code: "INVALID_STARTS_AT",
                message: "startsAt must be an ISO 8601 date with timezone.",
            })
        }

        data.startsAt = parsed
    }

    if ("endsAt" in body) {
        const parsed = parseDate(body.endsAt)

        if (!parsed) {
            return res.status(400).json({
                success: false,
                code: "INVALID_ENDS_AT",
                message: "endsAt must be an ISO 8601 date with timezone.",
            })
        }

        data.endsAt = parsed
    }

    try {
        const session = await updateQueueSession(id, data)

        return res.status(200).json({
            success: true,
            data: session,
        })
    } catch (error) {
        return handleQueueSessionError(res, error)
    }
}

// PATCH /api/queue-sessions/:id/status
export async function updateQueueSessionStatusController(
    req: Request,
    res: Response,
) {
    const id = getParamId(req, "id")
    const body = req.body

    if (!id) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_SESSION_ID",
            message: "A valid queue session ID is required.",
        })
    }

    if (!isObject(body) || !isSessionStatus(body.status)) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_SESSION_STATUS",
            message: "A valid status is required.",
        })
    }

    try {
        const session = await updateQueueSessionStatus(id, body.status)

        return res.status(200).json({
            success: true,
            data: session,
        })
    } catch (error) {
        return handleQueueSessionError(res, error)
    }
}

// DELETE /api/queue-sessions/:id
export async function deleteQueueSessionController(
    req: Request,
    res: Response,
) {
    const id = getParamId(req, "id")

    if (!id) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_SESSION_ID",
            message: "A valid queue session ID is required.",
        })
    }

    try {
        await deleteQueueSession(id)

        return res.status(200).json({
            success: true,
            message: "Queue session deleted successfully.",
        })
    } catch (error) {
        return handleQueueSessionError(res, error)
    }
}

export async function getAvailableQueueSessionsController(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const attractionId = req.query.attractionId

        if (
            attractionId !== undefined &&
            (
                typeof attractionId !== "string" ||
                !UUID_REGEX.test(attractionId)
            )
            ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_ATTRACTION_ID",
                message: "A valid attraction ID is required."
            })
        }

        const queueSessions = await getAvailableQueueSessions(
            attractionId as string | undefined
        )

        return res.status(200).json({
            success: true,
            message: "Available Queue Sessions retrieved successfully.",
            data: queueSessions
        })
    } catch (error) {
        return next(error)
    }
}
