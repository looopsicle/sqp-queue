
import { Router } from "express";

import { authenticate } from "../middlewares/authenticate.js";
import { authorizeRole } from "../middlewares/staff-authorization.js";

import {
    createQueueSessionController,
    deleteQueueSessionController,
    getQueueSessionById,
    getQueueSessions,
    updateQueueSessionController,
    updateQueueSessionStatusController,
} from "../controllers/queue-session.controller.js";

const router = Router()

// Semua endpoint memerlukan autentikasi.
router.use(authenticate)

// SUPER_ADMIN dan STAFF boleh melihat sesi.
router.get(
    "/",
    authorizeRole("SUPER_ADMIN", "STAFF"),
    getQueueSessions,
)

router.get(
    "/:id",
    authorizeRole("SUPER_ADMIN", "STAFF"),
    getQueueSessionById,
)

// Hanya SUPER_ADMIN yang boleh mengelola sesi.
router.post(
    "/",
    authorizeRole("SUPER_ADMIN"),
    createQueueSessionController,
)

router.patch(
    "/:id",
    authorizeRole("SUPER_ADMIN"),
    updateQueueSessionController,
)

router.patch(
    "/:id/status",
    authorizeRole("SUPER_ADMIN"),
    updateQueueSessionStatusController,
)

router.delete(
    "/:id",
    authorizeRole("SUPER_ADMIN"),
    deleteQueueSessionController,
)

export default router