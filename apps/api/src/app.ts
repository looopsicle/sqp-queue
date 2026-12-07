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

import { prisma } from "./lib/prisma.js"

const app = express()

app.use(helmet())

app.use(
    cors({
        origin: process.env.FRONTEND_URL ? [process.env.FRONTEND_URL, true] : true,
        credentials: true,
    })
)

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