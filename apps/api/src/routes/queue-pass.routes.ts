import { Router } from "express"

import {
    getQueuePasses,
    getQueuePassById,
    createQueuePassController,
    claimQueuePassByUser,
    claimQueuePassByGuest,
    getMyQueuePassesByUser,
    getMyQueuePassesByGuest
} from "../controllers/queue-pass.controller.js"

import { authenticate } from "../middlewares/authenticate.js"
import { authenticateGuest } from "../middlewares/authenticate-guest.js"
import { authorizeRole } from "../middlewares/staff-authorization.js"

const router = Router()

// Visitor claim endpoints.
router.post(
  "/claim/user",
  authenticate,
  claimQueuePassByUser
)

router.post(
  "/claim/guest",
  authenticateGuest,
  claimQueuePassByGuest
)

// Visitor's own Queue Passes.
router.get(
  "/my/user",
  authenticate,
  getMyQueuePassesByUser
)

router.get(
  "/my/guest",
  authenticateGuest,
  getMyQueuePassesByGuest
)

// Staff-only management endpoints.
router.get(
  "/",
  authenticate,
  authorizeRole("SUPER_ADMIN", "STAFF"),
  getQueuePasses
)

router.get(
  "/:id",
  authenticate,
  authorizeRole("SUPER_ADMIN", "STAFF"),
  getQueuePassById
)

router.post(
  "/",
  authenticate,
  authorizeRole("SUPER_ADMIN", "STAFF"),
  createQueuePassController
)

export default router