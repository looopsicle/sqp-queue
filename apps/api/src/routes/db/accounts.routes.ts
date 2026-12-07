import { Router, Request, Response } from "express";
import {
  getAccountWithTickets,
  getRideStatusesMap,
  listAccounts,
  loginAccount,
  registerAccount,
  updateAccountProfile,
} from "../../lib/prismaDbStore.js";

const router = Router();

router.get("/", async (req: Request, res: Response) => {
  try {
    const accountId =
      typeof req.query.accountId === "string" ? req.query.accountId : null;
    const [accounts, rideStatuses] = await Promise.all([
      listAccounts(),
      getRideStatusesMap(),
    ]);

    if (accountId) {
      const details = await getAccountWithTickets(accountId);
      if (!details.account) {
        return res
          .status(404)
          .json({ error: "Akun tidak ditemukan.", accounts, rideStatuses });
      }
      return res.status(200).json({
        accounts,
        rideStatuses,
        account: details.account,
        activeTickets: details.activeTickets,
        historyTickets: details.historyTickets,
      });
    }

    return res.status(200).json({ accounts, rideStatuses });
  } catch (err) {
    console.error("GET /api/db/accounts failed:", err);
    return res.status(500).json({ error: "Gagal memuat akun dari database." });
  }
});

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
      bypassPassword?: boolean;
    };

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
      const [accounts, rideStatuses] = await Promise.all([
        listAccounts(),
        getRideStatusesMap(),
      ]);
      return res.status(201).json({
        account: result.account,
        activeTickets: result.activeTickets,
        historyTickets: result.historyTickets,
        accounts,
        rideStatuses,
      });
    }

    if (body.action === "login" || body.action === "switch") {
      const result = await loginAccount({
        identifier: body.identifier,
        password: body.password,
        accountId: body.accountId,
        bypassPassword:
          body.action === "switch" ? true : Boolean(body.bypassPassword),
      });
      if (!result.ok) {
        return res.status(401).json({ error: result.error });
      }
      const [accounts, rideStatuses] = await Promise.all([
        listAccounts(),
        getRideStatusesMap(),
      ]);
      return res.status(200).json({
        account: result.account,
        activeTickets: result.activeTickets,
        historyTickets: result.historyTickets,
        accounts,
        rideStatuses,
      });
    }

    return res.status(400).json({
      error: "Action harus 'register', 'login', atau 'switch'.",
    });
  } catch {
    return res.status(400).json({ error: "Request body tidak valid." });
  }
});

router.patch("/", async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as {
      accountId?: string;
      username?: string;
      fullName?: string;
      email?: string;
      phone?: string;
      currentPassword?: string;
      newPassword?: string;
    };

    if (!body.accountId) {
      return res.status(400).json({ error: "accountId wajib diisi." });
    }

    const result = await updateAccountProfile({
      accountId: body.accountId,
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

    const [details, accounts, rideStatuses] = await Promise.all([
      getAccountWithTickets(body.accountId),
      listAccounts(),
      getRideStatusesMap(),
    ]);
    return res.status(200).json({
      account: result.account,
      activeTickets: details.activeTickets,
      historyTickets: details.historyTickets,
      accounts,
      rideStatuses,
    });
  } catch {
    return res.status(400).json({ error: "Gagal memperbarui profil." });
  }
});

export default router;
