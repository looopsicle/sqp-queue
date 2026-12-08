"use client";

import { useEffect, useRef } from "react";

/**
 * Polls an async loader on a fixed interval while the tab is visible,
 * skips overlapping requests, and refreshes immediately when the user
 * returns focus or visibility to the browser tab.
 */
export function useLivePolling(
  callback: () => Promise<void> | void,
  intervalMs = 2500,
  enabled = true,
  resetKey?: string
) {
  const callbackRef = useRef(callback);
  const inFlightRef = useRef(false);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const run = async () => {
      if (cancelled || inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        await callbackRef.current();
      } finally {
        inFlightRef.current = false;
      }
    };

    const initialTimer = window.setTimeout(() => {
      void run();
    }, 0);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void run();
      }
    }, intervalMs);

    const onActive = () => {
      if (document.visibilityState === "visible") {
        void run();
      }
    };

    document.addEventListener("visibilitychange", onActive);
    window.addEventListener("focus", onActive);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onActive);
      window.removeEventListener("focus", onActive);
    };
  }, [intervalMs, enabled, resetKey]);
}
