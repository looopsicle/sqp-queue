import { Router, Request, Response } from "express";
import { prisma } from "../../lib/prisma.js";
import {
  generateSessionToken,
  hashSessionToken,
  parseCookies,
  verifyPassword,
} from "../../lib/workerRules.js";
import {
  ADMIN_COOKIE_NAME,
  AdminProfilePublic,
  resolveAdminSessionFromRequest,
} from "../../middleware/requireAdminAuth.js";

const router = Router();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function sanitizeAdmin(row: {
  id: string;
  username: string;
  email: string;
  fullName: string;
  employeeCode: string;
  avatarUrl: string;
}): AdminProfilePublic {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    fullName: row.fullName,
    employeeCode: row.employeeCode,
    role: "ADMIN",
    avatarUrl: row.avatarUrl,
  };
}

router.post("/login", async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as {
      identifier?: string;
      password?: string;
    };

    const identifier = (body.identifier || "").trim();
    const password = body.password || "";

    if (!identifier || !password) {
      return res
        .status(400)
        .json({ error: "Username/email dan password wajib diisi." });
    }

    const account = await prisma.staffAccount.findFirst({
      where: {
        OR: [
          { username: { equals: identifier, mode: "insensitive" } },
          { email: { equals: identifier, mode: "insensitive" } },
          { employeeCode: { equals: identifier, mode: "insensitive" } },
        ],
      },
    });

    if (
      !account ||
      !account.isActive ||
      !verifyPassword(password, account.passwordHash)
    ) {
      return res
        .status(401)
        .json({ error: "Email / ID Admin atau password salah." });
    }

    if (account.assignedAttractionId !== "all") {
      return res.status(403).json({
        error:
          "Akses ditolak: akun petugas satu wahana hanya dapat masuk melalui /worker.",
      });
    }

    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await prisma.staffSession.create({
      data: {
        staffAccountId: account.id,
        tokenHash,
        expiresAt,
      },
    });

    const isHttps =
      req.secure ||
      req.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";

    res.cookie(ADMIN_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_MS,
      secure: isHttps,
    });

    return res.status(200).json({
      authenticated: true,
      admin: sanitizeAdmin(account),
    });
  } catch (err) {
    console.error("POST /api/admin/auth/login failed:", err);
    return res.status(500).json({ error: "Gagal memproses login admin." });
  }
});

router.post("/logout", async (req: Request, res: Response) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[ADMIN_COOKIE_NAME];
    if (rawToken) {
      await prisma.staffSession.updateMany({
        where: {
          tokenHash: hashSessionToken(rawToken),
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
    }
    res.clearCookie(ADMIN_COOKIE_NAME, { path: "/" });
    return res.status(200).json({ ok: true });
  } catch {
    res.clearCookie(ADMIN_COOKIE_NAME, { path: "/" });
    return res.status(200).json({ ok: true });
  }
});

router.get("/me", async (req: Request, res: Response) => {
  try {
    const resolved = await resolveAdminSessionFromRequest(req);
    if (!resolved) {
      return res.status(200).json({ authenticated: false, admin: null });
    }
    return res.status(200).json({
      authenticated: true,
      admin: resolved.admin,
    });
  } catch (err) {
    console.error("GET /api/admin/auth/me failed:", err);
    return res.status(500).json({ error: "Gagal memeriksa sesi admin." });
  }
});

export default router;
