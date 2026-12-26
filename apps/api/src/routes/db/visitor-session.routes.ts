import { Router, Request, Response } from "express";
import { prisma } from "../../lib/prisma.js";
import { verifyGoogleIdToken } from "../../lib/google-oauth.js";
import {
  ensureGuestAccountForSession,
  getAccountWithTickets,
  getRideStatusesMap,
  migrateGuestTicketsToAccount,
  upsertGoogleLinkedAccount,
} from "../../lib/prismaDbStore.js";
import {
  VISITOR_GUEST_COOKIE_NAME,
  VISITOR_USER_COOKIE_NAME,
  VisitorAuthenticatedRequest,
  requireVisitorAuth,
} from "../../middleware/requireVisitorAuth.js";
import {
  getVapidPublicKey,
  removeAccountPushSubscription,
  saveAccountPushSubscription,
} from "../../lib/webPushService.js";
import {
  generateSessionToken,
  hashSessionToken,
  parseCookies,
} from "../../lib/workerRules.js";

const router = Router();

export { VISITOR_GUEST_COOKIE_NAME, VISITOR_USER_COOKIE_NAME };
const GUEST_SESSION_TTL_MS = 2 * 24 * 60 * 60 * 1000; // 2 days fixed from creation
const USER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days for Google OAuth

function buildCookieOptions(req: Request, maxAgeMs?: number) {
  const isHttps =
    req.secure ||
    req.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isHttps,
    ...(maxAgeMs !== undefined ? { maxAge: maxAgeMs } : {}),
  };
}

function isGoogleOAuthConfigured(): boolean {
  const cid = (process.env.GOOGLE_CLIENT_ID || "").trim();
  return Boolean(cid && cid !== "google-cloud-client-id" && cid.length > 10);
}

async function resolveValidGuestSession(req: Request) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[VISITOR_GUEST_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.guestSession.findUnique({
    where: { tokenHash },
  });
  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= Date.now()
  ) {
    return null;
  }
  return { rawToken, session };
}

async function resolveValidUserSession(req: Request) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[VISITOR_USER_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.userSession.findUnique({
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
    !session ||
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= Date.now()
  ) {
    return null;
  }
  return session;
}

// GET /api/db/visitor-session
router.get("/", async (req: Request, res: Response) => {
  try {
    const googleOAuthEnabled = isGoogleOAuthConfigured();
    const rideStatuses = await getRideStatusesMap();

    // 1. Check real UserSession cookie first
    const userSession = await resolveValidUserSession(req);
    if (userSession) {
      await prisma.userSession.update({
        where: { id: userSession.id },
        data: { lastActiveAt: new Date() },
      });
      const oauth =
        userSession.user.oauthAccounts.find(
          (a) => a.provider === "google" && a.email
        ) ?? userSession.user.oauthAccounts[0];

      if (oauth?.email) {
        const linkedAcc = await upsertGoogleLinkedAccount({
          email: oauth.email,
          providerAccountId: oauth.providerAccountId,
        });
        const details = await getAccountWithTickets(linkedAcc.id);
        if (details.account) {
          return res.status(200).json({
            authenticated: true,
            authMode: "google",
            returningDevice: true,
            googleOAuthEnabled,
            account: details.account,
            activeTickets: details.activeTickets,
            historyTickets: details.historyTickets,
            accounts: [details.account],
            rideStatuses,
          });
        }
      }
    }

    // 2. Check persistent per-device GuestSession cookie
    const guestResolved = await resolveValidGuestSession(req);
    if (guestResolved) {
      await prisma.guestSession.update({
        where: { id: guestResolved.session.id },
        data: { lastActiveAt: new Date() },
      });
      const details = await ensureGuestAccountForSession(
        guestResolved.session.id
      );
      return res.status(200).json({
        authenticated: true,
        authMode: "guest",
        returningDevice: true,
        guestExpiresAt: guestResolved.session.expiresAt.toISOString(),
        googleOAuthEnabled,
        account: details.account,
        activeTickets: details.activeTickets,
        historyTickets: details.historyTickets,
        accounts: details.account ? [details.account] : [],
        rideStatuses,
      });
    }

    return res.status(200).json({
      authenticated: false,
      authMode: null,
      returningDevice: false,
      googleOAuthEnabled,
      accounts: [],
      rideStatuses,
    });
  } catch (err) {
    console.error("GET /api/db/visitor-session failed:", err);
    return res
      .status(500)
      .json({ error: "Gagal memeriksa sesi pengunjung." });
  }
});

// POST /api/db/visitor-session/guest
router.post("/guest", async (req: Request, res: Response) => {
  try {
    const googleOAuthEnabled = isGoogleOAuthConfigured();
    const existing = await resolveValidGuestSession(req);

    if (existing) {
      const remainingMs = Math.max(
        0,
        existing.session.expiresAt.getTime() - Date.now()
      );
      await prisma.guestSession.update({
        where: { id: existing.session.id },
        data: { lastActiveAt: new Date() },
      });
      res.cookie(
        VISITOR_GUEST_COOKIE_NAME,
        existing.rawToken,
        buildCookieOptions(req, remainingMs)
      );
      const [details, rideStatuses] = await Promise.all([
        ensureGuestAccountForSession(existing.session.id),
        getRideStatusesMap(),
      ]);
      return res.status(200).json({
        authenticated: true,
        authMode: "guest",
        isNewSession: false,
        returningDevice: true,
        guestExpiresAt: existing.session.expiresAt.toISOString(),
        googleOAuthEnabled,
        account: details.account,
        activeTickets: details.activeTickets,
        historyTickets: details.historyTickets,
        accounts: details.account ? [details.account] : [],
        rideStatuses,
      });
    }

    const expiresAt = new Date(Date.now() + GUEST_SESSION_TTL_MS);
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const created = await prisma.guestSession.create({
      data: {
        tokenHash,
        expiresAt,
        lastActiveAt: new Date(),
      },
    });

    res.cookie(
      VISITOR_GUEST_COOKIE_NAME,
      rawToken,
      buildCookieOptions(req, GUEST_SESSION_TTL_MS)
    );

    const [details, rideStatuses] = await Promise.all([
      ensureGuestAccountForSession(created.id),
      getRideStatusesMap(),
    ]);

    return res.status(201).json({
      authenticated: true,
      authMode: "guest",
      isNewSession: true,
      returningDevice: false,
      guestExpiresAt: expiresAt.toISOString(),
      googleOAuthEnabled,
      account: details.account,
      activeTickets: details.activeTickets,
      historyTickets: details.historyTickets,
      accounts: details.account ? [details.account] : [],
      rideStatuses,
    });
  } catch (err) {
    console.error("POST /api/db/visitor-session/guest failed:", err);
    return res
      .status(500)
      .json({ error: "Gagal membuat sesi tamu persisten." });
  }
});

// POST /api/db/visitor-session/google
router.post("/google", async (req: Request, res: Response) => {
  try {
    const googleOAuthEnabled = isGoogleOAuthConfigured();
    const body = (req.body ?? {}) as {
      idToken?: string;
      accountId?: string;
    };

    let targetAccountId: string | null = null;
    let linkedUserId: string | null = null;

    if (
      typeof body.idToken === "string" &&
      body.idToken.trim() &&
      googleOAuthEnabled
    ) {
      let googleUser;
      try {
        googleUser = await verifyGoogleIdToken(body.idToken);
      } catch {
        return res
          .status(401)
          .json({ error: "Token Google OAuth tidak valid atau kedaluwarsa." });
      }

      let oauth = await prisma.oAuthAccount.findUnique({
        where: {
          provider_providerAccountId: {
            provider: "google",
            providerAccountId: googleUser.providerAccountId,
          },
        },
        select: { userId: true },
      });

      if (!oauth) {
        const createdUser = await prisma.user.create({
          data: {
            oauthAccounts: {
              create: {
                provider: "google",
                providerAccountId: googleUser.providerAccountId,
                email: googleUser.email,
              },
            },
          },
          select: { id: true },
        });
        oauth = { userId: createdUser.id };
      }

      linkedUserId = oauth.userId;
      const rawUserToken = generateSessionToken();
      await prisma.userSession.create({
        data: {
          userId: oauth.userId,
          tokenHash: hashSessionToken(rawUserToken),
          expiresAt: new Date(Date.now() + USER_SESSION_TTL_MS),
          lastActiveAt: new Date(),
        },
      });
      res.cookie(
        VISITOR_USER_COOKIE_NAME,
        rawUserToken,
        buildCookieOptions(req, USER_SESSION_TTL_MS)
      );

      const linkedAcc = await upsertGoogleLinkedAccount({
        email: googleUser.email,
        providerAccountId: googleUser.providerAccountId,
      });
      targetAccountId = linkedAcc.id;
    } else {
      return res.status(403).json({
        error: "Login Google tidak diaktifkan.",
      });
    }

    // Migrate any tickets owned by the current GuestSession cookie into targetAccountId
    let migratedTicketCount = 0;
    const guestResolved = await resolveValidGuestSession(req);
    if (guestResolved) {
      const migration = await migrateGuestTicketsToAccount(
        `guest-${guestResolved.session.id}`,
        targetAccountId
      );
      migratedTicketCount = migration.migratedCount;
      await prisma.guestSession.update({
        where: { id: guestResolved.session.id },
        data: {
          revokedAt: new Date(),
          ...(linkedUserId ? { userId: linkedUserId } : {}),
        },
      });
      res.clearCookie(VISITOR_GUEST_COOKIE_NAME, buildCookieOptions(req));
    }

    const [details, rideStatuses] = await Promise.all([
      getAccountWithTickets(targetAccountId),
      getRideStatusesMap(),
    ]);

    return res.status(200).json({
      authenticated: true,
      authMode: "google",
      migratedTicketCount,
      googleOAuthEnabled,
      account: details.account,
      activeTickets: details.activeTickets,
      historyTickets: details.historyTickets,
      accounts: details.account ? [details.account] : [],
      rideStatuses,
    });
  } catch (err) {
    console.error("POST /api/db/visitor-session/google failed:", err);
    return res.status(500).json({ error: "Gagal masuk dengan akun Google." });
  }
});

// POST /api/db/visitor-session/logout
router.post("/logout", async (req: Request, res: Response) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const rawGuest = cookies[VISITOR_GUEST_COOKIE_NAME];
    const rawUser = cookies[VISITOR_USER_COOKIE_NAME];

    if (rawGuest) {
      await prisma.guestSession.updateMany({
        where: {
          tokenHash: hashSessionToken(rawGuest),
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
    }

    if (rawUser) {
      await prisma.userSession.updateMany({
        where: {
          tokenHash: hashSessionToken(rawUser),
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
    }

    res.clearCookie(VISITOR_GUEST_COOKIE_NAME, buildCookieOptions(req));
    res.clearCookie(VISITOR_USER_COOKIE_NAME, buildCookieOptions(req));
    return res.status(200).json({ ok: true });
  } catch {
    res.clearCookie(VISITOR_GUEST_COOKIE_NAME, buildCookieOptions(req));
    res.clearCookie(VISITOR_USER_COOKIE_NAME, buildCookieOptions(req));
    return res.status(200).json({ ok: true });
  }
});

// GET /api/db/visitor-session/push-key
router.get("/push-key", async (_req: Request, res: Response) => {
  try {
    const publicKey = await getVapidPublicKey();
    return res.status(200).json({ publicKey });
  } catch (err) {
    console.error("GET /api/db/visitor-session/push-key failed:", err);
    return res.status(500).json({ error: "Gagal memuat kunci Web Push." });
  }
});

// POST /api/db/visitor-session/push-subscribe
router.post(
  "/push-subscribe",
  requireVisitorAuth,
  async (req: VisitorAuthenticatedRequest, res: Response) => {
    try {
      const accountId = req.visitorAccountId!;
      const body = (req.body ?? {}) as {
        subscription?: {
          endpoint?: string;
          keys?: { p256dh?: string; auth?: string };
        };
      };
      const sub = body.subscription;
      if (
        !sub ||
        typeof sub.endpoint !== "string" ||
        !sub.endpoint.startsWith("https://") ||
        !sub.keys ||
        typeof sub.keys.p256dh !== "string" ||
        !sub.keys.p256dh.trim() ||
        typeof sub.keys.auth !== "string" ||
        !sub.keys.auth.trim()
      ) {
        return res
          .status(400)
          .json({ error: "Data langganan Web Push tidak valid." });
      }
      const count = await saveAccountPushSubscription(
        accountId,
        {
          endpoint: sub.endpoint.trim(),
          keys: {
            p256dh: sub.keys.p256dh.trim(),
            auth: sub.keys.auth.trim(),
          },
        },
        req.get("user-agent")
      );
      return res.status(200).json({ ok: true, count });
    } catch (err) {
      console.error("POST /api/db/visitor-session/push-subscribe failed:", err);
      return res.status(500).json({ error: "Gagal menyimpan notifikasi push." });
    }
  }
);

// DELETE /api/db/visitor-session/push-subscribe
router.delete(
  "/push-subscribe",
  requireVisitorAuth,
  async (req: VisitorAuthenticatedRequest, res: Response) => {
    try {
      const accountId = req.visitorAccountId!;
      const body = (req.body ?? {}) as { endpoint?: string };
      await removeAccountPushSubscription(
        accountId,
        typeof body.endpoint === "string" && body.endpoint.trim()
          ? body.endpoint.trim()
          : undefined
      );
      return res.status(200).json({ ok: true });
    } catch (err) {
      console.error("DELETE /api/db/visitor-session/push-subscribe failed:", err);
      return res.status(500).json({ error: "Gagal menghapus notifikasi push." });
    }
  }
);

export default router;
