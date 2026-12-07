import { createHash, randomBytes } from "node:crypto"
import { prisma } from "../lib/prisma.js"

export class ExternalTicketNotFoundError extends Error {
    constructor() {
        super("External ticket not found.")
        this.name = "ExternalTicketNotFoundError"
    }
}

export class ExternalTicketNotValidError extends Error {
    constructor() {
        super("External ticket is not valid.")
        this.name = "ExternalTicketNotValidError"
    }
}

export class QueuePassAttractionNotFoundError extends Error {
    constructor() {
        super("Target attraction not found.")
        this.name = "QueuePassAttractionNotFoundError"
    }
}

export class InvalidQueuePassAttractionError extends Error {
    constructor() {
        super(
            "Target attraction must be the same as or a descendant of the external ticket attraction.",
        )
        this.name = "InvalidQueuePassAttractionError"
    }
}

export class InsufficientTicketEntitlementError extends Error {
    constructor() {
        super("Requested entitlement exceeds the remaining ticket quantity.")
        this.name = "InsufficientTicketEntitlementError"
    }
}

export class InvalidQueuePassExpiryError extends Error {
    constructor() {
        super("Queue Pass expiration must be a valid future date.")
        this.name = "InvalidQueuePassExpiryError"
    }
}

export class QueuePassNotFoundError extends Error {
    constructor() {
        super("Queue Pass not found.")
        this.name = "QueuePassNotFoundError"
    }
}

export class QueuePassAlreadyClaimedError extends Error {
    constructor() {
        super("Queue Pass has already been claimed.")
        this.name = "QueuePassAlreadyClaimedError"
    }
}

export class QueuePassExpiredError extends Error {
    constructor() {
        super("Queue Pass has expired.")
        this.name = "QueuePassExpiredError"
    }
}

function hashQrToken(token: string): string {
    return createHash("sha256").update(token).digest("hex")
}

export async function createQueuePass(data: {
    externalTicketId: string
    attractionId: string
    entitlementQuantity: number
    expiresAt: Date
}) {
    const {
        externalTicketId,
        attractionId,
        entitlementQuantity,
        expiresAt,
    } = data

    if (
        Number.isNaN(expiresAt.getTime()) ||
        expiresAt.getTime() <= Date.now()
    ) {
        throw new InvalidQueuePassExpiryError()
    }

    // Generate a cryptographically secure token.
    const claimToken = randomBytes(32).toString("base64url")
    const qrTokenHash = hashQrToken(claimToken)

    const queuePass = await prisma.$transaction(async (tx) => {
        // Lock the External Ticket row so concurrent issuance requests
        // cannot allocate the same remaining entitlement.
        const lockedTickets = await tx.$queryRaw<{ id: string }[]>`
            SELECT id
            FROM external_ticket
            WHERE id = ${externalTicketId}::uuid
            FOR UPDATE
        `

        if (lockedTickets.length === 0) {
            throw new ExternalTicketNotFoundError()
        }

        const externalTicket = await tx.externalTicket.findUnique({
            where: { id: externalTicketId },
            select: {
                id: true,
                attractionId: true,
                purchasedQuantity: true,
                redeemedQuantity: true,
                validationStatus: true,
            },
        })

        if (!externalTicket) {
            throw new ExternalTicketNotFoundError()
        }

        if (externalTicket.validationStatus !== "VALID") {
            throw new ExternalTicketNotValidError()
        }

        const remainingQuantity =
            externalTicket.purchasedQuantity -
            externalTicket.redeemedQuantity

        if (entitlementQuantity > remainingQuantity) {
            throw new InsufficientTicketEntitlementError()
        }

        // Check that the target attraction exists.
        const targetAttraction = await tx.attraction.findUnique({
            where: { id: attractionId },
            select: {
                id: true,
                parentAttractionId: true,
            },
        })

        if (!targetAttraction) {
            throw new QueuePassAttractionNotFoundError()
        }

        // The target must be the ticket attraction itself
        // or one of its descendants.
        let currentAttractionId: string | null = attractionId
        let isAllowedAttraction = false

        while (currentAttractionId !== null) {
            if (currentAttractionId === externalTicket.attractionId) {
                isAllowedAttraction = true
                break
            }

            const currentAttraction: { parentAttractionId: string | null } | null =
                await tx.attraction.findUnique({
                    where: { id: currentAttractionId },
                    select: { parentAttractionId: true },
                })

            currentAttractionId =
                currentAttraction?.parentAttractionId ?? null
        }

        if (!isAllowedAttraction) {
            throw new InvalidQueuePassAttractionError()
        }

        // Create the Queue Pass.
        const createdQueuePass = await tx.queuePass.create({
            data: {
                externalTicketId,
                attractionId,
                qrTokenHash,
                entitlementQuantity,
                consumedQuantity: 0,
                expiresAt,
            },
            select: {
                id: true,
                externalTicketId: true,
                attractionId: true,
                entitlementQuantity: true,
                consumedQuantity: true,
                expiresAt: true,
                attraction: {
                    select: {
                        id: true,
                        name: true,
                        category: true,
                    },
                },
            },
        })

        // Increase the quantity allocated from the External Ticket.
        await tx.externalTicket.update({
            where: { id: externalTicketId },
            data: {
                redeemedQuantity: {
                    increment: entitlementQuantity,
                },
            },
        })

        return createdQueuePass
    })

    // Return the raw token only once, immediately after issuance.
    // Never store or return it from subsequent GET endpoints.
    return {
        ...queuePass,
        claimToken,
    }
}

export async function listQueuePasses(filters: {
    externalTicketId?: string
    attractionId?: string
}) {
    const { externalTicketId, attractionId } = filters

    return prisma.queuePass.findMany({
        where: {
            ...(externalTicketId ? { externalTicketId } : {}),
            ...(attractionId ? { attractionId } : {}),
        },
        select: {
            id: true,
            externalTicketId: true,
            attractionId: true,
            userId: true,
            guestSessionId: true,
            entitlementQuantity: true,
            consumedQuantity: true,
            expiresAt: true,
            attraction: {
                select: {
                    id: true,
                    name: true,
                    category: true,
                },
            },
            externalTicket: {
                select: {
                    externalTicketRef: true,
                },
            },
        },
        orderBy: {
            expiresAt: "asc",
        },
    })
}

export async function findQueuePassById(id: string) {
    return prisma.queuePass.findUnique({
        where: { id },
        select: {
            id: true,
            externalTicketId: true,
            attractionId: true,
            userId: true,
            guestSessionId: true,
            entitlementQuantity: true,
            consumedQuantity: true,
            expiresAt: true,
            attraction: {
                select: {
                    id: true,
                    name: true,
                    category: true,
                    parentAttractionId: true,
                },
            },
            externalTicket: {
                select: {
                    id: true,
                    externalTicketRef: true,
                    purchasedQuantity: true,
                    redeemedQuantity: true,
                    validationStatus: true,
                },
            },
        },
    })
}

type ClaimQueuePassInput = {
  claimToken: string
  userId?: string
  guestSessionId?: string
}

export async function claimQueuePass(data: ClaimQueuePassInput) {
  const { claimToken, userId, guestSessionId } = data

  // Exactly one owner must be provided.
  if (Boolean(userId) === Boolean(guestSessionId)) {
    throw new Error("Exactly one owner must be provided.")
  }

  const tokenHash = createHash("sha256")
    .update(claimToken)
    .digest("hex")

  return prisma.$transaction(async (tx) => {
    // Lock the Queue Pass to prevent two people
    // from claiming the same QR token simultaneously.
    const lockedPasses = await tx.$queryRaw<{ id: string }[]>`
      SELECT id
      FROM queue_pass
      WHERE qr_token_hash = ${tokenHash}
      FOR UPDATE
    `

    const lockedPass = lockedPasses[0]

    if (!lockedPass) {
        throw new QueuePassNotFoundError()
    }

    const queuePass = await tx.queuePass.findUnique({
        where: {
            id: lockedPass.id
        }
    })

    if (!queuePass) {
        throw new QueuePassNotFoundError()
    }

    // Reject if the pass already belongs to someone.
    if (
        queuePass.userId !== null ||
        queuePass.guestSessionId !== null
    ) {
        throw new QueuePassAlreadyClaimedError()
    }

    // Check expiration.
    if (queuePass.expiresAt <= new Date()) {
        throw new QueuePassExpiredError()
    }

    // Assign the Queue Pass to the authenticated owner.
    const claimedQueuePass = await tx.queuePass.update({
        where: {
            id: queuePass.id
        },
        data: {
            userId: userId ?? null,
            guestSessionId: guestSessionId ?? null
        },
        select: {
            id: true,
            externalTicketId: true,
            attractionId: true,
            userId: true,
            guestSessionId: true,
            entitlementQuantity: true,
            consumedQuantity: true,
            expiresAt: true,
            attraction: {
                select: {
                    id: true,
                    name: true,
                    category: true
                }
            },
            externalTicket: {
                select: {
                    externalTicketRef: true
                }
            }
        }
    })

    return claimedQueuePass
  })
}

export async function getMyQueuePasses(
    owner: {
        userId?: string
        guestSessionId?: string
    }
) {
    if (Boolean(owner.userId) === Boolean(owner.guestSessionId)) {
        throw new Error("Exactly one owner must be provided.")
    }

    const where = owner.userId
        ? { userId: owner.userId }
        : { guestSessionId: owner.guestSessionId! }

    const queuePasses = await prisma.queuePass.findMany({
        where,
        select: {
            id: true,
            externalTicketId: true,
            attractionId: true,
            entitlementQuantity: true,
            consumedQuantity: true,
            expiresAt: true,

            attraction: {
                select: {
                    id: true,
                    name: true,
                    category: true
                }
            },

            externalTicket: {
                select: {
                    externalTicketRef: true
                }
            },

            queueEntry: {
                select: {
                    id: true,
                    ticketNumber: true,
                    partySize: true,
                    status: true,
                    joinedAt: true,
                    session: {
                        select: {
                            id: true,
                            status: true,
                            startsAt: true,
                            endsAt: true
                        }
                    }
                }
            }
        },
            orderBy: {
            expiresAt: "desc"
        }
    })

    return queuePasses
}