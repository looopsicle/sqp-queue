import { Router, Response } from "express";
import { VisitorTicket } from "../../data/dbTypes.js";
import {
  addTicketsToAccount,
  claimWorkerQrToAccount,
  getAccountWithTickets,
  getRideStatusesMap,
  updateAccountTicketAction,
} from "../../lib/prismaDbStore.js";
import {
  VisitorAuthenticatedRequest,
  requireVisitorAuth,
} from "../../middleware/requireVisitorAuth.js";

const router = Router();

router.use(requireVisitorAuth);

router.get("/", async (req: VisitorAuthenticatedRequest, res: Response) => {
  try {
    const accountId = req.visitorAccountId!;
    const [details, rideStatuses] = await Promise.all([
      getAccountWithTickets(accountId),
      getRideStatusesMap(),
    ]);
    if (!details.account) {
      return res.status(404).json({ error: "Akun tidak ditemukan." });
    }
    return res.status(200).json({
      account: details.account,
      activeTickets: details.activeTickets,
      historyTickets: details.historyTickets,
      rideStatuses,
    });
  } catch (err) {
    console.error("GET /api/db/tickets failed:", err);
    return res.status(500).json({ error: "Gagal memuat tiket." });
  }
});

router.post("/", async (req: VisitorAuthenticatedRequest, res: Response) => {
  try {
    const accountId = req.visitorAccountId!;
    const body = (req.body ?? {}) as {
      action?: "claim-qr" | "add-tickets";
      claimCode?: string;
      tickets?: VisitorTicket[];
    };

    if (body.action === "claim-qr") {
      const result = await claimWorkerQrToAccount({
        accountId,
        claimCode: body.claimCode || "",
      });
      if (!result.ok) {
        return res
          .status(result.statusCode ?? 400)
          .json({ error: result.error });
      }
      const rideStatuses = await getRideStatusesMap();
      return res.status(200).json({
        qr: result.qr,
        ticket: result.ticket,
        activeTickets: result.activeTickets,
        historyTickets: result.historyTickets,
        rideStatuses,
      });
    }

    if (body.action === "add-tickets") {
      if (!Array.isArray(body.tickets) || body.tickets.length === 0) {
        return res
          .status(400)
          .json({ error: "Daftar tiket tidak boleh kosong." });
      }
      const result = await addTicketsToAccount({
        accountId,
        tickets: body.tickets,
      });
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }
      const rideStatuses = await getRideStatusesMap();
      return res.status(200).json({
        activeTickets: result.activeTickets,
        historyTickets: result.historyTickets,
        rideStatuses,
      });
    }

    return res.status(400).json({
      error: "Action harus 'claim-qr' atau 'add-tickets'.",
    });
  } catch {
    return res.status(400).json({ error: "Request body tidak valid." });
  }
});

router.patch("/", async (req: VisitorAuthenticatedRequest, res: Response) => {
  try {
    const accountId = req.visitorAccountId!;
    const body = (req.body ?? {}) as {
      ticketId?: string;
      action?:
        | "join_queue"
        | "toggle_queue"
        | "leave_queue"
        | "use_ticket"
        | "complete_sub_activity"
        | "finish_ropes_early";
      subActivityId?: "kiddy-rope" | "rope-course" | "roll-glider";
      partySize?: number;
    };

    if (!body.ticketId || !body.action) {
      return res
        .status(400)
        .json({ error: "ticketId dan action wajib diisi." });
    }

    const result = await updateAccountTicketAction({
      accountId,
      ticketId: body.ticketId,
      action: body.action,
      subActivityId: body.subActivityId,
      partySize: body.partySize,
    });
    if (!result.ok) {
      return res
        .status(result.statusCode ?? 400)
        .json({ error: result.error });
    }

    const rideStatuses = await getRideStatusesMap();
    return res.status(200).json({
      ticket: result.ticket,
      activeTickets: result.activeTickets,
      historyTickets: result.historyTickets,
      rideStatuses,
    });
  } catch {
    return res
      .status(400)
      .json({ error: "Gagal memperbarui status tiket." });
  }
});

export default router;
