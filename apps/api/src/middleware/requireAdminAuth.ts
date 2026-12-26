import { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { hashSessionToken, parseCookies } from "../lib/workerRules.js";

export const ADMIN_COOKIE_NAME = "sqp_admin_session";

export interface AdminProfilePublic {
  id: string;
  username: string;
  email: string;
  fullName: string;
  employeeCode: string;
  role: "ADMIN";
  avatarUrl: string;
}

export interface AdminAuthenticatedRequest extends Request {
  admin?: AdminProfilePublic;
  adminSessionId?: string;
}

export async function resolveAdminSessionFromRequest(
  req: Request
): Promise<{ admin: AdminProfilePublic; sessionId: string } | null> {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[ADMIN_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.staffSession.findUnique({
    where: { tokenHash },
    include: { staffAccount: true },
  });

  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= Date.now() ||
    !session.staffAccount.isActive ||
    session.staffAccount.assignedAttractionId !== "all"
  ) {
    return null;
  }

  return {
    sessionId: session.id,
    admin: {
      id: session.staffAccount.id,
      username: session.staffAccount.username,
      email: session.staffAccount.email,
      fullName: session.staffAccount.fullName,
      employeeCode: session.staffAccount.employeeCode,
      role: "ADMIN",
      avatarUrl: session.staffAccount.avatarUrl,
    },
  };
}

/**
 * Enforces an authenticated park-wide Admin / Supervisor session.
 */
export async function requireAdminAuth(
  req: AdminAuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const resolved = await resolveAdminSessionFromRequest(req);
    if (!resolved) {
      res.status(401).json({
        error: "Sesi admin tidak valid atau telah berakhir. Silakan login kembali.",
      });
      return;
    }
    req.admin = resolved.admin;
    req.adminSessionId = resolved.sessionId;
    next();
  } catch (err) {
    console.error("requireAdminAuth failed:", err);
    res.status(500).json({ error: "Gagal memverifikasi sesi admin." });
  }
}
