import { Router, Request, Response } from "express";
import {
  getAccountWithTickets,
  getRideStatusesMap,
  loginAccount,
  registerAccount,
  updateAccountProfile,
} from "../../lib/prismaDbStore.js";
import {
  VisitorAuthenticatedRequest,
  requireVisitorAuth,
} from "../../middleware/requireVisitorAuth.js";

const router = Router();

router.get(
  "/",
  requireVisitorAuth,
  async (req: VisitorAuthenticatedRequest, res: Response) => {
    try {
      const accountId = req.visitorAccountId!;
      const [details, rideStatuses] = await Promise.all([
        getAccountWithTickets(accountId),
        getRideStatusesMap(),
      ]);

      if (!details.account) {
        return res
          .status(404)
          .json({ error: "Akun tidak ditemukan.", accounts: [], rideStatuses });
      }

      return res.status(200).json({
        accounts: [details.account],
        rideStatuses,
        account: details.account,
        activeTickets: details.activeTickets,
        historyTickets: details.historyTickets,
      });
    } catch (err) {
      console.error("GET /api/db/accounts failed:", err);
      return res.status(500).json({ error: "Gagal memuat akun dari database." });
    }
  }
);

router.post("/", async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as {
      action?: "register" | "login" | "switch";
      username?: string;
      fullName?: string;
      email?: string;
      phone?: string;
      password?: string;
      identifier?: string;
      accountId?: string;
    };

    if (body.action === "switch") {
      return res.status(403).json({
        error: "Aksi pindah akun dinonaktifkan demi keamanan.",
      });
    }

    if (body.action === "register") {
      const result = await registerAccount({
        username: body.username || "",
        fullName: body.fullName,
        email: body.email || "",
        phone: body.phone,
        password: body.password || "",
      });
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }
      const rideStatuses = await getRideStatusesMap();
      return res.status(201).json({
        account: result.account,
        activeTickets: result.activeTickets,
        historyTickets: result.historyTickets,
        accounts: result.account ? [result.account] : [],
        rideStatuses,
      });
    }

    if (body.action === "login") {
      const result = await loginAccount({
        identifier: body.identifier,
        password: body.password,
        accountId: body.accountId,
        bypassPassword: false,
      });
      if (!result.ok) {
        return res.status(401).json({ error: result.error });
      }
      const rideStatuses = await getRideStatusesMap();
      return res.status(200).json({
        account: result.account,
        activeTickets: result.activeTickets,
        historyTickets: result.historyTickets,
        accounts: result.account ? [result.account] : [],
        rideStatuses,
      });
    }

    return res.status(400).json({
      error: "Action harus 'register' atau 'login'.",
    });
  } catch {
    return res.status(400).json({ error: "Request body tidak valid." });
  }
});

router.patch(
  "/",
  requireVisitorAuth,
  async (req: VisitorAuthenticatedRequest, res: Response) => {
    try {
      const accountId = req.visitorAccountId!;
      const body = (req.body ?? {}) as {
        username?: string;
        fullName?: string;
        email?: string;
        phone?: string;
        currentPassword?: string;
        newPassword?: string;
      };

      const result = await updateAccountProfile({
        accountId,
        username: body.username,
        fullName: body.fullName,
        email: body.email,
        phone: body.phone,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
      });
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }

      const [details, rideStatuses] = await Promise.all([
        getAccountWithTickets(accountId),
        getRideStatusesMap(),
      ]);
      return res.status(200).json({
        account: result.account,
        activeTickets: details.activeTickets,
        historyTickets: details.historyTickets,
        accounts: result.account ? [result.account] : [],
        rideStatuses,
      });
    } catch {
      return res.status(400).json({ error: "Gagal memperbarui profil." });
    }
  }
);

export default router;
