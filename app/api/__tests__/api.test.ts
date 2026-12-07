import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { FIXTURE_MINTS, PRESET_ADDRESSES, SAMPLE_WALLET_ADDRESS } from '@/providers/fixtures/data';
import { SlidingWindowRateLimiter } from '../_lib/rateLimit';
import { POST as analyzePost } from '../analyze/route';
import { POST as retryPost } from '../analyze/retry/route';
import { GET as healthGet } from '../health/route';

function makeJsonRequest(url: string, body: unknown, ip = '10.0.0.1'): NextRequest {
  return new NextRequest(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': ip,
    },
    body: JSON.stringify(body),
  });
}

describe('app/api server pipeline', () => {
  it('enforces sliding-window rate limits per client', () => {
    const limiter = new SlidingWindowRateLimiter(2, 10_000);
    expect(limiter.check('1.2.3.4', 1000).allowed).toBe(true);
    expect(limiter.check('1.2.3.4', 2000).allowed).toBe(true);
    const blocked = limiter.check('1.2.3.4', 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(8);
    expect(limiter.check('1.2.3.4', 12000).allowed).toBe(true);
  });

  it('rejects invalid Solana addresses with 400 and refuses to fall back from live to fixture', async () => {
    const badRes = await analyzePost(
      makeJsonRequest('http://localhost/api/analyze', {
        address: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e',
        mode: 'fixture',
      }, '10.0.0.2')
    );
    expect(badRes.status).toBe(400);

    const liveRes = await analyzePost(
      makeJsonRequest('http://localhost/api/analyze', {
        address: SAMPLE_WALLET_ADDRESS,
        mode: 'live',
      }, '10.0.0.3')
    );
    expect(liveRes.status).toBe(503);
    const livePayload = (await liveRes.json()) as { error: string };
    expect(livePayload.error).toMatch(/never falls back/i);
  });

  it('streams fixture analysis SSE events and supports single-token retry', async () => {
    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { defaultMode: string };
    expect(health.defaultMode).toBe('fixture');

    const res = await analyzePost(
      makeJsonRequest('http://localhost/api/analyze', {
        address: SAMPLE_WALLET_ADDRESS,
        mode: 'fixture',
        presetId: 'illustrative',
      }, '10.0.0.4')
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    const text = await res.text();
    const events = text
      .split('\n\n')
      .map((chunk) => chunk.trim())
      .filter((chunk) => chunk.startsWith('data:'))
      .map((chunk) => JSON.parse(chunk.slice(5).trim()) as { type: string });

    expect(events.some((e) => e.type === 'stage')).toBe(true);
    expect(events.some((e) => e.type === 'holding_updated')).toBe(true);
    expect(events.at(-1)?.type).toBe('complete');

    const retryRes = await retryPost(
      makeJsonRequest('http://localhost/api/analyze/retry', {
        address: PRESET_ADDRESSES['partial-failure'],
        mintAddress: FIXTURE_MINTS.JUP,
        rawAmount: '615673100',
        decimals: 6,
        symbol: 'JUP',
        name: 'Jupiter',
        unitPriceUsd: 1.04,
        mode: 'fixture',
        presetId: 'partial-failure',
      }, '10.0.0.5')
    );
    expect(retryRes.status).toBe(200);
    const retryPayload = (await retryRes.json()) as { holding: { quoteStatus: string } };
    expect(retryPayload.holding.quoteStatus).toBe('Quoted');
  }, 15_000);
});
