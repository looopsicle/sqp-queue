import "dotenv/config"
import express from "express"
import cors from "cors"
import helmet from "helmet"

import authRouter from "./routes/auth.routes.js"
import guestRouter from "./routes/guest.routes.js"
import dbRouter from "./routes/db/index.js"
import workerRouter from "./routes/worker/index.js"
import adminRouter from "./routes/admin/index.js"

import { prisma } from "./lib/prisma.js"

const app = express()

app.use(helmet())

app.use(
    cors({
        origin: process.env.FRONTEND_URL ? [process.env.FRONTEND_URL, true] : true,
        credentials: true,
    })
);

app.use(express.json({ limit: "6mb" }))

app.use("/api/auth", authRouter) //npm run dev --workspace=@app/api
app.use("/api/guest", guestRouter)
app.use("/api/db", dbRouter)
app.use("/api/worker", workerRouter)
app.use("/api/admin", adminRouter)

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