import type { Request, Response, NextFunction } from "express"

import {
    createQueuePass,
    listQueuePasses,
    findQueuePassById,
    ExternalTicketNotFoundError,
    ExternalTicketNotValidError,
    QueuePassAttractionNotFoundError,
    InvalidQueuePassAttractionError,
    InsufficientTicketEntitlementError,
    InvalidQueuePassExpiryError,
    claimQueuePass,
    QueuePassNotFoundError,
    QueuePassAlreadyClaimedError,
    QueuePassExpiredError,
    getMyQueuePasses
} from "../services/queue-pass.service.js"

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// GET /api/queue-passes
export async function getQueuePasses(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const { externalTicketId, attractionId } = req.query

        if (
            externalTicketId !== undefined &&
            (
                typeof externalTicketId !== "string" ||
                !UUID_REGEX.test(externalTicketId)
            )
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_EXTERNAL_TICKET_ID",
                message: "External ticket ID must be a valid UUID.",
            })
        }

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
                message: "Attraction ID must be a valid UUID.",
            })
        }

        const queuePasses = await listQueuePasses({
            ...(typeof externalTicketId === "string"
                ? { externalTicketId }
                : {}),
            ...(typeof attractionId === "string"
                ? { attractionId }
                : {}),
        })

        return res.status(200).json({
            success: true,
            message: "Queue Passes retrieved successfully.",
            data: queuePasses,
        })
    } catch (error) {
        next(error)
    }
}

// GET /api/queue-passes/:id
export async function getQueuePassById(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const { id } = req.params

        if (typeof id !== "string" || !UUID_REGEX.test(id)) {
            return res.status(400).json({
                success: false,
                code: "INVALID_QUEUE_PASS_ID",
                message: "Queue Pass ID must be a valid UUID.",
            })
        }

        const queuePass = await findQueuePassById(id)

        if (!queuePass) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_PASS_NOT_FOUND",
                message: "Queue Pass not found.",
            })
        }

        return res.status(200).json({
            success: true,
            message: "Queue Pass retrieved successfully.",
            data: queuePass,
        })
    } catch (error) {
        next(error)
    }
}

// POST /api/queue-passes
export async function createQueuePassController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const body = req.body ?? {}

        const {
            externalTicketId,
            attractionId,
            entitlementQuantity,
            expiresAt,
        } = body

        if (
            typeof externalTicketId !== "string" ||
            !UUID_REGEX.test(externalTicketId)
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_EXTERNAL_TICKET_ID",
                message: "External ticket ID must be a valid UUID.",
            })
        }

        if (
            typeof attractionId !== "string" ||
            !UUID_REGEX.test(attractionId)
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_ATTRACTION_ID",
                message: "Attraction ID must be a valid UUID.",
            })
        }

        if (
            !Number.isSafeInteger(entitlementQuantity) ||
            entitlementQuantity <= 0
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_ENTITLEMENT_QUANTITY",
                message: "Entitlement quantity must be a positive integer.",
            })
        }

        if (
            typeof expiresAt !== "string" ||
            !expiresAt.trim() ||
            Number.isNaN(Date.parse(expiresAt))
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_EXPIRES_AT",
                message: "A valid expiration date is required.",
            })
        }

        const queuePass = await createQueuePass({
            externalTicketId,
            attractionId,
            entitlementQuantity,
            expiresAt: new Date(expiresAt),
        })

        return res.status(201).json({
            success: true,
            message: "Queue Pass issued successfully.",
            data: queuePass,
        })
    } catch (error) {
        if (error instanceof ExternalTicketNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "EXTERNAL_TICKET_NOT_FOUND",
                message: error.message,
            })
        }

        if (error instanceof ExternalTicketNotValidError) {
            return res.status(409).json({
                success: false,
                code: "EXTERNAL_TICKET_NOT_VALID",
                message: error.message,
            })
        }

        if (error instanceof QueuePassAttractionNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "ATTRACTION_NOT_FOUND",
                message: error.message,
            })
        }

        if (error instanceof InvalidQueuePassAttractionError) {
            return res.status(400).json({
                success: false,
                code: "INVALID_QUEUE_PASS_ATTRACTION",
                message: error.message,
            })
        }

        if (error instanceof InsufficientTicketEntitlementError) {
            return res.status(409).json({
                success: false,
                code: "INSUFFICIENT_TICKET_ENTITLEMENT",
                message: error.message,
            })
        }

        if (error instanceof InvalidQueuePassExpiryError) {
            return res.status(400).json({
                success: false,
                code: "INVALID_QUEUE_PASS_EXPIRY",
                message: error.message,
            })
        }

        next(error)
    }
}

export async function claimQueuePassByUser(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const { claimToken } = req.body

        if (
            typeof claimToken !== "string" ||
            claimToken.trim().length === 0
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_CLAIM_TOKEN",
                message: "A valid claim token is required."
            })
        }

        if (!req.auth) {
            return res.status(401).json({
                success: false,
                code: "UNAUTHORIZED",
                message: "Authentication is required."
            })
        }

        const queuePass = await claimQueuePass({
            claimToken,
            userId: req.auth.userId
        })

        return res.status(200).json({
            success: true,
            message: "Queue Pass claimed successfully.",
            data: queuePass
        })
    } catch (error) {
        if (error instanceof QueuePassNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_PASS_NOT_FOUND",
                message: error.message
            })
        }

        if (error instanceof QueuePassAlreadyClaimedError) {
            return res.status(409).json({
                success: false,
                code: "QUEUE_PASS_ALREADY_CLAIMED",
                message: error.message
            })
        }

        if (error instanceof QueuePassExpiredError) {
            return res.status(410).json({
                success: false,
                code: "QUEUE_PASS_EXPIRED",
                message: error.message
            })
        }

        return next(error)
    }
}

export async function claimQueuePassByGuest(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const { claimToken } = req.body

        if (
            typeof claimToken !== "string" ||
            claimToken.trim().length === 0
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_CLAIM_TOKEN",
                message: "A valid claim token is required."
            })
        }

        if (!req.guestAuth) {
            return res.status(401).json({
                success: false,
                code: "GUEST_AUTHENTICATION_REQUIRED",
                message: "Guest authentication is required."
            })
        }

        const queuePass = await claimQueuePass({
            claimToken,
            guestSessionId: req.guestAuth.guestSessionId
        })

        return res.status(200).json({
            success: true,
            message: "Queue Pass claimed successfully.",
            data: queuePass
        })
    } catch (error) {
        if (error instanceof QueuePassNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_PASS_NOT_FOUND",
                message: error.message
            })
        }

        if (error instanceof QueuePassAlreadyClaimedError) {
            return res.status(409).json({
                success: false,
                code: "QUEUE_PASS_ALREADY_CLAIMED",
                message: error.message
            })
        }

        if (error instanceof QueuePassExpiredError) {
            return res.status(410).json({
                success: false,
                code: "QUEUE_PASS_EXPIRED",
                message: error.message
            })
        }

        return next(error)
    }
}

export async function getMyQueuePassesByUser(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        if (!req.auth) {
            return res.status(401).json({
                success: false,
                code: "UNAUTHORIZED",
                message: "Authentication is required."
            })
        }

        const queuePasses = await getMyQueuePasses({
            userId: req.auth.userId
        })

        return res.status(200).json({
            success: true,
            message: "Your Queue Passes retrieved successfully.",
            data: queuePasses
        })
    } catch (error) {
        return next(error)
    }
}

export async function getMyQueuePassesByGuest(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        if (!req.guestAuth) {
            return res.status(401).json({
                success: false,
                code: "GUEST_AUTHENTICATION_REQUIRED",
                message: "Guest authentication is required."
            })
        }

        const queuePasses = await getMyQueuePasses({
            guestSessionId: req.guestAuth.guestSessionId
        })

        return res.status(200).json({
            success: true,
            message: "Your Queue Passes retrieved successfully.",
            data: queuePasses
        })
    } catch (error) {
        return next(error)
    }
}