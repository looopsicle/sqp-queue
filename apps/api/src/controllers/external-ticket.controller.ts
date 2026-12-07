import type { Request, Response, NextFunction } from "express"

import {
    listExternalTickets,
    findExternalTicketById,
    createExternalTicket,
    ExternalTicketAttractionNotFoundError,
    ExternalTicketAlreadyExistsError,
} from "../services/external-ticket.service.js"

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// GET /api/external-tickets
export async function getExternalTickets(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const { attractionId } = req.query

        if (
            attractionId !== undefined &&
            typeof attractionId !== "string"
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_ATTRACTION_ID",
                message: "Attraction ID must be a string.",
            })
        }

        if (
            typeof attractionId === "string" &&
            !UUID_REGEX.test(attractionId)
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_ATTRACTION_ID",
                message: "Attraction ID must be a valid UUID.",
            })
        }

        const tickets = await listExternalTickets({
            ...(typeof attractionId === "string"
                ? { attractionId }
                : {}),
        })

        return res.status(200).json({
            success: true,
            message: "External tickets retrieved successfully.",
            data: tickets,
        })
    } catch (error) {
        next(error)
    }
}

// GET /api/external-tickets/:id
export async function getExternalTicketById(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const { id } = req.params

        if (typeof id !== "string" || !UUID_REGEX.test(id)) {
            return res.status(400).json({
                success: false,
                code: "INVALID_EXTERNAL_TICKET_ID",
                message: "External ticket ID must be a valid UUID.",
            })
        }

        const ticket = await findExternalTicketById(id)

        if (!ticket) {
            return res.status(404).json({
                success: false,
                code: "EXTERNAL_TICKET_NOT_FOUND",
                message: "External ticket not found.",
            })
        }

        return res.status(200).json({
            success: true,
            message: "External ticket retrieved successfully.",
            data: ticket,
        })
    } catch (error) {
        next(error)
    }
}

// POST /api/external-tickets
export async function createExternalTicketController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const body = req.body ?? {}

        const {
            attractionId,
            externalTicketRef,
            purchasedQuantity,
        } = body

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
            typeof externalTicketRef !== "string" ||
            !externalTicketRef.trim()
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_EXTERNAL_TICKET_REF",
                message: "External ticket reference is required.",
            })
        }

        if (
            !Number.isSafeInteger(purchasedQuantity) ||
            purchasedQuantity <= 0
        ) {
            return res.status(400).json({
                success: false,
                code: "INVALID_PURCHASED_QUANTITY",
                message: "Purchased quantity must be a positive integer.",
            })
        }

        const ticket = await createExternalTicket({
            attractionId,
            externalTicketRef: externalTicketRef.trim(),
            purchasedQuantity,
        })

        return res.status(201).json({
            success: true,
            message: "External ticket validated and recorded successfully.",
            data: ticket,
        })
    } catch (error) {
        if (error instanceof ExternalTicketAttractionNotFoundError) {
            return res.status(404).json({
                success: false,
                code: "ATTRACTION_NOT_FOUND",
                message: error.message,
            })
        }

        if (error instanceof ExternalTicketAlreadyExistsError) {
            return res.status(409).json({
                success: false,
                code: "EXTERNAL_TICKET_ALREADY_EXISTS",
                message: error.message,
            })
        }

        next(error)
    }
}