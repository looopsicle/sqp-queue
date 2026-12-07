
import { Router } from "express"
import { authenticate } from "../middlewares/authenticate.js"
import { authorizeRole } from "../middlewares/staff-authorization.js"
import {
    callNextQueueController,
    recordBoardingController,
    completeOccupancyController,
} from "../controllers/queue-operation.controller.js"
import {
    listQueueOperationLogsController,
    getQueueOperationLogByIdController,
} from "../controllers/queue-operation-log.controller.js"

const router = Router()

// ==========================================
// QUEUE OPERATION LOG
// ==========================================

router.get(
    "/logs",
    authenticate,
    authorizeRole("SUPER_ADMIN", "STAFF"),
    listQueueOperationLogsController,
)

router.get(
    "/logs/:id",
    authenticate,
    authorizeRole("SUPER_ADMIN", "STAFF"),
    getQueueOperationLogByIdController,
)

// ==========================================
// QUEUE OPERATIONS
// ==========================================

router.post(
    "/sessions/:sessionId/call-next",
    authenticate,
    authorizeRole("SUPER_ADMIN", "STAFF"),
    callNextQueueController,
)

router.post(
    "/entries/:entryId/record-boarding",
    authenticate,
    authorizeRole("SUPER_ADMIN", "STAFF"),
    recordBoardingController,
)

router.patch(
    "/occupancies/:occupancyId/complete",
    authenticate,
    authorizeRole("SUPER_ADMIN", "STAFF"),
    completeOccupancyController,
)

export default router
