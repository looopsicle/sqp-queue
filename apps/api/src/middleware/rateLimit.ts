import type { NextFunction, Request, Response } from "express";

interface RateLimitOptions {
  windowMs: number;
  max: number;
  message: string;
}

interface BucketEntry {
  timestamps: number[];
}

/**
 * Lightweight in-memory sliding-window IP rate limiter.
 * Intended to sit behind `app.set("trust proxy", 1)` on Nginx/reverse-proxy deployments.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const { windowMs, max, message } = options;
  const buckets = new Map<string, BucketEntry>();
  let callsSinceSweep = 0;

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const rawIp = req.ip || req.socket.remoteAddress || "unknown";
    const key = rawIp.startsWith("::ffff:") ? rawIp.slice(7) : rawIp;

    let entry = buckets.get(key);
    if (!entry) {
      entry = { timestamps: [] };
      buckets.set(key, entry);
    }

    entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);

    if (entry.timestamps.length >= max) {
      const oldest = entry.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: message,
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    entry.timestamps.push(now);

    callsSinceSweep += 1;
    if (callsSinceSweep >= 500) {
      callsSinceSweep = 0;
      for (const [k, b] of buckets.entries()) {
        b.timestamps = b.timestamps.filter((ts) => ts > cutoff);
        if (b.timestamps.length === 0) {
          buckets.delete(k);
        }
      }
    }

    next();
  };
}
