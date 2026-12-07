import { z } from 'zod';

export const SELL_SIZES = [25, 50, 75, 100] as const;
export type SellSize = (typeof SELL_SIZES)[number];

export const SellSizeSchema = z.union([
  z.literal(25),
  z.literal(50),
  z.literal(75),
  z.literal(100),
]);

export type QuoteStatus = 'Quoted' | 'Unquoted' | 'No route' | 'Failed' | 'Stale';

export type LiquidityTier = 'Deep' | 'Moderate' | 'Thin' | 'Severe';

export type DataMode = 'live' | 'fixture';

export type DatasetPresetId =
  | 'illustrative'
  | 'partial-failure'
  | 'unpriced-token'
  | 'stale-data'
  | 'empty-wallet'
  | 'whole-failed';

export interface LiquidityThresholds {
  /** Upper exclusive bound (%) for Deep tier. Default: 1 (< 1%). */
  deepMaxExclusivePct: number;
  /** Upper exclusive bound (%) for Moderate tier. Default: 5 (1 to < 5%). */
  moderateMaxExclusivePct: number;
  /** Upper exclusive bound (%) for Thin tier. Default: 25 (5 to < 25%). >= 25% is Severe. */
  thinMaxExclusivePct: number;
  /** Minimum distinct pools in a route to tag as Fragmented. Default: 3. */
  fragmentedMinPools: number;
}

export interface ValuationConfig {
  /** Threshold in USD below which a holding is grouped as dust and not quoted. Default: 1. */
  dustThresholdUsd: number;
  /** Age in milliseconds after which a quote is considered Stale. Default: 60_000 (60s). */
  staleAfterMs: number;
  /** Liquidity classification thresholds. */
  liquidity: LiquidityThresholds;
}

export const DEFAULT_VALUATION_CONFIG: ValuationConfig = {
  dustThresholdUsd: 1,
  staleAfterMs: 60_000,
  liquidity: {
    deepMaxExclusivePct: 1,
    moderateMaxExclusivePct: 5,
    thinMaxExclusivePct: 25,
    fragmentedMinPools: 3,
  },
};

export interface SizeQuote {
  sellSize: SellSize;
  /** Raw integer base units quoted for this size (stringified bigint). */
  inputRawAmount: string;
  /** Reference value in USD for this sell size (decimal string for precision + number for UI). */
  referenceUsd: number;
  /** Estimated USDC proceeds in USD for this sell size. */
  proceedsUsd: number;
  /** Reference minus proceeds. Can be negative when quote exceeds spot reference. */
  gapUsd: number;
  /** (gapUsd / referenceUsd) * 100. Can be negative. */
  gapPct: number;
  /** Human-readable route summary (e.g., "SOL -> USDC via Orca + Phoenix"). */
  routeSummary: string;
  /** Distinct liquidity pool / venue count used across the route. */
  poolCount: number;
  /** Aggregator-reported price impact percentage, if available. */
  priceImpactPct: number;
  /** ISO-8601 timestamp when this quote was fetched. */
  fetchedAt: string;
}

export interface TokenHolding {
  id: string;
  symbol: string;
  name: string;
  isFictional?: boolean;
  mintAddress: string;
  /** Verified on-chain/CDN icon URL when available (HTTPS only). */
  logoUrl?: string;
  /** Token standard / asset class discovered on-chain. */
  tokenProgram?: 'native' | 'spl' | 'token-2022';
  /** Integer base units as a base-10 string (e.g. "15000000000" for 15 SOL). */
  rawAmount: string;
  /** Human-readable balance derived from rawAmount / 10^decimals. */
  balance: number;
  decimals: number;
  /** Whether native SOL + wrapped SOL were merged into this holding. */
  mergedWrappedSol?: boolean;
  /** Spot price in USD per whole token, or null if unpriced. */
  unitPriceUsd: number | null;
  /** Full 100% spot reference value in USD, or null if unpriced. */
  referenceUsd: number | null;
  /** Dust classification (< $1 reference value, grouped & not quoted). */
  isDust?: boolean;
  liquidity: LiquidityTier | null;
  fragmented?: boolean;
  noSwapNeeded?: boolean;
  quoteStatus: QuoteStatus;
  statusNote?: string;
  priceSource: string;
  quoteSource: string;
  /** ISO-8601 UTC timestamp of the quote (or price lookup if unquoted). */
  quoteTimestamp: string;
  poolDepthUsd?: number;
  /** Optional DEX 100% proceeds estimate for unpriced tokens that still have a route. */
  dexProceedsEstimateUsd?: number;
  quotesBySize?: Partial<Record<SellSize, SizeQuote>>;
}

export interface DustSummary {
  count: number;
  totalReferenceUsd: number;
  symbols: string[];
  holdings: TokenHolding[];
}

export interface OutOfScopeSummary {
  nftsExcluded: number;
  lpExcluded: number;
  stakedExcluded: number;
  note: string;
}

export interface WalletAnalysis {
  id: string;
  mode: DataMode;
  presetId?: DatasetPresetId;
  label: string;
  /** Full wallet address (never log or place in URLs; UI truncates on display). */
  address: string;
  /** ISO-8601 timestamp when analysis completed or snapshot was taken. */
  timestampIso: string;
  /** Formatted display timestamp (e.g. "Dec 3, 2026 · 09:54 UTC"). */
  timestamp: string;
  isIllustrative: boolean;
  isStale: boolean;
  isEmpty?: boolean;
  wholeFailed?: boolean;
  failureReason?: string;
  holdings: TokenHolding[];
  dust: DustSummary;
  outOfScope: OutOfScopeSummary;
  coverageNote: string;
}

export interface GapSegment {
  holding: TokenHolding;
  gapUsd: number;
  gapPctOfQuoted: number;
  shareOfGapPct: number;
  proceedsUsd: number;
  referenceUsd: number;
}

export interface ComputedTotals {
  sellSize: SellSize;
  /** Quoted reference value at the selected sell size (USD). */
  quotedReferenceUsd: number;
  /** Full (100%) reference value of quoted holdings (USD). */
  quotedFullReferenceUsd: number;
  /** Estimated USDC proceeds at the selected sell size (USD). */
  estimatedProceedsUsd: number;
  /** Quoted reference minus estimated proceeds (may be negative). */
  executionGapUsd: number;
  /** (executionGapUsd / quotedReferenceUsd) * 100 (may be negative). */
  executionGapPct: number;
  /** Full 100% wallet reference value including quoted, failed, no-route, and dust. */
  walletTotalUsd: number;
  /** Full 100% reference value of priced holdings excluded from quotes (no-route, failed, dust). */
  excludedTotalUsd: number;
  /** Full 100% reference value of dust (< $1) holdings grouped and not quoted. */
  dustTotalUsd: number;
  dustCount: number;
  quotedCount: number;
  totalCount: number;
  failedCount: number;
  noRouteCount: number;
  unquotedCount: number;
  staleCount: number;
  gapSegments: GapSegment[];
}

export const AnalyzeRequestSchema = z.object({
  address: z.string().trim().min(1, 'Wallet address is required'),
  mode: z.enum(['live', 'fixture']).optional(),
  presetId: z
    .enum([
      'illustrative',
      'partial-failure',
      'unpriced-token',
      'stale-data',
      'empty-wallet',
      'whole-failed',
    ])
    .optional(),
});

export const RetryTokenRequestSchema = z.object({
  address: z.string().trim().min(1, 'Wallet address is required'),
  mintAddress: z.string().trim().min(1, 'Mint address is required'),
  rawAmount: z
    .string()
    .regex(/^\d+$/, 'Raw amount must be a non-negative integer string')
    .max(78, 'Raw amount exceeds supported integer length'),
  decimals: z.number().int().min(0).max(18),
  symbol: z.string().trim().min(1).max(32),
  name: z.string().trim().max(128),
  unitPriceUsd: z.number().finite().nonnegative().nullable(),
  mode: z.enum(['live', 'fixture']).optional(),
  presetId: z
    .enum([
      'illustrative',
      'partial-failure',
      'unpriced-token',
      'stale-data',
      'empty-wallet',
      'whole-failed',
    ])
    .optional(),
});
