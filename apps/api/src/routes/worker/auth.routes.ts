import { Router, Request, Response } from "express";
import { prisma } from "../../lib/prisma.js";
import { StaffProfilePublic } from "../../data/dbTypes.js";
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  isValidAttractionId,
  parseCookies,
  verifyPassword,
} from "../../lib/workerRules.js";
import {
  AuthenticatedRequest,
  STAFF_COOKIE_NAME,
  requireStaffAuth,
  resolveStaffSessionFromRequest,
} from "../../middleware/requireStaffAuth.js";

const router = Router();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function sanitizeStaff(row: {
  id: string;
  username: string;
  email: string;
  fullName: string;
  employeeCode: string;
  assignedAttractionId: string;
  avatarUrl: string;
  mustChangePassword?: boolean;
}): StaffProfilePublic {
  const attr = isValidAttractionId(row.assignedAttractionId)
    ? row.assignedAttractionId
    : "sqp-express";
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    fullName: row.fullName,
    employeeCode: row.employeeCode,
    assignedAttractionId: attr,
    avatarUrl: row.avatarUrl,
    mustChangePassword: Boolean(row.mustChangePassword),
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

    const staff = await prisma.staffAccount.findFirst({
      where: {
        OR: [
          { username: { equals: identifier, mode: "insensitive" } },
          { email: { equals: identifier, mode: "insensitive" } },
        ],
      },
    });

    if (
      !staff ||
      !staff.isActive ||
      !verifyPassword(password, staff.passwordHash)
    ) {
      return res
        .status(401)
        .json({ error: "Username/email atau password petugas salah." });
    }

    if (!isValidAttractionId(staff.assignedAttractionId)) {
      return res.status(403).json({
        error:
          "Akun Supervisor/Admin menggunakan halaman /admin/login, bukan Portal Petugas satu wahana.",
      });
    }

    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await prisma.staffSession.create({
      data: {
        staffAccountId: staff.id,
        tokenHash,
        expiresAt,
      },
    });

    const isHttps =
      req.secure ||
      req.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";

    res.cookie(STAFF_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_MS,
      secure: isHttps,
    });

    return res.status(200).json({
      authenticated: true,
      staff: sanitizeStaff(staff),
    });
  } catch (err) {
    console.error("POST /api/worker/auth/login failed:", err);
    return res.status(500).json({ error: "Gagal memproses login petugas." });
  }
});

router.post("/logout", async (req: Request, res: Response) => {
  try {
    const resolved = await resolveStaffSessionFromRequest(req);
    const body = (req.body ?? {}) as { reason?: string; note?: string };
    const reason = (body.reason || "Keluar sesi").trim().slice(0, 120);
    const note = (body.note || "").trim().slice(0, 300);

    if (resolved?.staff) {
      await prisma.workerActivityLog.create({
        data: {
          attractionId: resolved.staff.assignedAttractionId,
          staffAccountId: resolved.staff.id,
          category: "STAFF_SIGNOUT",
          referenceCode: reason || "Keluar",
          summary: `${resolved.staff.fullName} (${resolved.staff.username}) sign out — Alasan: ${reason}${note ? ` (${note})` : ""}`,
          statusBadge: "UNREAD",
          metadataJson: JSON.stringify({
            reason,
            note,
            staffUsername: resolved.staff.username,
            staffFullName: resolved.staff.fullName,
          }),
        },
      });
    }

    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[STAFF_COOKIE_NAME];
    if (rawToken) {
      await prisma.staffSession.updateMany({
        where: {
          tokenHash: hashSessionToken(rawToken),
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
    }
    res.clearCookie(STAFF_COOKIE_NAME, { path: "/" });
    return res.status(200).json({ ok: true });
  } catch {
    res.clearCookie(STAFF_COOKIE_NAME, { path: "/" });
    return res.status(200).json({ ok: true });
  }
});

router.post(
  "/change-password",
  requireStaffAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const staff = req.staff!;
      const body = (req.body ?? {}) as {
        currentPassword?: string;
        newPassword?: string;
      };
      const currentPassword = body.currentPassword || "";
      const newPassword = body.newPassword || "";

      if (!currentPassword || !newPassword) {
        return res.status(400).json({
          error: "Password saat ini dan password baru wajib diisi.",
        });
      }
      if (newPassword.length < 8) {
        return res.status(400).json({
          error: "Password baru minimal 8 karakter.",
        });
      }
      if (newPassword === currentPassword) {
        return res.status(400).json({
          error: "Password baru tidak boleh sama dengan password awal.",
        });
      }

      const row = await prisma.staffAccount.findUnique({
        where: { id: staff.id },
      });
      if (!row || !verifyPassword(currentPassword, row.passwordHash)) {
        return res.status(401).json({
          error: "Password saat ini tidak sesuai.",
        });
      }

      const updated = await prisma.staffAccount.update({
        where: { id: staff.id },
        data: {
          passwordHash: hashPassword(newPassword),
          mustChangePassword: false,
        },
      });

      await prisma.workerActivityLog.create({
        data: {
          attractionId: staff.assignedAttractionId,
          staffAccountId: staff.id,
          category: "PASSWORD_CHANGED",
          referenceCode: staff.username,
          summary: `${staff.fullName} memperbarui password login pertama kali.`,
          statusBadge: "UPDATED",
        },
      });

      return res.status(200).json({
        ok: true,
        staff: sanitizeStaff(updated),
      });
    } catch (err) {
      console.error("POST /api/worker/auth/change-password failed:", err);
      return res.status(500).json({ error: "Gagal mengubah password petugas." });
    }
  }
);

router.get("/me", async (req: Request, res: Response) => {
  try {
    const resolved = await resolveStaffSessionFromRequest(req);
    if (!resolved) {
      return res.status(200).json({ authenticated: false, staff: null });
    }
    return res.status(200).json({
      authenticated: true,
      staff: resolved.staff,
    });
  } catch (err) {
    console.error("GET /api/worker/auth/me failed:", err);
    return res.status(500).json({ error: "Gagal memeriksa sesi petugas." });
  }
});

export default router;
