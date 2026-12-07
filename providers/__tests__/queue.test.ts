import { describe, expect, it, vi } from 'vitest';
import { ProviderError } from '../interfaces';
import { SharedRateLimitedQueue } from '../queue';

describe('providers/queue', () => {
  it('retries once with backoff on retryable errors and succeeds', async () => {
    const queue = new SharedRateLimitedQueue({
      timeoutMs: 500,
      retries: 1,
      retryBackoffMs: 20,
      cacheTtlMs: 30_000,
    });

    let calls = 0;
    const result = await queue.enqueue(async () => {
      calls += 1;
      if (calls === 1) {
        throw new ProviderError('rate_limited', 'jupiter', '429 rate limited', true);
      }
      return 'ok';
    });

    expect(result).toBe('ok');
    expect(calls).toBe(2);
  });

  it('does not retry non-retryable no_route errors', async () => {
    const queue = new SharedRateLimitedQueue({
      timeoutMs: 500,
      retries: 1,
      retryBackoffMs: 10,
    });

    let calls = 0;
    await expect(
      queue.enqueue(async () => {
        calls += 1;
        throw new ProviderError('no_route', 'jupiter', 'No route', false);
      })
    ).rejects.toMatchObject({ code: 'no_route' });

    expect(calls).toBe(1);
  });

  it('enforces timeout and retries once before surfacing timeout error', async () => {
    const queue = new SharedRateLimitedQueue({
      timeoutMs: 40,
      retries: 1,
      retryBackoffMs: 10,
    });

    let calls = 0;
    await expect(
      queue.enqueue(async (signal) => {
        calls += 1;
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        });
      })
    ).rejects.toMatchObject({ code: 'timeout' });

    expect(calls).toBe(2);
  });

  it('caches successful results for cacheTtlMs and deduplicates concurrent requests', async () => {
    let nowMs = 1_000_000;
    const queue = new SharedRateLimitedQueue({
      cacheTtlMs: 30_000,
      now: () => nowMs,
    });

    const work = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 15));
      return { value: 42 };
    });

    const [a, b] = await Promise.all([
      queue.enqueue(work, { cacheKey: 'k1' }),
      queue.enqueue(work, { cacheKey: 'k1' }),
    ]);
    expect(a).toEqual({ value: 42 });
    expect(b).toEqual({ value: 42 });
    expect(work).toHaveBeenCalledTimes(1);

    // Within 30s -> cached
    nowMs += 20_000;
    await queue.enqueue(work, { cacheKey: 'k1' });
    expect(work).toHaveBeenCalledTimes(1);

    // Past 30s -> expired, re-fetched
    nowMs += 15_000;
    await queue.enqueue(work, { cacheKey: 'k1' });
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('respects per-bucket rate limits and retryAfterMs backoff on 429', async () => {
    const queue = new SharedRateLimitedQueue({
      timeoutMs: 1000,
      retries: 1,
      retryBackoffMs: 10,
      bucketLimits: {
        quotes: { maxRequestsPerWindow: 2, windowMs: 200 },
      },
    });

    let calls = 0;
    const t0 = Date.now();
    const res = await queue.enqueue(
      async () => {
        calls += 1;
        if (calls === 1) {
          throw new ProviderError('rate_limited', 'jupiter', '429', true, 60);
        }
        return 'recovered';
      },
      { bucket: 'quotes' }
    );
    expect(res).toBe('recovered');
    expect(calls).toBe(2);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(50);
  });
});
