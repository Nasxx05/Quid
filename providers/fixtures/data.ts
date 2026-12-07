import { SOL_MINT, USDC_MINT } from '../../core/address';
import { formatCoverageNote, formatUtcTimestamp } from '../../core/format';
import {
  SELL_SIZES,
  type DatasetPresetId,
  type OutOfScopeSummary,
  type SellSize,
  type SizeQuote,
  type TokenHolding,
  type WalletAnalysis,
} from '../../core/types';
import { scaleRawAmountBySellSize } from '../../core/units';
import { buildUsdcHolding, computeTotals } from '../../core/valuation';

export const SAMPLE_WALLET_ADDRESS = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

export const PRESET_ADDRESSES: Record<DatasetPresetId, string> = {
  illustrative: SAMPLE_WALLET_ADDRESS,
  'partial-failure': '9mNv4RkQ8pLx2WzT5bJ7cYdH3fK1sG6aQeU4rNo8Vx3P',
  'unpriced-token': '4zqE4gwUVrUnFYMePx1hq668JaqgPwGZpMh9Yyj6upJx',
  'stale-data': SAMPLE_WALLET_ADDRESS,
  'empty-wallet': '64pLJ8Lb8aN8KuDxxcGow6k4bPRCrZ8j38ocmqhtpeJy',
  'whole-failed': '4t6DJHmBEdPZ2aJHvJd3NvxMV3wkhhB5qeUJ7ZowPE2q',
};

export const FIXTURE_MINTS = {
  SOL: SOL_MINT,
  USDC: USDC_MINT,
  JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  MOSS: '3Q6hxwqYwup6APJCaAuBpdPd1RWn1AQrcMnQfMPBqY4s',
  PEBL: '5LUinHSKJM8V8NH8DjMFzxUud8bvNuXAfhdbzU5Q4FjY',
  NOVA: '5V7fc2dcVUsrjX1PByfQLBhEfS88FBBqGeSKGBQKkdp1',
  AIRX: '4E1QKLhKYfboyc3u62nEYu7qDKSb9CU6UNVWqx7pxG3Y',
  BONK_DUST: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
} as const;

const BASE_TS = '2026-12-03T09:54:12.000Z';
const STALE_TS = '2026-12-03T09:52:30.000Z'; // 102s before BASE_TS (> 60s stale threshold)

function makeSizeQuotes(
  rawAmount: string,
  fetchedAt: string,
  entries: Record<
    SellSize,
    {
      referenceUsd: number;
      proceedsUsd: number;
      gapUsd: number;
      gapPct: number;
      routeSummary: string;
      poolCount: number;
      priceImpactPct: number;
    }
  >
): Record<SellSize, SizeQuote> {
  const out = {} as Record<SellSize, SizeQuote>;
  for (const sz of SELL_SIZES) {
    out[sz] = {
      sellSize: sz,
      inputRawAmount: scaleRawAmountBySellSize(rawAmount, sz).toString(),
      fetchedAt,
      ...entries[sz],
    };
  }
  return out;
}

export const BASE_HOLDINGS: TokenHolding[] = [
  {
    id: 'sol',
    symbol: 'SOL',
    name: 'Solana',
    mintAddress: FIXTURE_MINTS.SOL,
    tokenProgram: 'native',
    rawAmount: '15000000000',
    balance: 15.0,
    decimals: 9,
    mergedWrappedSol: true,
    unitPriceUsd: 174.0,
    referenceUsd: 2610.0,
    liquidity: 'Deep',
    fragmented: false,
    quoteStatus: 'Quoted',
    statusNote: 'Merged 12.0 native SOL + 3.0 wrapped wSOL',
    priceSource: 'CoinGecko Pro spot',
    quoteSource: 'Jupiter Swap v2',
    quoteTimestamp: BASE_TS,
    poolDepthUsd: 48_200_000,
    quotesBySize: makeSizeQuotes('15000000000', BASE_TS, {
      25: {
        referenceUsd: 652.5,
        proceedsUsd: 651.85,
        gapUsd: 0.65,
        gapPct: 0.1,
        routeSummary: 'SOL → USDC via Phoenix CLOB + Orca Whirlpool (68/32 split)',
        poolCount: 2,
        priceImpactPct: 0.1,
      },
      50: {
        referenceUsd: 1305.0,
        proceedsUsd: 1302.91,
        gapUsd: 2.09,
        gapPct: 0.16,
        routeSummary: 'SOL → USDC via Phoenix CLOB + Orca Whirlpool (60/40 split)',
        poolCount: 2,
        priceImpactPct: 0.16,
      },
      75: {
        referenceUsd: 1957.5,
        proceedsUsd: 1953.0,
        gapUsd: 4.5,
        gapPct: 0.23,
        routeSummary: 'SOL → USDC via Orca Whirlpool + Raydium CLMM',
        poolCount: 2,
        priceImpactPct: 0.23,
      },
      100: {
        referenceUsd: 2610.0,
        proceedsUsd: 2602.17,
        gapUsd: 7.83,
        gapPct: 0.3,
        routeSummary: 'SOL → USDC via Orca Whirlpool + Raydium CLMM + Phoenix',
        poolCount: 3,
        priceImpactPct: 0.3,
      },
    }),
  },
  buildUsdcHolding({
    rawAmount: '1200000000',
    decimals: 6,
    timestampIso: BASE_TS,
  }),
  {
    id: 'jup',
    symbol: 'JUP',
    name: 'Jupiter',
    mintAddress: FIXTURE_MINTS.JUP,
    tokenProgram: 'spl',
    rawAmount: '615673100',
    balance: 615.6731,
    decimals: 6,
    unitPriceUsd: 1.04,
    referenceUsd: 640.3,
    liquidity: 'Moderate',
    fragmented: false,
    quoteStatus: 'Quoted',
    priceSource: 'CoinGecko Pro spot',
    quoteSource: 'Jupiter Swap v2',
    quoteTimestamp: BASE_TS,
    poolDepthUsd: 1_450_000,
    quotesBySize: makeSizeQuotes('615673100', BASE_TS, {
      25: {
        referenceUsd: 160.08,
        proceedsUsd: 159.31,
        gapUsd: 0.77,
        gapPct: 0.48,
        routeSummary: 'JUP → USDC via Meteora DLMM',
        poolCount: 1,
        priceImpactPct: 0.48,
      },
      50: {
        referenceUsd: 320.15,
        proceedsUsd: 317.2,
        gapUsd: 2.95,
        gapPct: 0.92,
        routeSummary: 'JUP → USDC via Meteora DLMM + Orca Whirlpool',
        poolCount: 2,
        priceImpactPct: 0.92,
      },
      75: {
        referenceUsd: 480.23,
        proceedsUsd: 473.51,
        gapUsd: 6.72,
        gapPct: 1.4,
        routeSummary: 'JUP → SOL → USDC via Meteora DLMM + Phoenix',
        poolCount: 2,
        priceImpactPct: 1.4,
      },
      100: {
        referenceUsd: 640.3,
        proceedsUsd: 628.14,
        gapUsd: 12.16,
        gapPct: 1.9,
        routeSummary: 'JUP → USDC via Meteora DLMM + Raydium CLMM',
        poolCount: 2,
        priceImpactPct: 1.9,
      },
    }),
  },
  {
    id: 'moss',
    symbol: 'MOSS',
    name: 'Moss Protocol',
    isFictional: true,
    mintAddress: FIXTURE_MINTS.MOSS,
    tokenProgram: 'token-2022',
    rawAmount: '10400000000',
    balance: 10400.0,
    decimals: 6,
    unitPriceUsd: 0.05,
    referenceUsd: 520.0,
    liquidity: 'Severe',
    fragmented: true,
    quoteStatus: 'Quoted',
    statusNote: 'Primary pool absorbs 40% depth at full exit (splits across 3 pools)',
    priceSource: 'CoinGecko Pro spot (thin 24h volume)',
    quoteSource: 'Jupiter Swap v2',
    quoteTimestamp: BASE_TS,
    poolDepthUsd: 840,
    quotesBySize: makeSizeQuotes('10400000000', BASE_TS, {
      25: {
        referenceUsd: 130.0,
        proceedsUsd: 105.6,
        gapUsd: 24.4,
        gapPct: 18.77,
        routeSummary: 'MOSS → SOL → USDC via Raydium AMM v4',
        poolCount: 2,
        priceImpactPct: 18.77,
      },
      50: {
        referenceUsd: 260.0,
        proceedsUsd: 171.26,
        gapUsd: 88.74,
        gapPct: 34.13,
        routeSummary: 'MOSS → SOL → USDC via Raydium AMM + Meteora (split)',
        poolCount: 3,
        priceImpactPct: 34.13,
      },
      75: {
        referenceUsd: 390.0,
        proceedsUsd: 204.22,
        gapUsd: 185.78,
        gapPct: 47.64,
        routeSummary: 'MOSS → SOL → USDC via 3 fragmented pools',
        poolCount: 3,
        priceImpactPct: 47.64,
      },
      100: {
        referenceUsd: 520.0,
        proceedsUsd: 214.86,
        gapUsd: 305.14,
        gapPct: 58.68,
        routeSummary: 'MOSS → SOL → USDC via Raydium + Meteora + Orca (3 pools)',
        poolCount: 3,
        priceImpactPct: 58.68,
      },
    }),
  },
  {
    id: 'pebl',
    symbol: 'PEBL',
    name: 'Pebble Finance',
    isFictional: true,
    mintAddress: FIXTURE_MINTS.PEBL,
    tokenProgram: 'spl',
    rawAmount: '18000000000',
    balance: 18000.0,
    decimals: 6,
    unitPriceUsd: 0.015,
    referenceUsd: 270.0,
    liquidity: 'Severe',
    fragmented: true,
    quoteStatus: 'Quoted',
    statusNote: 'Marginal proceeds flatten above 75% size (3-pool split)',
    priceSource: 'CoinGecko Pro spot',
    quoteSource: 'Jupiter Swap v2',
    quoteTimestamp: BASE_TS,
    poolDepthUsd: 420,
    quotesBySize: makeSizeQuotes('18000000000', BASE_TS, {
      25: {
        referenceUsd: 67.5,
        proceedsUsd: 51.94,
        gapUsd: 15.56,
        gapPct: 23.05,
        routeSummary: 'PEBL → SOL → USDC via Orca Standard Pool',
        poolCount: 2,
        priceImpactPct: 23.05,
      },
      50: {
        referenceUsd: 135.0,
        proceedsUsd: 84.3,
        gapUsd: 50.7,
        gapPct: 37.56,
        routeSummary: 'PEBL → SOL → USDC via Orca + Raydium AMM',
        poolCount: 2,
        priceImpactPct: 37.56,
      },
      75: {
        referenceUsd: 202.5,
        proceedsUsd: 100.98,
        gapUsd: 101.52,
        gapPct: 50.13,
        routeSummary: 'PEBL → SOL → USDC via Orca + Raydium + Lifinity (3 pools)',
        poolCount: 3,
        priceImpactPct: 50.13,
      },
      100: {
        referenceUsd: 270.0,
        proceedsUsd: 97.01,
        gapUsd: 172.99,
        gapPct: 64.07,
        routeSummary: 'PEBL → SOL → USDC via Orca + Raydium + Lifinity (pool exhausted)',
        poolCount: 3,
        priceImpactPct: 64.07,
      },
    }),
  },
  {
    id: 'nova',
    symbol: 'NOVA',
    name: 'Nova Credits',
    isFictional: true,
    mintAddress: FIXTURE_MINTS.NOVA,
    tokenProgram: 'spl',
    rawAmount: '5620000000',
    balance: 5620.0,
    decimals: 6,
    unitPriceUsd: 0.02,
    referenceUsd: 112.4,
    liquidity: 'Severe',
    fragmented: false,
    quoteStatus: 'No route',
    statusNote: 'No DEX route found — may still be sellable elsewhere',
    priceSource: 'CoinGecko Pro last indexed trade',
    quoteSource: 'Jupiter Swap v2 (0 routes)',
    quoteTimestamp: BASE_TS,
    poolDepthUsd: 0,
  },
];

export const DUST_BONK_HOLDING: TokenHolding = {
  id: 'bonk-dust',
  symbol: 'BONK',
  name: 'Bonk',
  mintAddress: FIXTURE_MINTS.BONK_DUST,
  tokenProgram: 'spl',
  rawAmount: '1680000000',
  balance: 16800.0,
  decimals: 5,
  unitPriceUsd: 0.000025,
  referenceUsd: 0.42,
  isDust: true,
  liquidity: null,
  fragmented: false,
  quoteStatus: 'Unquoted',
  statusNote: 'Dust balance under $1 — grouped and not quoted',
  priceSource: 'CoinGecko Pro spot',
  quoteSource: 'Skipped (dust under $1)',
  quoteTimestamp: BASE_TS,
};

export const UNPRICED_AIRDROP_HOLDING: TokenHolding = {
  id: 'airx',
  symbol: 'AIRX',
  name: 'Solana Genesis Voucher',
  isFictional: true,
  mintAddress: FIXTURE_MINTS.AIRX,
  tokenProgram: 'spl',
  rawAmount: '14500',
  balance: 14500.0,
  decimals: 0,
  unitPriceUsd: null,
  referenceUsd: null,
  liquidity: null,
  fragmented: false,
  quoteStatus: 'Unquoted',
  statusNote: 'Unpriced token — no CoinGecko or on-chain reference price',
  priceSource: 'None (not indexed)',
  quoteSource: 'Skipped (missing reference price)',
  quoteTimestamp: BASE_TS,
};

const DEFAULT_OUT_OF_SCOPE: OutOfScopeSummary = {
  nftsExcluded: 2,
  lpExcluded: 1,
  stakedExcluded: 1,
  note: 'NFTs, LP positions, and staked SOL/tokens are out of scope and excluded from this valuation.',
};

function buildCoverageNote(holdings: TokenHolding[], dustCount: number, isStale = false): string {
  const totals = computeTotals(holdings, 100, {
    count: dustCount,
    totalReferenceUsd: dustCount > 0 ? 0.42 : 0,
    symbols: dustCount > 0 ? ['BONK'] : [],
    holdings: dustCount > 0 ? [DUST_BONK_HOLDING] : [],
  });
  return formatCoverageNote(totals, dustCount, { isStale, noRouteSuffix: '' });
}

export function buildPresetAnalysis(
  presetId: DatasetPresetId,
  customAddress?: string
): WalletAnalysis {
  const address = customAddress ?? PRESET_ADDRESSES[presetId];

  if (presetId === 'empty-wallet') {
    return {
      id: `fixture-${presetId}`,
      mode: 'fixture',
      presetId,
      label: 'Empty Wallet',
      address,
      timestampIso: BASE_TS,
      timestamp: formatUtcTimestamp(BASE_TS),
      isIllustrative: true,
      isStale: false,
      isEmpty: true,
      holdings: [],
      dust: { count: 0, totalReferenceUsd: 0, symbols: [], holdings: [] },
      outOfScope: {
        nftsExcluded: 0,
        lpExcluded: 0,
        stakedExcluded: 0,
        note: 'NFTs, LP positions, and staked positions are out of scope.',
      },
      coverageNote: '0 SPL, Token-2022, or native SOL balances found on-chain',
    };
  }

  if (presetId === 'whole-failed') {
    return {
      id: `fixture-${presetId}`,
      mode: 'fixture',
      presetId,
      label: 'Whole Analysis Failed',
      address,
      timestampIso: BASE_TS,
      timestamp: formatUtcTimestamp(BASE_TS),
      isIllustrative: true,
      isStale: false,
      wholeFailed: true,
      failureReason:
        'Helius RPC balance lookup and Jupiter quote aggregator did not respond within the 5,000 ms timeout window.',
      holdings: [],
      dust: { count: 0, totalReferenceUsd: 0, symbols: [], holdings: [] },
      outOfScope: DEFAULT_OUT_OF_SCOPE,
      coverageNote: 'No balance or quote data retrieved',
    };
  }

  if (presetId === 'partial-failure') {
    const holdings = BASE_HOLDINGS.map((h) =>
      h.id === 'jup'
        ? {
            ...h,
            quoteStatus: 'Failed' as const,
            statusNote: 'Jupiter quote request timed out after 5,000 ms',
            quotesBySize: undefined,
          }
        : { ...h }
    );
    return {
      id: `fixture-${presetId}`,
      mode: 'fixture',
      presetId,
      label: 'Partial Failure (1 Timeout)',
      address,
      timestampIso: BASE_TS,
      timestamp: formatUtcTimestamp(BASE_TS),
      isIllustrative: true,
      isStale: false,
      holdings,
      dust: {
        count: 1,
        totalReferenceUsd: 0.42,
        symbols: ['BONK'],
        holdings: [DUST_BONK_HOLDING],
      },
      outOfScope: DEFAULT_OUT_OF_SCOPE,
      coverageNote: buildCoverageNote(holdings, 1),
    };
  }

  if (presetId === 'unpriced-token') {
    const holdings = [...BASE_HOLDINGS.map((h) => ({ ...h })), { ...UNPRICED_AIRDROP_HOLDING }];
    return {
      id: `fixture-${presetId}`,
      mode: 'fixture',
      presetId,
      label: 'Unpriced Token Included',
      address,
      timestampIso: BASE_TS,
      timestamp: formatUtcTimestamp(BASE_TS),
      isIllustrative: true,
      isStale: false,
      holdings,
      dust: {
        count: 1,
        totalReferenceUsd: 0.42,
        symbols: ['BONK'],
        holdings: [DUST_BONK_HOLDING],
      },
      outOfScope: DEFAULT_OUT_OF_SCOPE,
      coverageNote: buildCoverageNote(holdings, 1),
    };
  }

  if (presetId === 'stale-data') {
    const holdings = BASE_HOLDINGS.map((h) =>
      h.quoteStatus === 'Quoted' && !h.noSwapNeeded
        ? {
            ...h,
            quoteStatus: 'Stale' as const,
            quoteTimestamp: STALE_TS,
            statusNote: 'Quote is 102s old (exceeds 60s freshness threshold)',
          }
        : { ...h }
    );
    return {
      id: `fixture-${presetId}`,
      mode: 'fixture',
      presetId,
      label: 'Stale Data (>60s old)',
      address,
      timestampIso: STALE_TS,
      timestamp: formatUtcTimestamp(STALE_TS),
      isIllustrative: true,
      isStale: true,
      holdings,
      dust: {
        count: 1,
        totalReferenceUsd: 0.42,
        symbols: ['BONK'],
        holdings: [DUST_BONK_HOLDING],
      },
      outOfScope: DEFAULT_OUT_OF_SCOPE,
      coverageNote: buildCoverageNote(holdings, 1, true),
    };
  }

  const holdings = BASE_HOLDINGS.map((h) => ({ ...h }));
  return {
    id: 'fixture-illustrative',
    mode: 'fixture',
    presetId: 'illustrative',
    label: 'Illustrative Sample',
    address,
    timestampIso: BASE_TS,
    timestamp: formatUtcTimestamp(BASE_TS),
    isIllustrative: true,
    isStale: false,
    holdings,
    dust: {
      count: 1,
      totalReferenceUsd: 0.42,
      symbols: ['BONK'],
      holdings: [DUST_BONK_HOLDING],
    },
    outOfScope: DEFAULT_OUT_OF_SCOPE,
    coverageNote: buildCoverageNote(holdings, 1),
  };
}

export const DATASET_PRESETS: Record<DatasetPresetId, WalletAnalysis> = {
  illustrative: buildPresetAnalysis('illustrative'),
  'partial-failure': buildPresetAnalysis('partial-failure'),
  'unpriced-token': buildPresetAnalysis('unpriced-token'),
  'stale-data': buildPresetAnalysis('stale-data'),
  'empty-wallet': buildPresetAnalysis('empty-wallet'),
  'whole-failed': buildPresetAnalysis('whole-failed'),
};
