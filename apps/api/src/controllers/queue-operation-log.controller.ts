
import type { Request, Response } from "express"
import {
    findQueueOperationLogById,
    listQueueOperationLogs,
    QueueOperationLogNotFoundError,
} from "../services/queue-operation-log.service.js"

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function getQueryString(
    value: unknown,
): string | undefined {
    return typeof value === "string" && value.trim()
        ? value.trim()
        : undefined
}

function parseDate(
    value: string | undefined,
): Date | undefined | null {
    if (!value) {
        return undefined
    }

    const date = new Date(value)

    if (Number.isNaN(date.getTime())) {
        return null
    }

    return date
}

export async function listQueueOperationLogsController(
    req: Request,
    res: Response,
) {
    const sessionId = getQueryString(req.query.sessionId)
    const staffId = getQueryString(req.query.staffId)
    const action = getQueryString(req.query.action)
    const dateFromValue = getQueryString(req.query.dateFrom)
    const dateToValue = getQueryString(req.query.dateTo)

    const pageValue = getQueryString(req.query.page)
    const limitValue = getQueryString(req.query.limit)

    const page = pageValue ? Number(pageValue) : 1
    const limit = limitValue ? Number(limitValue) : 20

    if (
        sessionId &&
        !UUID_REGEX.test(sessionId)
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_SESSION_ID",
            message: "A valid Queue Session ID is required.",
        })
    }

    if (
        staffId &&
        !UUID_REGEX.test(staffId)
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_STAFF_ID",
            message: "A valid Staff User ID is required.",
        })
    }

    if (
        !Number.isInteger(page) ||
        page < 1
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_PAGE",
            message: "page must be a positive integer.",
        })
    }

    if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_LIMIT",
            message: "limit must be an integer between 1 and 100.",
        })
    }

    const dateFrom = parseDate(dateFromValue)
    const dateTo = parseDate(dateToValue)

    if (dateFrom === null) {
        return res.status(400).json({
            success: false,
            code: "INVALID_DATE_FROM",
            message: "dateFrom must be a valid date.",
        })
    }

    if (dateTo === null) {
        return res.status(400).json({
            success: false,
            code: "INVALID_DATE_TO",
            message: "dateTo must be a valid date.",
        })
    }

    if (
        dateFrom &&
        dateTo &&
        dateFrom > dateTo
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_DATE_RANGE",
            message: "dateFrom cannot be later than dateTo.",
        })
    }

    try {
        const result = await listQueueOperationLogs({
            sessionId,
            staffId,
            action,
            dateFrom,
            dateTo,
            page,
            limit,
        })

        return res.status(200).json({
            success: true,
            message: "Queue Operation Logs retrieved successfully.",
            data: result.logs,
            pagination: result.pagination,
        })
    } catch (error) {
        console.error("List queue operation logs error:", error)

        return res.status(500).json({
            success: false,
            code: "INTERNAL_SERVER_ERROR",
            message: "An unexpected error occurred.",
        })
    }
}

export async function getQueueOperationLogByIdController(
    req: Request,
    res: Response,
) {
    const { id } = req.params

    if (
        typeof id !== "string" ||
        !UUID_REGEX.test(id)
    ) {
        return res.status(400).json({
            success: false,
            code: "INVALID_LOG_ID",
            message: "A valid Queue Operation Log ID is required.",
        })
    }

    try {
        const log = await findQueueOperationLogById(id)

        return res.status(200).json({
            success: true,
            message: "Queue Operation Log retrieved successfully.",
            data: log,
        })
    } catch (error) {
        if (error instanceof QueueOperationLogNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "QUEUE_OPERATION_LOG_NOT_FOUND",
                message: error.message,
            })
        }

        console.error("Get queue operation log error:", error)

        return res.status(500).json({
            success: false,
            code: "INTERNAL_SERVER_ERROR",
            message: "An unexpected error occurred.",
        })
    }
}
