import { Router } from "express"

import {
    getExternalTickets,
    getExternalTicketById,
    createExternalTicketController,
} from "../controllers/external-ticket.controller.js"

import { authenticate } from "../middlewares/authenticate.js"
import { authorizeRole } from "../middlewares/staff-authorization.js"

const router = Router()

// All routes require an active staff account.
router.use(authenticate, authorizeRole("SUPER_ADMIN", "STAFF"))

router.get("/", getExternalTickets)

router.get("/:id", getExternalTicketById)

router.post("/", createExternalTicketController)

export default router