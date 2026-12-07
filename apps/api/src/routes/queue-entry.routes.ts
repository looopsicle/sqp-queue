
import { Router } from "express"
import { authenticate } from "../middlewares/authenticate.js"
import { authenticateGuest } from "../middlewares/authenticate-guest.js"
import {
    joinQueueController,
    getMyQueueEntriesController,
    getMyQueueEntryByIdController,
} from "../controllers/queue-entry.controller.js"

const router = Router()

// Join Queue
router.post("/join/user", authenticate, joinQueueController)
router.post("/join/guest", authenticateGuest, joinQueueController)

// Get my Queue Entries
router.get("/my/user", authenticate, getMyQueueEntriesController)
router.get("/my/guest", authenticateGuest, getMyQueueEntriesController)

// Get Queue Entry detail
router.get("/:id/user", authenticate, getMyQueueEntryByIdController)
router.get("/:id/guest", authenticateGuest, getMyQueueEntryByIdController)

export default router
