import "dotenv/config"
import express from "express"
import cors from "cors"
import helmet from "helmet"

import authRouter from "./routes/auth.routes.js"
import guestRouter from "./routes/guest.routes.js"
import dbRouter from "./routes/db/index.js"
import workerRouter from "./routes/worker/index.js"
import adminRouter from "./routes/admin/index.js"
import attractionRouter from "./routes/attraction.routes.js"
import staffRouter from "./routes/staff.routes.js"
import shiftRouter from "./routes/shift.routes.js"
import queueSessionRouter from "./routes/queue-session.routes.js"
import externalTicketRouter from "./routes/external-ticket.routes.js"
import queuePassRouter from "./routes/queue-pass.routes.js"
import queueEntryRouter from "./routes/queue-entry.routes.js"
import queueOperationRouter from "./routes/queue-operation.routes.js"

import { prisma } from "./lib/prisma.js"
import { createRateLimiter } from "./middleware/rateLimit.js"

const app = express()

app.set("trust proxy", 1)

app.use(
    helmet({
        crossOriginResourcePolicy: { policy: "same-site" },
        contentSecurityPolicy: false,
    })
)

const isProduction = process.env.NODE_ENV === "production"
const allowedOrigins = (process.env.FRONTEND_URL ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)

app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin) {
                callback(null, true)
                return
            }
            if (!isProduction) {
                callback(null, true)
                return
            }
            if (allowedOrigins.includes(origin)) {
                callback(null, true)
                return
            }
            callback(new Error(`Origin not allowed by CORS: ${origin}`))
        },
        credentials: true,
    })
)

const staffLoginRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 15,
    message: "Terlalu banyak percobaan login. Silakan tunggu beberapa menit sebelum mencoba lagi.",
})

const visitorMutationRateLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 250,
    message: "Terlalu banyak permintaan dalam waktu singkat. Mohon coba sebentar lagi.",
})

const visitorReadRateLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 2500,
    message: "Terlalu banyak permintaan dalam waktu singkat. Mohon coba sebentar lagi.",
})

const visitorDbRateLimit = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
        visitorReadRateLimiter(req, res, next)
        return
    }
    visitorMutationRateLimiter(req, res, next)
}

const workerOcrRateLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 40,
    message: "Terlalu banyak permintaan scan OCR dalam waktu singkat. Mohon tunggu sebentar atau gunakan Input Manual.",
})

app.use("/api/worker/auth/login", staffLoginRateLimiter)
app.use("/api/admin/auth/login", staffLoginRateLimiter)
app.use("/api/worker/ocr", workerOcrRateLimiter)
app.use("/api/db/visitor-session/guest", visitorMutationRateLimiter)
app.use("/api/db/accounts", visitorDbRateLimit)
app.use("/api/db/tickets", visitorDbRateLimit)

app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate")
    next()
})

app.use(express.json({ limit: "6mb" }))

app.use("/api/auth", authRouter) //npm run dev --workspace=@app/api
app.use("/api/guest", guestRouter)
app.use("/api/db", dbRouter)
app.use("/api/worker", workerRouter)
app.use("/api/admin", adminRouter)
app.use("/api/attractions", attractionRouter)
app.use("/api/staff", staffRouter)
app.use("/api/shifts", shiftRouter)
app.use("/api/queue-sessions", queueSessionRouter)
app.use("/api/external-tickets", externalTicketRouter)
app.use("/api/queue-passes", queuePassRouter)
app.use("/api/queue-entries", queueEntryRouter)
app.use("/api/queue-operations", queueOperationRouter)

app.get("/api/health", async (_req, res) => {
    try {
        await prisma.$queryRaw`SELECT 1`;

        res.status(200).json({
            success: true,
            message: "SQP Queue API is running",
            database: "connected",
        })
    } catch (error) {
        console.error("Database health check failed:", error);

        res.status(503).json({
            success: false,
            message: "SQP Queue API is running, but database is unavailable",
            database: "disconnected",
        })
    }
})

export default app