import { ProviderError } from './interfaces';

export interface RateLimitWindow {
  maxRequestsPerWindow: number;
  windowMs: number;
}

export interface QueueConfig {
  /** Max concurrent in-flight upstream requests. Default: 4. */
  concurrency: number;
  /** Default max requests allowed per rate-limit window. Default: 8. */
  maxRequestsPerWindow: number;
  /** Default sliding rate-limit window in milliseconds. Default: 1000. */
  windowMs: number;
  /** Optional per-bucket rate limits (e.g. separate quota for quote provider vs price provider). */
  bucketLimits?: Record<string, RateLimitWindow>;
  /** Per-attempt timeout in milliseconds. Default: 15000 (15s). */
  timeoutMs: number;
  /** Number of retries after initial failure on retryable errors. Default: 1. */
  retries: number;
  /** Base backoff delay before retrying, in milliseconds. Default: 250. */
  retryBackoffMs: number;
  /** Cache TTL in milliseconds. Default: 30000 (30s). */
  cacheTtlMs: number;
  /** Clock provider for deterministic testing. */
  now?: () => number;
}

export const DEFAULT_QUEUE_CONFIG: QueueConfig = {
  concurrency: 4,
  maxRequestsPerWindow: 8,
  windowMs: 1000,
  timeoutMs: 15_000,
  retries: 1,
  retryBackoffMs: 250,
  cacheTtlMs: 30_000,
};

const MAX_CACHE_ENTRIES = 500;
const MAX_RETRY_DELAY_MS = 11_000;
const MIN_RATE_WAIT_MS = 10;
const MIN_TIMEOUT_MS = 100;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface PendingTask<T> {
  key?: string;
  bucket: string;
  timeoutMs?: number;
  fn: (signal: AbortSignal) => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class SharedRateLimitedQueue {
  private readonly config: QueueConfig;
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly inflightByKey = new Map<string, Promise<unknown>>();
  private readonly queue: Array<PendingTask<unknown>> = [];
  private readonly timestampsByBucket = new Map<string, number[]>();
  private activeCount = 0;
  private drainScheduled = false;

  constructor(config: Partial<QueueConfig> = {}) {
    this.config = { ...DEFAULT_QUEUE_CONFIG, ...config };
  }

  private now(): number {
    return this.config.now ? this.config.now() : Date.now();
  }

  clearCache(): void {
    this.cache.clear();
  }

  enqueue<T>(
    fn: (signal: AbortSignal) => Promise<T>,
    options: { cacheKey?: string; skipCache?: boolean; bucket?: string; timeoutMs?: number } = {}
  ): Promise<T> {
    const { cacheKey, skipCache = false, bucket = 'default', timeoutMs } = options;

    if (cacheKey && !skipCache) {
      const cached = this.cache.get(cacheKey);
      if (cached && cached.expiresAt > this.now()) {
        return Promise.resolve(cached.value as T);
      }
      if (cached && cached.expiresAt <= this.now()) {
        this.cache.delete(cacheKey);
      }

      const inflight = this.inflightByKey.get(cacheKey);
      if (inflight) {
        return inflight as Promise<T>;
      }
    }

    const promise = new Promise<T>((resolve, reject) => {
      this.queue.push({
        key: cacheKey,
        bucket,
        timeoutMs,
        fn: fn as (signal: AbortSignal) => Promise<unknown>,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.pump();
    });

    if (cacheKey && !skipCache) {
      this.inflightByKey.set(cacheKey, promise);
      promise
        .finally(() => {
          this.inflightByKey.delete(cacheKey);
        })
        .catch(() => {});
    }

    return promise;
  }

  private getWindowForBucket(bucket: string): RateLimitWindow {
    return (
      this.config.bucketLimits?.[bucket] ?? {
        maxRequestsPerWindow: this.config.maxRequestsPerWindow,
        windowMs: this.config.windowMs,
      }
    );
  }

  private pruneWindow(bucket: string, nowMs: number): number[] {
    const win = this.getWindowForBucket(bucket);
    const list = this.timestampsByBucket.get(bucket) ?? [];
    const cutoff = nowMs - win.windowMs;
    while (list.length > 0 && list[0] <= cutoff) {
      list.shift();
    }
    this.timestampsByBucket.set(bucket, list);
    return list;
  }

  private pump(): void {
    while (this.activeCount < this.config.concurrency && this.queue.length > 0) {
      const nowMs = this.now();

      // Find the first queued task whose bucket currently has rate-limit headroom
      let readyIndex = -1;
      let shortestWaitMs = Infinity;

      for (let i = 0; i < this.queue.length; i += 1) {
        const candidate = this.queue[i];
        const win = this.getWindowForBucket(candidate.bucket);
        const list = this.pruneWindow(candidate.bucket, nowMs);
        if (list.length < win.maxRequestsPerWindow) {
          readyIndex = i;
          break;
        }
        const earliest = list[0];
        const waitMs = Math.max(MIN_RATE_WAIT_MS, earliest + win.windowMs - nowMs + MIN_RATE_WAIT_MS);
        if (waitMs < shortestWaitMs) shortestWaitMs = waitMs;
      }

      if (readyIndex === -1) {
        if (!this.drainScheduled && Number.isFinite(shortestWaitMs)) {
          this.drainScheduled = true;
          setTimeout(() => {
            this.drainScheduled = false;
            this.pump();
          }, shortestWaitMs);
        }
        return;
      }

      const [task] = this.queue.splice(readyIndex, 1);
      this.activeCount += 1;
      const list = this.pruneWindow(task.bucket, nowMs);
      list.push(nowMs);

      void this.executeWithRetry(task)
        .then((val) => {
          if (task.key) {
            const nowMs = this.now();
            this.cache.set(task.key, {
              value: val,
              expiresAt: nowMs + this.config.cacheTtlMs,
            });
            if (this.cache.size > MAX_CACHE_ENTRIES) {
              for (const [k, entry] of this.cache.entries()) {
                if (entry.expiresAt <= nowMs) {
                  this.cache.delete(k);
                }
              }
            }
          }
          task.resolve(val);
        })
        .catch((err) => {
          task.reject(err);
        })
        .finally(() => {
          this.activeCount -= 1;
          this.pump();
        });
    }
  }

  private async executeWithRetry<T>(task: PendingTask<T>): Promise<T> {
    let lastError: unknown;
    const maxAttempts = 1 + Math.max(0, this.config.retries);

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (attempt > 0) {
        const baseDelay = this.config.retryBackoffMs * Math.pow(2, attempt - 1);
        const retryAfter =
          lastError instanceof ProviderError && lastError.retryAfterMs
            ? lastError.retryAfterMs
            : 0;
        const delay = Math.min(MAX_RETRY_DELAY_MS, Math.max(baseDelay, retryAfter));
        await sleep(delay);

        const nowMs = this.now();
        const list = this.pruneWindow(task.bucket, nowMs);
        list.push(nowMs);
      }

      try {
        return await this.runWithTimeout(task.fn, task.timeoutMs);
      } catch (err) {
        lastError = err;
        const isRetryable = err instanceof ProviderError ? err.retryable : false;
        if (!isRetryable || attempt === maxAttempts - 1) {
          throw err;
        }
      }
    }

    throw lastError;
  }

  private async runWithTimeout<T>(
    fn: (signal: AbortSignal) => Promise<T>,
    customTimeoutMs?: number
  ): Promise<T> {
    const effectiveTimeoutMs = Math.max(MIN_TIMEOUT_MS, customTimeoutMs ?? this.config.timeoutMs);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(
          new ProviderError(
            'timeout',
            'queue',
            `Request timed out after ${effectiveTimeoutMs} ms`,
            true
          )
        );
      }, effectiveTimeoutMs);
    });

    try {
      return await Promise.race([fn(controller.signal), timeoutPromise]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
