import { prisma } from "../lib/prisma.js"

export class ExternalTicketAttractionNotFoundError extends Error {
    constructor() {
        super("Attraction not found.")
        this.name = "ExternalTicketAttractionNotFoundError"
    }
}

export class ExternalTicketAlreadyExistsError extends Error {
    constructor() {
        super("External ticket reference already exists.")
        this.name = "ExternalTicketAlreadyExistsError"
    }
}

export async function listExternalTickets(filters: {
    attractionId?: string
}) {
    const { attractionId } = filters

    return prisma.externalTicket.findMany({
        where: {
            ...(attractionId ? { attractionId } : {}),
        },
        select: {
            id: true,
            attractionId: true,
            externalTicketRef: true,
            purchasedQuantity: true,
            redeemedQuantity: true,
            validationStatus: true,
            attraction: {
                select: {
                    id: true,
                    name: true,
                    category: true,
                },
            },
        },
        orderBy: {
            externalTicketRef: "asc",
        },
    })
}

export async function findExternalTicketById(id: string) {
    return prisma.externalTicket.findUnique({
        where: { id },
        select: {
            id: true,
            attractionId: true,
            externalTicketRef: true,
            purchasedQuantity: true,
            redeemedQuantity: true,
            validationStatus: true,
            attraction: {
                select: {
                    id: true,
                    name: true,
                    category: true,
                    parentAttractionId: true,
                },
            },
            queuePasses: {
                select: {
                    id: true,
                    attractionId: true,
                    entitlementQuantity: true,
                    consumedQuantity: true,
                    expiresAt: true,
                },
            },
        },
    })
}

export async function createExternalTicket(data: {
    attractionId: string
    externalTicketRef: string
    purchasedQuantity: number
}) {
    const {
        attractionId,
        externalTicketRef,
        purchasedQuantity,
    } = data

    const attraction = await prisma.attraction.findUnique({
        where: { id: attractionId },
        select: { id: true },
    })

    if (!attraction) {
        throw new ExternalTicketAttractionNotFoundError()
    }

    const existingTicket = await prisma.externalTicket.findUnique({
        where: { externalTicketRef },
        select: { id: true },
    })

    if (existingTicket) {
        throw new ExternalTicketAlreadyExistsError()
    }

    try {
        return await prisma.externalTicket.create({
            data: {
                attractionId,
                externalTicketRef,
                purchasedQuantity,
                redeemedQuantity: 0,
                validationStatus: "VALID",
            },
            select: {
                id: true,
                attractionId: true,
                externalTicketRef: true,
                purchasedQuantity: true,
                redeemedQuantity: true,
                validationStatus: true,
                attraction: {
                    select: {
                        id: true,
                        name: true,
                        category: true,
                    },
                },
            },
        })
    } catch (error) {
        // Tetap tangani duplicate yang terjadi akibat request bersamaan.
        if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "P2002"
        ) {
            throw new ExternalTicketAlreadyExistsError()
        }

        throw error
    }
}