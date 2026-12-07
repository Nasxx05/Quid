import { afterEach, describe, expect, it } from 'vitest';
import {
  createSharedQueueFromEnv,
  getLiveProviderCapabilities,
  readValuationConfigFromEnv,
  resolveProvidersForMode,
} from '../_lib/runtime';

const ENV_KEYS = [
  'HELIUS_API_KEY',
  'COINGECKO_PRO_API_KEY',
  'JUPITER_API_KEY',
  'QUID_DUST_THRESHOLD_USD',
  'QUID_STALE_AFTER_MS',
  'QUID_DEEP_MAX_GAP_PCT',
  'QUID_MODERATE_MAX_GAP_PCT',
  'QUID_THIN_MAX_GAP_PCT',
  'QUID_FRAGMENTED_MIN_POOLS',
  'QUID_QUEUE_CONCURRENCY',
  'QUID_QUEUE_MAX_RPM',
  'QUID_JUPITER_MAX_RPM',
  'QUID_UPSTREAM_TIMEOUT_MS',
  'QUID_CACHE_TTL_MS',
] as const;

describe('app/api/_lib/runtime', () => {
  const originalEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};
  for (const k of ENV_KEYS) {
    originalEnv[k] = process.env[k];
  }

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (originalEnv[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = originalEnv[k];
      }
    }
  });

  it('reads valuation config from env with safe fallbacks for invalid values', () => {
    process.env.QUID_DUST_THRESHOLD_USD = '2.5';
    process.env.QUID_STALE_AFTER_MS = 'invalid';
    process.env.QUID_DEEP_MAX_GAP_PCT = '-1';
    process.env.QUID_FRAGMENTED_MIN_POOLS = '4';

    const cfg = readValuationConfigFromEnv();
    expect(cfg.dustThresholdUsd).toBe(2.5);
    expect(cfg.staleAfterMs).toBe(60_000);
    expect(cfg.liquidity.deepMaxExclusivePct).toBe(1);
    expect(cfg.liquidity.fragmentedMinPools).toBe(4);
  });

  it('reports live provider capabilities and refuses live mode without keys', () => {
    delete process.env.HELIUS_API_KEY;
    delete process.env.COINGECKO_PRO_API_KEY;
    delete process.env.JUPITER_API_KEY;

    const caps = getLiveProviderCapabilities();
    expect(caps.liveConfigured).toBe(false);
    expect(caps.missingEnvVars).toEqual([
      'HELIUS_API_KEY',
      'COINGECKO_PRO_API_KEY',
      'JUPITER_API_KEY',
    ]);
    expect(() => resolveProvidersForMode('live')).toThrow(/Missing required server API keys/);

    const fixtureSources = resolveProvidersForMode('fixture', 'illustrative');
    expect(fixtureSources.balanceSource.name).toContain('Fixture');
  });

  it('constructs a shared queue from env defaults and overrides', () => {
    process.env.QUID_QUEUE_CONCURRENCY = '2';
    process.env.QUID_QUEUE_MAX_RPM = '120';
    process.env.QUID_JUPITER_MAX_RPM = '60';
    const queue = createSharedQueueFromEnv();
    expect(queue).toBeDefined();
  });
});
