import * as webpush from "web-push";
import { prisma } from "./prisma.js";

const VAPID_KEYS_ROW_ID = "__vapid-keys__";
const PUSH_SUB_PREFIX = "__push-sub__:";

export interface StoredPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string | undefined;
  createdAt: string;
}

interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
}

let cachedVapidKeys: VapidKeyPair | null = null;
let vapidConfigured = false;

async function ensureVapidConfigured(): Promise<VapidKeyPair> {
  if (cachedVapidKeys && vapidConfigured) {
    return cachedVapidKeys;
  }

  const envPub = (process.env.VAPID_PUBLIC_KEY || "").trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject =
    (process.env.VAPID_SUBJECT || "").trim() ||
    "mailto:ops@scientiasquarepark.com";

  if (envPub && envPriv) {
    cachedVapidKeys = { publicKey: envPub, privateKey: envPriv };
    webpush.setVapidDetails(subject, envPub, envPriv);
    vapidConfigured = true;
    return cachedVapidKeys;
  }

  const existingRow = await prisma.rideOperationalConfig.findUnique({
    where: { id: VAPID_KEYS_ROW_ID },
  });
  if (existingRow) {
    try {
      const parsed = JSON.parse(existingRow.displayName) as Partial<VapidKeyPair>;
      if (parsed.publicKey && parsed.privateKey) {
        cachedVapidKeys = {
          publicKey: parsed.publicKey,
          privateKey: parsed.privateKey,
        };
        webpush.setVapidDetails(subject, parsed.publicKey, parsed.privateKey);
        vapidConfigured = true;
        return cachedVapidKeys;
      }
    } catch {
      // Fall through to regenerate
    }
  }

  const generated = webpush.generateVAPIDKeys();
  const pair: VapidKeyPair = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
  };
  await prisma.rideOperationalConfig.upsert({
    where: { id: VAPID_KEYS_ROW_ID },
    update: {
      displayName: JSON.stringify(pair),
      operationalStatus: "VAPID",
      activeBatchCode: "PUSH",
    },
    create: {
      id: VAPID_KEYS_ROW_ID,
      displayName: JSON.stringify(pair),
      operationalStatus: "VAPID",
      activeBatchCode: "PUSH",
    },
  });

  cachedVapidKeys = pair;
  webpush.setVapidDetails(subject, pair.publicKey, pair.privateKey);
  vapidConfigured = true;
  return pair;
}

export async function getVapidPublicKey(): Promise<string> {
  const keys = await ensureVapidConfigured();
  return keys.publicKey;
}

function parseStoredSubscriptions(raw: string | undefined): StoredPushSubscription[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredPushSubscription =>
        Boolean(
          item &&
            typeof item.endpoint === "string" &&
            item.keys &&
            typeof item.keys.p256dh === "string" &&
            typeof item.keys.auth === "string"
        )
    );
  } catch {
    return [];
  }
}

export async function saveAccountPushSubscription(
  accountId: string,
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent?: string | undefined
): Promise<number> {
  const rowId = `${PUSH_SUB_PREFIX}${accountId}`;
  const existingRow = await prisma.rideOperationalConfig.findUnique({
    where: { id: rowId },
  });
  const current = parseStoredSubscriptions(existingRow?.displayName);
  const filtered = current.filter((item) => item.endpoint !== sub.endpoint);
  const next: StoredPushSubscription[] = [
    {
      endpoint: sub.endpoint,
      keys: {
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
      },
      ...(userAgent ? { userAgent: userAgent.slice(0, 180) } : {}),
      createdAt: new Date().toISOString(),
    },
    ...filtered,
  ].slice(0, 5);

  await prisma.rideOperationalConfig.upsert({
    where: { id: rowId },
    update: {
      displayName: JSON.stringify(next),
      operationalStatus: "PUSH_SUB",
      activeBatchCode: "SUB",
    },
    create: {
      id: rowId,
      displayName: JSON.stringify(next),
      operationalStatus: "PUSH_SUB",
      activeBatchCode: "SUB",
    },
  });

  return next.length;
}

export async function removeAccountPushSubscription(
  accountId: string,
  endpoint?: string | undefined
): Promise<void> {
  const rowId = `${PUSH_SUB_PREFIX}${accountId}`;
  if (!endpoint) {
    await prisma.rideOperationalConfig
      .deleteMany({ where: { id: rowId } })
      .catch(() => undefined);
    return;
  }

  const existingRow = await prisma.rideOperationalConfig.findUnique({
    where: { id: rowId },
  });
  if (!existingRow) return;
  const remaining = parseStoredSubscriptions(existingRow.displayName).filter(
    (item) => item.endpoint !== endpoint
  );
  if (remaining.length === 0) {
    await prisma.rideOperationalConfig
      .deleteMany({ where: { id: rowId } })
      .catch(() => undefined);
  } else {
    await prisma.rideOperationalConfig.update({
      where: { id: rowId },
      data: { displayName: JSON.stringify(remaining) },
    });
  }
}

export async function sendTurnCalledWebPushToAccounts(
  notifications: Array<{
    accountId: string;
    title: string;
    body: string;
    tag: string;
    url: string;
  }>
): Promise<void> {
  if (notifications.length === 0) return;
  try {
    await ensureVapidConfigured();
  } catch (err) {
    console.warn("Web push VAPID setup skipped:", err);
    return;
  }

  for (const notif of notifications) {
    try {
      const rowId = `${PUSH_SUB_PREFIX}${notif.accountId}`;
      const row = await prisma.rideOperationalConfig.findUnique({
        where: { id: rowId },
      });
      const subs = parseStoredSubscriptions(row?.displayName);
      if (subs.length === 0) continue;

      const payload = JSON.stringify({
        title: notif.title,
        body: notif.body,
        tag: notif.tag,
        url: notif.url,
      });

      const expiredEndpoints = new Set<string>();
      await Promise.all(
        subs.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: {
                  p256dh: sub.keys.p256dh,
                  auth: sub.keys.auth,
                },
              },
              payload,
              { TTL: 300, urgency: "high" }
            );
          } catch (err: unknown) {
            const statusCode =
              typeof err === "object" &&
              err !== null &&
              "statusCode" in err &&
              typeof (err as { statusCode?: unknown }).statusCode === "number"
                ? (err as { statusCode: number }).statusCode
                : 0;
            if (statusCode === 404 || statusCode === 410) {
              expiredEndpoints.add(sub.endpoint);
            }
          }
        })
      );

      if (expiredEndpoints.size > 0) {
        const remaining = subs.filter(
          (s) => !expiredEndpoints.has(s.endpoint)
        );
        if (remaining.length === 0) {
          await prisma.rideOperationalConfig.deleteMany({ where: { id: rowId } });
        } else {
          await prisma.rideOperationalConfig.update({
            where: { id: rowId },
            data: { displayName: JSON.stringify(remaining) },
          });
        }
      }
    } catch {
      // Never break queue calls because of push delivery issues
    }
  }
}
