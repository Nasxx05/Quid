import { readNumberEnv } from './runtime';

const BUCKET_CLEANUP_THRESHOLD = 1000;
const MIN_RETRY_AFTER_MS = 1000;

interface Bucket {
  timestamps: number[];
}

/**
 * In-memory per-client sliding-window rate limiter for API routes.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests = 20, windowMs = 60_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(key: string, nowMs: number = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSec: number;
  } {
    const cutoff = nowMs - this.windowMs;
    const bucket = this.buckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= this.maxRequests) {
      const oldest = bucket.timestamps[0] ?? nowMs;
      const retryAfterMs = Math.max(MIN_RETRY_AFTER_MS, oldest + this.windowMs - nowMs);
      this.buckets.set(key, bucket);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
      };
    }

    bucket.timestamps.push(nowMs);
    this.buckets.set(key, bucket);

    // Occasional cleanup to prevent unbounded memory growth
    if (this.buckets.size > BUCKET_CLEANUP_THRESHOLD) {
      for (const [k, b] of this.buckets.entries()) {
        if (b.timestamps.every((ts) => ts <= cutoff)) {
          this.buckets.delete(k);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - bucket.timestamps.length),
      retryAfterSec: 0,
    };
  }
}

export const analyzeRateLimiter = new SlidingWindowRateLimiter(
  readNumberEnv(process.env.QUID_ANALYZE_RATE_LIMIT_MAX, 20),
  readNumberEnv(process.env.QUID_ANALYZE_RATE_LIMIT_WINDOW_MS, 60_000)
);

/**
 * Resolve a client identifier from proxy headers (assumes a trusted reverse proxy in production).
 */
export function getClientIdentifier(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'local-client';
}
