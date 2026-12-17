import { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import {
  ensureGuestAccountForSession,
  upsertGoogleLinkedAccount,
} from "../lib/prismaDbStore.js";
import { hashSessionToken, parseCookies } from "../lib/workerRules.js";

export const VISITOR_GUEST_COOKIE_NAME = "sqp_guest_session";
export const VISITOR_USER_COOKIE_NAME = "sqp_visitor_user_session";

export interface VisitorAuthenticatedRequest extends Request {
  visitorAccountId?: string;
  visitorAuthMode?: "guest" | "google";
  visitorGuestSessionId?: string;
  visitorUserId?: string;
}

export type ResolvedVisitorSession =
  | {
      accountId: string;
      authMode: "google";
      userId: string;
      sessionId: string;
    }
  | {
      accountId: string;
      authMode: "guest";
      guestSessionId: string;
    };

export async function resolveVisitorSessionFromRequest(
  req: Request
): Promise<ResolvedVisitorSession | null> {
  const cookies = parseCookies(req.headers.cookie);

  const rawUserToken = cookies[VISITOR_USER_COOKIE_NAME];
  if (rawUserToken) {
    const tokenHash = hashSessionToken(rawUserToken);
    const userSession = await prisma.userSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            oauthAccounts: { orderBy: { createdAt: "desc" } },
          },
        },
      },
    });
    if (
      userSession &&
      userSession.revokedAt === null &&
      userSession.expiresAt.getTime() > Date.now()
    ) {
      const oauth =
        userSession.user.oauthAccounts.find(
          (a) => a.provider === "google" && a.email
        ) ?? userSession.user.oauthAccounts[0];
      if (oauth?.email) {
        const linkedAcc = await upsertGoogleLinkedAccount({
          email: oauth.email,
          providerAccountId: oauth.providerAccountId,
        });
        return {
          accountId: linkedAcc.id,
          authMode: "google",
          userId: userSession.userId,
          sessionId: userSession.id,
        };
      }
    }
  }

  const rawGuestToken = cookies[VISITOR_GUEST_COOKIE_NAME];
  if (rawGuestToken) {
    const tokenHash = hashSessionToken(rawGuestToken);
    const guestSession = await prisma.guestSession.findUnique({
      where: { tokenHash },
    });
    if (
      guestSession &&
      guestSession.revokedAt === null &&
      guestSession.expiresAt.getTime() > Date.now()
    ) {
      const details = await ensureGuestAccountForSession(guestSession.id);
      if (details.account) {
        return {
          accountId: details.account.id,
          authMode: "guest",
          guestSessionId: guestSession.id,
        };
      }
    }
  }

  return null;
}

/**
 * Enforces an authenticated Visitor session (401 when unauthenticated).
 */
export async function requireVisitorAuth(
  req: VisitorAuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const resolved = await resolveVisitorSessionFromRequest(req);
    if (!resolved) {
      res.status(401).json({
        error: "Sesi pengunjung tidak valid atau telah berakhir.",
      });
      return;
    }
    req.visitorAccountId = resolved.accountId;
    req.visitorAuthMode = resolved.authMode;
    if (resolved.authMode === "guest") {
      req.visitorGuestSessionId = resolved.guestSessionId;
    } else {
      req.visitorUserId = resolved.userId;
    }
    next();
  } catch (err) {
    console.error("requireVisitorAuth failed:", err);
    res.status(500).json({ error: "Gagal memverifikasi sesi pengunjung." });
  }
}
