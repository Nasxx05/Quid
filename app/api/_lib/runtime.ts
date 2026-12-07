import {
  DEFAULT_VALUATION_CONFIG,
  type DataMode,
  type DatasetPresetId,
  type ValuationConfig,
} from '@/core/types';
import {
  CoinGeckoPriceSource,
  CompositePriceSource,
  FixtureBalanceSource,
  FixturePriceSource,
  FixtureQuoteSource,
  HeliusBalanceSource,
  JupiterPriceSource,
  JupiterQuoteSource,
  SharedRateLimitedQueue,
  type BalanceSource,
  type PriceSource,
  type QuoteSource,
} from '@/providers';

/**
 * Read a numeric environment variable with a safe fallback when unset, non-finite, or out of bounds.
 */
export function readNumberEnv(
  val: string | undefined,
  fallback: number,
  allowZero = false
): number {
  const parsed = Number(val);
  if (!Number.isFinite(parsed)) return fallback;
  return allowZero ? (parsed >= 0 ? parsed : fallback) : parsed > 0 ? parsed : fallback;
}

export function readValuationConfigFromEnv(): ValuationConfig {
  const num = (val: string | undefined, fallback: number): number => readNumberEnv(val, fallback);

  return {
    dustThresholdUsd: num(
      process.env.QUID_DUST_THRESHOLD_USD,
      DEFAULT_VALUATION_CONFIG.dustThresholdUsd
    ),
    staleAfterMs: num(
      process.env.QUID_STALE_AFTER_MS,
      DEFAULT_VALUATION_CONFIG.staleAfterMs
    ),
    liquidity: {
      deepMaxExclusivePct: num(
        process.env.QUID_DEEP_MAX_GAP_PCT,
        DEFAULT_VALUATION_CONFIG.liquidity.deepMaxExclusivePct
      ),
      moderateMaxExclusivePct: num(
        process.env.QUID_MODERATE_MAX_GAP_PCT,
        DEFAULT_VALUATION_CONFIG.liquidity.moderateMaxExclusivePct
      ),
      thinMaxExclusivePct: num(
        process.env.QUID_THIN_MAX_GAP_PCT,
        DEFAULT_VALUATION_CONFIG.liquidity.thinMaxExclusivePct
      ),
      fragmentedMinPools: num(
        process.env.QUID_FRAGMENTED_MIN_POOLS,
        DEFAULT_VALUATION_CONFIG.liquidity.fragmentedMinPools
      ),
    },
  };
}

export function createSharedQueueFromEnv(): SharedRateLimitedQueue {
  const num = (val: string | undefined, fallback: number): number => readNumberEnv(val, fallback);

  const rpm = num(process.env.QUID_QUEUE_MAX_RPM, 480);
  const perSecond = Math.max(1, Math.floor(rpm / 60));
  // Jupiter Swap v2 free/basic tier allows 10 requests per 10 seconds; default to 9 per 10s
  // so 100% quotes burst immediately while 25/50/75% clips avoid 429 rate limits.
  const quoteRpm = num(process.env.QUID_JUPITER_MAX_RPM, 54);
  const quoteWindowMs = 10_000;
  const quoteMaxPerWindow = Math.max(1, Math.floor((quoteRpm * quoteWindowMs) / 60_000));

  return new SharedRateLimitedQueue({
    concurrency: num(process.env.QUID_QUEUE_CONCURRENCY, 4),
    maxRequestsPerWindow: perSecond,
    windowMs: 1000,
    bucketLimits: {
      quotes: {
        maxRequestsPerWindow: quoteMaxPerWindow,
        windowMs: quoteWindowMs,
      },
    },
    timeoutMs: num(process.env.QUID_UPSTREAM_TIMEOUT_MS, 15_000),
    retries: 1,
    retryBackoffMs: 250,
    cacheTtlMs: num(process.env.QUID_CACHE_TTL_MS, 30_000),
  });
}

// Singleton queue across server requests so 30s cache & rate limits are shared.
const globalForQueue = globalThis as unknown as { __quidSharedQueue?: SharedRateLimitedQueue };
export function getSharedQueue(): SharedRateLimitedQueue {
  if (!globalForQueue.__quidSharedQueue) {
    globalForQueue.__quidSharedQueue = createSharedQueueFromEnv();
  }
  return globalForQueue.__quidSharedQueue;
}

/**
 * Report whether all required live API keys are configured in server environment variables.
 */
export function getLiveProviderCapabilities(): {
  liveConfigured: boolean;
  liveProvidersImplemented: boolean;
  missingEnvVars: string[];
} {
  const missing: string[] = [];
  if (!process.env.HELIUS_API_KEY?.trim()) missing.push('HELIUS_API_KEY');
  if (!process.env.COINGECKO_PRO_API_KEY?.trim()) missing.push('COINGECKO_PRO_API_KEY');
  if (!process.env.JUPITER_API_KEY?.trim()) missing.push('JUPITER_API_KEY');

  return {
    liveConfigured: missing.length === 0,
    liveProvidersImplemented: true,
    missingEnvVars: missing,
  };
}

/**
 * Instantiate balance, price, and quote providers for live or fixture mode (never falls back from live to fixture).
 */
export function resolveProvidersForMode(
  mode: DataMode,
  presetId?: DatasetPresetId
): {
  balanceSource: BalanceSource;
  priceSource: PriceSource;
  quoteSource: QuoteSource;
} {
  if (mode === 'live') {
    const caps = getLiveProviderCapabilities();
    if (!caps.liveConfigured) {
      throw new Error(
        `Missing required server API keys (${caps.missingEnvVars.join(', ')}). Live mode never falls back to mock data.`
      );
    }

    return {
      balanceSource: new HeliusBalanceSource({
        apiKey: process.env.HELIUS_API_KEY!,
        rpcUrl: process.env.HELIUS_RPC_URL,
      }),
      priceSource: new CompositePriceSource(
        new CoinGeckoPriceSource({
          apiKey: process.env.COINGECKO_PRO_API_KEY!,
        }),
        [
          new JupiterPriceSource({
            apiKey: process.env.JUPITER_API_KEY!,
          }),
        ]
      ),
      quoteSource: new JupiterQuoteSource({
        apiKey: process.env.JUPITER_API_KEY!,
      }),
    };
  }

  return {
    balanceSource: new FixtureBalanceSource({ presetId }),
    priceSource: new FixturePriceSource({ presetId }),
    quoteSource: new FixtureQuoteSource({ presetId }),
  };
}
