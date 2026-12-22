"use client";

export type BrowserNotifPermissionState =
  | "default"
  | "granted"
  | "denied"
  | "unsupported";

export interface NotificationPlatformInfo {
  isIos: boolean;
  isStandalonePwa: boolean;
  needsIosHomeScreenInstall: boolean;
  supportsWebNotification: boolean;
  supportsServiceWorkerPush: boolean;
}

let sharedAudioCtx: AudioContext | null = null;
let activeWakeLock: WakeLockSentinel | null = null;
let wakeLockDesired = false;
let wakeLockListenerAttached = false;

export function detectNotificationPlatform(): NotificationPlatformInfo {
  if (typeof window === "undefined") {
    return {
      isIos: false,
      isStandalonePwa: false,
      needsIosHomeScreenInstall: false,
      supportsWebNotification: false,
      supportsServiceWorkerPush: false,
    };
  }
  const ua = navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standaloneMq = window.matchMedia?.("(display-mode: standalone)").matches;
  const navStandalone = (navigator as Navigator & { standalone?: boolean })
    .standalone;
  const isStandalonePwa = Boolean(standaloneMq || navStandalone);
  const supportsWebNotification = "Notification" in window;
  const supportsServiceWorkerPush =
    "serviceWorker" in navigator && "PushManager" in window;

  return {
    isIos,
    isStandalonePwa,
    needsIosHomeScreenInstall: isIos && !isStandalonePwa,
    supportsWebNotification,
    supportsServiceWorkerPush,
  };
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Unlocks Web Audio on a user gesture (required by iOS Safari before playing chimes later).
 */
export function unlockCallChimeAudio(): void {
  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctor();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }
  } catch {
    // Ignore audio initialization restrictions
  }
}

/**
 * Plays a gentle 3-note chime (C5 -> E5 -> G5) when a visitor's turn is called.
 */
export function playCallChime(): void {
  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctor();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }

    const ctx = sharedAudioCtx;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startAt = now + idx * 0.14;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, startAt);
      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.18, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.36);
    });
  } catch {
    // Ignore audio playback errors when blocked by autoplay policy
  }
}

export function triggerCallVibration(): void {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([220, 100, 220, 100, 320]);
    }
  } catch {
    // Ignore vibration errors (unsupported on iOS Safari)
  }
}

export function getBrowserNotificationPermission(): BrowserNotifPermissionState {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerServiceWorkerAndSubscribePush(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!("serviceWorker" in navigator)) return false;

  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;

    if (!("PushManager" in window) || !("Notification" in window)) {
      return false;
    }
    if (Notification.permission !== "granted") {
      return false;
    }

    const keyRes = await fetch("/api/db/visitor-session/push-key", {
      credentials: "include",
      cache: "no-store",
    });
    if (!keyRes.ok) return false;
    const keyData = (await keyRes.json()) as { publicKey?: string };
    if (!keyData.publicKey) return false;

    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
    }

    const subJson = subscription.toJSON();
    if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
      return false;
    }

    const saveRes = await fetch("/api/db/visitor-session/push-subscribe", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: subJson }),
    });
    return saveRes.ok;
  } catch {
    return false;
  }
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotifPermissionState> {
  unlockCallChimeAudio();
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  try {
    const result = await Notification.requestPermission();
    if (result === "granted") {
      void registerServiceWorkerAndSubscribePush();
    }
    return result;
  } catch {
    return Notification.permission;
  }
}

export function sendBrowserCallNotification(
  title: string,
  body: string,
  tag: string,
  url?: string
): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  const targetUrl = url || "/";
  if ("serviceWorker" in navigator) {
    void navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (reg && typeof reg.showNotification === "function") {
          return reg.showNotification(title, {
            body,
            tag,
            icon: "/assets/visitor/sqp-park-logo.png",
            badge: "/assets/visitor/sqp-park-logo.png",
            requireInteraction: true,
            data: { url: targetUrl },
          });
        }
        try {
          const notif = new Notification(title, {
            body,
            tag,
            icon: "/assets/visitor/sqp-park-logo.png",
          });
          notif.onclick = () => {
            window.focus();
            notif.close();
          };
        } catch {
          // Ignore Notification API errors on mobile tabs requiring SW
        }
        return undefined;
      })
      .catch(() => undefined);
    return;
  }

  try {
    const notif = new Notification(title, {
      body,
      tag,
      icon: "/assets/visitor/sqp-park-logo.png",
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors
      }
      notif.close();
    };
  } catch {
    // Ignore Notification API errors
  }
}

async function requestWakeLockInternal(): Promise<void> {
  if (!wakeLockDesired || typeof document === "undefined") return;
  if (document.visibilityState !== "visible") return;
  if (activeWakeLock && !activeWakeLock.released) return;
  if (!("wakeLock" in navigator) || !navigator.wakeLock?.request) return;
  try {
    activeWakeLock = await navigator.wakeLock.request("screen");
    activeWakeLock.addEventListener("release", () => {
      activeWakeLock = null;
    });
  } catch {
    // Ignore battery-saver or unsupported Wake Lock rejections
  }
}

export async function acquireQueueWakeLock(): Promise<void> {
  wakeLockDesired = true;
  if (!wakeLockListenerAttached && typeof document !== "undefined") {
    wakeLockListenerAttached = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && wakeLockDesired) {
        void requestWakeLockInternal();
      }
    });
  }
  await requestWakeLockInternal();
}

export async function releaseQueueWakeLock(): Promise<void> {
  wakeLockDesired = false;
  if (activeWakeLock) {
    try {
      await activeWakeLock.release();
    } catch {
      // Ignore release errors
    }
    activeWakeLock = null;
  }
}
