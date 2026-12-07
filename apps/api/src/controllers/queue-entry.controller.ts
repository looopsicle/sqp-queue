
import type { Request, Response } from "express"
import {
    joinQueue,
    listMyQueueEntries,
    findMyQueueEntryById,
    QueuePassNotFoundError,
    QueuePassNotOwnedError,
    QueuePassExpiredError,
    QueuePassAlreadyUsedError,
    InvalidPartySizeError,
    QueueSessionUnavailableError,
    QueueSessionAttractionMismatchError,
    QueueEntryNotFoundError,
} from "../services/queue-entry.service.js"

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function getOwner(req: Request) {
    if (req.auth) {
        return {
            userId: req.auth.userId,
        }
    }

    if (req.guestAuth) {
        return {
            guestSessionId: req.guestAuth.guestSessionId,
        }
    }

    return null
}

function handleQueueEntryError(res: Response, error: unknown) {
    if (error instanceof QueuePassNotFoundError) {
        return res.status(404).json({
            success: false,
            code: "QUEUE_PASS_NOT_FOUND",
            message: error.message,
        })
    }

    if (error instanceof QueuePassNotOwnedError) {
        return res.status(403).json({
            success: false,
            code: "QUEUE_PASS_NOT_OWNED",
            message: error.message,
        })
    }

    if (error instanceof QueuePassExpiredError) {
        return res.status(410).json({
            success: false,
            code: "QUEUE_PASS_EXPIRED",
            message: error.message,
        })
    }

    if (error instanceof QueuePassAlreadyUsedError) {
        return res.status(409).json({
            success: false,
            code: "QUEUE_PASS_ALREADY_USED",
            message: error.message,
        })
    }

    if (error instanceof InvalidPartySizeError) {
        return res.status(400).json({
            success: false,
            code: "INVALID_PARTY_SIZE",
            message: error.message,
        })
    }

    if (error instanceof QueueSessionUnavailableError) {
        return res.status(409).json({
            success: false,
            code: "QUEUE_SESSION_UNAVAILABLE",
            message: error.message,
        })
    }

    if (error instanceof QueueSessionAttractionMismatchError) {
        return res.status(409).json({
            success: false,
            code: "QUEUE_SESSION_ATTRACTION_MISMATCH",
            message: error.message,
        })
    }

    if (error instanceof QueueEntryNotFoundError) {
        return res.status(404).json({
            success: false,
            code: "QUEUE_ENTRY_NOT_FOUND",
            message: error.message,
        })
    }

    // Handle Prisma unique constraint errors.
    if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
    ) {
        return res.status(409).json({
            success: false,
            code: "QUEUE_ENTRY_CONFLICT",
            message: "Queue Entry already exists or ticket number conflicts.",
        })
    }

    console.error("Queue entry controller error:", error)

    return res.status(500).json({
        success: false,
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred.",
    })
}

// POST /api/queue-entries/join/user
// POST /api/queue-entries/join/guest

export async function joinQueueController(
    req: Request,
    res: Response,
) {
    const owner = getOwner(req)

    if (!owner) {
        return res.status(401).json({
            success: false,
            code: "UNAUTHORIZED",
            message: "Authentication is required.",
        })
    }

    const { queuePassId, sessionId, partySize } = req.body ?? {}

    if (
        typeof queuePassId !== "string" ||
        !UUID_REGEX.test(queuePassId)
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_PASS_ID",
            message: "A valid queuePassId is required.",
        })
    }

    if (
        typeof sessionId !== "string" ||
        !UUID_REGEX.test(sessionId)
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_SESSION_ID",
            message: "A valid sessionId is required.",
        })
    }

    if (
        typeof partySize !== "number" ||
        !Number.isInteger(partySize) ||
        partySize < 1
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_PARTY_SIZE",
            message: "partySize must be a positive integer.",
        })
    }

    try {
        const entry = await joinQueue({
            queuePassId,
            sessionId,
            partySize,
            owner,
        })

        return res.status(201).json({
            success: true,
            message: "Successfully joined the queue.",
            data: entry,
        })
    } catch (error) {
        return handleQueueEntryError(res, error)
    }
}

// GET /api/queue-entries/my/user
// GET /api/queue-entries/my/guest

export async function getMyQueueEntriesController(
    req: Request,
    res: Response,
) {
    const owner = getOwner(req)

    if (!owner) {
        return res.status(401).json({
            success: false,
            code: "UNAUTHORIZED",
            message: "Authentication is required.",
        })
    }

    try {
        const entries = await listMyQueueEntries(owner)

        return res.status(200).json({
            success: true,
            message: "Queue Entries retrieved successfully.",
            data: entries,
        })
    } catch (error) {
        return handleQueueEntryError(res, error)
    }
}

// GET /api/queue-entries/:id/user
// GET /api/queue-entries/:id/guest

export async function getMyQueueEntryByIdController(
    req: Request,
    res: Response,
) {
    const id = req.params.id

    if (typeof id !== "string" || !UUID_REGEX.test(id)) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_ENTRY_ID",
            message: "A valid Queue Entry ID is required.",
        })
    }

    const owner = getOwner(req)

    if (!owner) {
        return res.status(401).json({
            success: false,
            code: "UNAUTHORIZED",
            message: "Authentication is required.",
        })
    }

    try {
        const entry = await findMyQueueEntryById(id, owner)

        return res.status(200).json({
            success: true,
            message: "Queue Entry retrieved successfully.",
            data: entry,
        })
    } catch (error) {
        return handleQueueEntryError(res, error)
    }
}
