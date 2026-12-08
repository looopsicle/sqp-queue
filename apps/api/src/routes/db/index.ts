import { Router } from "express";
import accountsRouter from "./accounts.routes.js";
import ticketsRouter from "./tickets.routes.js";
import workerQrRouter from "./worker-qr.routes.js";
import visitorSessionRouter from "./visitor-session.routes.js";

const dbRouter = Router();

dbRouter.use("/accounts", accountsRouter);
dbRouter.use("/tickets", ticketsRouter);
dbRouter.use("/worker-qr", workerQrRouter);
dbRouter.use("/visitor-session", visitorSessionRouter);

export default dbRouter;
