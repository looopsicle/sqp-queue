
import type { Request, Response } from "express"
import {
    callNextQueue,
    recordBoarding,
    QueueSessionNotFoundError,
    QueueSessionNotActiveError,
    StaffShiftNotActiveError,
    QueueAlreadyCalledError,
    QueueEmptyError,
    QueueCapacityInsufficientError,
    QueueEntryNotCalledError,
    QueueEntryAttemptNotFoundError,
    InvalidBoardingQuantityError,
    QueuePassMissingError,
    QueuePassNotFoundError,
    QueuePassEntitlementExceededError,
    QueueOccupancyCapacityExceededError,
    InvalidQueueSessionConfigurationError,
    completeOccupancy,
    QueueOccupancyNotFoundError,
    QueueOccupancyAlreadyCompletedError,
} from "../services/queue-operation.service.js"
import { QueueEntryNotFoundError } from "../services/queue-entry.service.js"

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function callNextQueueController(
    req: Request,
    res: Response,
) {
    const { sessionId } = req.params

    if (
        typeof sessionId !== "string" ||
        !UUID_REGEX.test(sessionId)
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_SESSION_ID",
            message: "A valid Queue Session ID is required.",
        })
    }

    if (!req.auth) {
        return res.status(401).json({
            success: false,
            code: "UNAUTHORIZED",
            message: "Authentication is required.",
        })
    }

    try {
        const result = await callNextQueue({
            sessionId,
            staffUserId: req.auth.userId,
        })

        return res.status(200).json({
            success: true,
            message: "Queue Entry called successfully.",
            data: result,
        })
    } catch (error) {
        if (error instanceof QueueSessionNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_SESSION_NOT_FOUND",
                message: error.message,
            })
        }

        if (error instanceof QueueSessionNotActiveError) {
            return res.status(409).json({
                success: false,
                code: "QUEUE_SESSION_NOT_ACTIVE",
                message: error.message,
            })
        }

        if (error instanceof StaffShiftNotActiveError) {
            return res.status(403).json({
                success: false,
                code: "STAFF_SHIFT_NOT_ACTIVE",
                message: error.message,
            })
        }

        if (error instanceof QueueAlreadyCalledError) {
            return res.status(409).json({
                success: false,
                code: "QUEUE_ALREADY_CALLED",
                message: error.message,
            })
        }

        if (error instanceof QueueEmptyError) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_EMPTY",
                message: error.message,
            })
        }

        if (error instanceof QueueCapacityInsufficientError) {
            return res.status(409).json({
                success: false,
                code: "QUEUE_CAPACITY_INSUFFICIENT",
                message: error.message,
                data: {
                    required: error.required,
                    available: error.available,
                },
            })
        }

        console.error("Call next queue error:", error)

        return res.status(500).json({
            success: false,
            code: "INTERNAL_SERVER_ERROR",
            message: "An unexpected error occurred.",
        })
    }
}

export async function recordBoardingController(
    req: Request,
    res: Response,
) {
    const { entryId } = req.params
    const { attemptId, boardedQuantity } = req.body

    if (
        typeof entryId !== "string" ||
        !UUID_REGEX.test(entryId)
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_QUEUE_ENTRY_ID",
            message: "A valid Queue Entry ID is required.",
        })
    }

    if (
        typeof attemptId !== "string" ||
        !UUID_REGEX.test(attemptId)
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_ATTEMPT_ID",
            message: "A valid Queue Entry Attempt ID is required.",
        })
    }

    if (
        !Number.isInteger(boardedQuantity) ||
        boardedQuantity < 0
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_BOARDING_QUANTITY",
            message: "boardedQuantity must be a non-negative integer.",
        })
    }

    if (!req.auth) {
        return res.status(401).json({
            success: false,
            code: "UNAUTHORIZED",
            message: "Authentication is required.",
        })
    }

    try {
        const result = await recordBoarding({
            entryId,
            attemptId,
            boardedQuantity,
            staffUserId: req.auth.userId,
        })

        return res.status(200).json({
            success: true,
            message: "Boarding recorded successfully.",
            data: result,
        })
    } catch (error) {
        if (error instanceof QueueEntryNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_ENTRY_NOT_FOUND",
                message: error.message,
            })
        }

        if (error instanceof QueueSessionNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_SESSION_NOT_FOUND",
                message: error.message,
            })
        }

        if (error instanceof QueueSessionNotActiveError) {
            return res.status(409).json({
                success: false,
                code: "QUEUE_SESSION_NOT_ACTIVE",
                message: error.message,
            })
        }

        if (error instanceof StaffShiftNotActiveError) {
            return res.status(403).json({
                success: false,
                code: "STAFF_SHIFT_NOT_ACTIVE",
                message: error.message,
            })
        }

        if (error instanceof QueueEntryNotCalledError) {
            return res.status(409).json({
                success: false,
                code: "QUEUE_ENTRY_NOT_CALLED",
                message: error.message,
            })
        }

        if (error instanceof QueueEntryAttemptNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_ENTRY_ATTEMPT_NOT_FOUND",
                message: error.message,
            })
        }

        if (error instanceof InvalidBoardingQuantityError) {
            return res.status(400).json({
                success: false,
                code: "INVALID_BOARDING_QUANTITY",
                message: error.message,
            })
        }

        if (error instanceof QueuePassMissingError) {
            return res.status(409).json({
                success: false,
                code: "QUEUE_PASS_MISSING",
                message: error.message,
            })
        }

        if (error instanceof QueuePassNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_PASS_NOT_FOUND",
                message: error.message,
            })
        }

        if (error instanceof QueuePassEntitlementExceededError) {
            return res.status(409).json({
                success: false,
                code: "QUEUE_PASS_ENTITLEMENT_EXCEEDED",
                message: error.message,
            })
        }

        if (error instanceof QueueOccupancyCapacityExceededError) {
            return res.status(409).json({
                success: false,
                code: "QUEUE_CAPACITY_EXCEEDED",
                message: error.message,
            })
        }

        if (error instanceof InvalidQueueSessionConfigurationError) {
            return res.status(409).json({
                success: false,
                code: "INVALID_QUEUE_SESSION_CONFIGURATION",
                message: error.message,
            })
        }

        console.error("Record boarding error:", error)

        return res.status(500).json({
            success: false,
            code: "INTERNAL_SERVER_ERROR",
            message: "An unexpected error occurred.",
        })
    }
}

export async function completeOccupancyController(
    req: Request,
    res: Response,
) {
    const { occupancyId } = req.params

    if (
        typeof occupancyId !== "string" ||
        !UUID_REGEX.test(occupancyId)
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_OCCUPANCY_ID",
            message: "A valid Queue Occupancy ID is required.",
        })
    }

    if (!req.auth) {
        return res.status(401).json({
            success: false,
            code: "UNAUTHORIZED",
            message: "Authentication is required.",
        })
    }

    try {
        const result = await completeOccupancy({
            occupancyId,
            staffUserId: req.auth.userId,
        })

        return res.status(200).json({
            success: true,
            message: "Queue Occupancy completed successfully.",
            data: result,
        })
    } catch (error) {
        if (error instanceof QueueOccupancyNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_OCCUPANCY_NOT_FOUND",
                message: error.message,
            })
        }

        if (error instanceof QueueSessionNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_SESSION_NOT_FOUND",
                message: error.message,
            })
        }

        if (error instanceof StaffShiftNotActiveError) {
            return res.status(403).json({
                success: false,
                code: "STAFF_SHIFT_NOT_ACTIVE",
                message: error.message,
            })
        }

        if (error instanceof QueueOccupancyAlreadyCompletedError) {
            return res.status(409).json({
                success: false,
                code: "QUEUE_OCCUPANCY_ALREADY_COMPLETED",
                message: error.message,
            })
        }

        console.error("Complete occupancy error:", error)

        return res.status(500).json({
            success: false,
            code: "INTERNAL_SERVER_ERROR",
            message: "An unexpected error occurred.",
        })
    }
}