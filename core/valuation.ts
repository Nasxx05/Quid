import Decimal from 'decimal.js';
import { SOL_MINT, USDC_MINT } from './address';
import { classifyLiquidityTier, isFragmentedRoute } from './liquidity';
import {
  DEFAULT_VALUATION_CONFIG,
  SELL_SIZES,
  type ComputedTotals,
  type DustSummary,
  type GapSegment,
  type SellSize,
  type SizeQuote,
  type TokenHolding,
  type ValuationConfig,
} from './types';
import {
  baseUnitsToDecimal,
  baseUnitsToNumber,
  computeReferenceUsd,
  scaleRawAmountBySellSize,
  sumRawAmounts,
} from './units';

export interface RawBalanceInput {
  mintAddress: string;
  symbol: string;
  name: string;
  rawAmount: string;
  decimals: number;
  tokenProgram: 'native' | 'spl' | 'token-2022';
  logoUrl?: string;
}

const EMPTY_DUST: DustSummary = {
  count: 0,
  totalReferenceUsd: 0,
  symbols: [],
  holdings: [],
};

function roundUsd(value: Decimal): number {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

function roundPct(value: Decimal): number {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Merge native SOL and wrapped SOL (wSOL, mint So11111111111111111111111111111111111111112)
 * into a single SOL balance using exact integer base units.
 * Also merges duplicate SPL accounts sharing the same mint address.
 */
export function mergeSolAndDuplicateMints(balances: RawBalanceInput[]): Array<
  RawBalanceInput & { mergedWrappedSol?: boolean }
> {
  const byMint = new Map<string, RawBalanceInput & { mergedWrappedSol?: boolean; sawNative?: boolean; sawWrapped?: boolean }>();

  for (const item of balances) {
    const rawStr = item.rawAmount.trim();
    if (!/^\d+$/.test(rawStr)) {
      throw new RangeError(`Invalid integer base unit amount: ${item.rawAmount}`);
    }
    const raw = BigInt(rawStr);
    if (raw <= 0n) continue;

    const isSolMint = item.mintAddress === SOL_MINT;
    const key = isSolMint ? SOL_MINT : item.mintAddress;
    const existing = byMint.get(key);

    if (!existing) {
      byMint.set(key, {
        ...item,
        symbol: isSolMint ? 'SOL' : item.symbol,
        name: isSolMint ? 'Solana' : item.name,
        decimals: isSolMint ? 9 : item.decimals,
        sawNative: isSolMint && item.tokenProgram === 'native',
        sawWrapped: isSolMint && item.tokenProgram !== 'native',
        mergedWrappedSol: false,
      });
    } else {
      const nextRaw = sumRawAmounts(existing.rawAmount, item.rawAmount);
      const sawNative = existing.sawNative || (isSolMint && item.tokenProgram === 'native');
      const sawWrapped = existing.sawWrapped || (isSolMint && item.tokenProgram !== 'native');
      byMint.set(key, {
        ...existing,
        rawAmount: nextRaw,
        logoUrl: existing.logoUrl ?? item.logoUrl,
        tokenProgram: sawNative ? 'native' : existing.tokenProgram,
        sawNative,
        sawWrapped,
        mergedWrappedSol: Boolean(sawNative && sawWrapped),
      });
    }
  }

  return Array.from(byMint.values()).map(({ sawNative: _n, sawWrapped: _w, ...rest }) => rest);
}

/**
 * Build a SizeQuote from integer USDC output base units (6 decimals) and spot unit price.
 * Preserves negative gaps (when quoted proceeds exceed reference value).
 */
export function buildSizeQuoteFromRawUsdc(params: {
  rawAmount: string;
  decimals: number;
  unitPriceUsd: number | string;
  sellSize: SellSize;
  outUsdcRawAmount: string;
  routeSummary: string;
  poolCount: number;
  priceImpactPct: number;
  fetchedAt: string;
}): SizeQuote {
  const inputRaw = scaleRawAmountBySellSize(params.rawAmount, params.sellSize);
  const referenceDec = computeReferenceUsd(inputRaw, params.decimals, params.unitPriceUsd);
  const proceedsDec = baseUnitsToDecimal(params.outUsdcRawAmount, 6);
  const gapDec = referenceDec.minus(proceedsDec);
  const gapPctDec = referenceDec.gt(0) ? gapDec.div(referenceDec).mul(100) : new Decimal(0);

  return {
    sellSize: params.sellSize,
    inputRawAmount: inputRaw.toString(),
    referenceUsd: roundUsd(referenceDec),
    proceedsUsd: roundUsd(proceedsDec),
    gapUsd: roundUsd(gapDec),
    gapPct: roundPct(gapPctDec),
    routeSummary: params.routeSummary,
    poolCount: params.poolCount,
    priceImpactPct: roundPct(new Decimal(params.priceImpactPct)),
    fetchedAt: params.fetchedAt,
  };
}

/**
 * Build USDC face-value quotes across all sell sizes without calling any swap aggregator.
 */
export function buildUsdcHolding(params: {
  rawAmount: string;
  decimals?: number;
  timestampIso: string;
  logoUrl?: string;
}): TokenHolding {
  const decimals = params.decimals ?? 6;
  const balance = baseUnitsToNumber(params.rawAmount, decimals);
  const fullRef = roundUsd(baseUnitsToDecimal(params.rawAmount, decimals));

  const quotesBySize: Partial<Record<SellSize, SizeQuote>> = {};
  for (const sellSize of SELL_SIZES) {
    const inputRaw = scaleRawAmountBySellSize(params.rawAmount, sellSize);
    const val = roundUsd(baseUnitsToDecimal(inputRaw, decimals));
    quotesBySize[sellSize] = {
      sellSize,
      inputRawAmount: inputRaw.toString(),
      referenceUsd: val,
      proceedsUsd: val,
      gapUsd: 0,
      gapPct: 0,
      routeSummary: 'Already denominated in USDC — face value, no swap needed',
      poolCount: 0,
      priceImpactPct: 0,
      fetchedAt: params.timestampIso,
    };
  }

  return {
    id: 'usdc',
    symbol: 'USDC',
    name: 'USD Coin',
    mintAddress: USDC_MINT,
    ...(params.logoUrl ? { logoUrl: params.logoUrl } : {}),
    tokenProgram: 'spl',
    rawAmount: params.rawAmount,
    balance,
    decimals,
    unitPriceUsd: 1,
    referenceUsd: fullRef,
    liquidity: 'Deep',
    fragmented: false,
    noSwapNeeded: true,
    quoteStatus: 'Quoted',
    statusNote: 'Face value · no swap needed',
    priceSource: 'USD Coin face value ($1.00 par)',
    quoteSource: 'Direct settlement (no swap)',
    quoteTimestamp: params.timestampIso,
    quotesBySize,
  };
}

/**
 * Derive holding liquidity tier and fragmented flag from its 100% quote (or largest available quote).
 */
export function deriveHoldingLiquidity(
  quotesBySize: Partial<Record<SellSize, SizeQuote>> | undefined,
  config: ValuationConfig = DEFAULT_VALUATION_CONFIG
): { liquidity: TokenHolding['liquidity']; fragmented: boolean } {
  if (!quotesBySize) return { liquidity: null, fragmented: false };
  const primary = quotesBySize[100] ?? quotesBySize[75] ?? quotesBySize[50] ?? quotesBySize[25];
  if (!primary) return { liquidity: null, fragmented: false };

  return {
    liquidity: classifyLiquidityTier(primary.gapPct, config.liquidity),
    fragmented: isFragmentedRoute(primary.poolCount, config.liquidity),
  };
}

/**
 * Compute portfolio-level totals and gap attribution using decimal.js.
 * - Gap = reference value minus proceeds, ONLY for holdings that have BOTH reference value and a quote.
 * - Gap % = executionGap / quotedReferenceValue * 100.
 * - Negative gaps are preserved and never clamped to 0.
 * - Wallet total and excluded unquoted/failed/no-route/dust value are reported separately.
 */
export function computeTotals(
  holdings: TokenHolding[],
  sellSize: SellSize,
  dust: DustSummary = EMPTY_DUST
): ComputedTotals {
  let quotedRef = new Decimal(0);
  let quotedFullRef = new Decimal(0);
  let proceeds = new Decimal(0);
  let gap = new Decimal(0);
  let excludedNonDustRef = new Decimal(0);
  let inlineDustRef = new Decimal(0);
  let inlineDustCount = 0;

  let quotedCount = 0;
  let failedCount = 0;
  let noRouteCount = 0;
  let unquotedCount = 0;
  let staleCount = 0;

  const activeQuoted: Array<{ holding: TokenHolding; quote: SizeQuote }> = [];

  for (const h of holdings) {
    if (h.isDust) {
      inlineDustCount += 1;
      if (h.referenceUsd !== null) {
        inlineDustRef = inlineDustRef.plus(h.referenceUsd);
      }
      continue;
    }

    const q = h.quotesBySize?.[sellSize];
    const hasQuoteStatus = h.quoteStatus === 'Quoted' || h.quoteStatus === 'Stale';

    if (hasQuoteStatus && q && h.referenceUsd !== null) {
      quotedRef = quotedRef.plus(q.referenceUsd);
      quotedFullRef = quotedFullRef.plus(h.referenceUsd);
      proceeds = proceeds.plus(q.proceedsUsd);
      // Always derive gap from reference - proceeds so consistency holds even on negative gaps
      const itemGap = new Decimal(q.referenceUsd).minus(q.proceedsUsd);
      gap = gap.plus(itemGap);
      quotedCount += 1;
      if (h.quoteStatus === 'Stale') staleCount += 1;
      activeQuoted.push({ holding: h, quote: q });
    } else {
      if (h.quoteStatus === 'Failed') failedCount += 1;
      else if (h.quoteStatus === 'No route') noRouteCount += 1;
      else unquotedCount += 1;

      if (h.referenceUsd !== null) {
        excludedNonDustRef = excludedNonDustRef.plus(h.referenceUsd);
      }
    }
  }

  const dustTotalDec =
    dust.count > 0 ? new Decimal(dust.totalReferenceUsd) : inlineDustRef;
  const dustCount = dust.count > 0 ? dust.count : inlineDustCount;

  const excludedTotalDec = excludedNonDustRef.plus(dustTotalDec);
  const walletTotalDec = quotedFullRef.plus(excludedTotalDec);

  const quotedReferenceUsd = roundUsd(quotedRef);
  const quotedFullReferenceUsd = roundUsd(quotedFullRef);
  const estimatedProceedsUsd = roundUsd(proceeds);
  const executionGapUsd = roundUsd(gap);
  const excludedTotalUsd = roundUsd(excludedTotalDec);
  const walletTotalUsd = roundUsd(walletTotalDec);
  const dustTotalUsd = roundUsd(dustTotalDec);

  const executionGapPct = quotedRef.gt(0)
    ? gap.div(quotedRef).mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
    : 0;

  const gapSegments: GapSegment[] = activeQuoted
    .map(({ holding, quote }) => {
      const segGapDec = new Decimal(quote.referenceUsd).minus(quote.proceedsUsd);
      const segGapUsd = roundUsd(segGapDec);
      return {
        holding,
        gapUsd: segGapUsd,
        gapPctOfQuoted: quotedRef.gt(0)
          ? segGapDec.div(quotedRef).mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
          : 0,
        shareOfGapPct: !gap.isZero()
          ? segGapDec.div(gap).mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
          : 0,
        proceedsUsd: quote.proceedsUsd,
        referenceUsd: quote.referenceUsd,
      };
    })
    .filter((seg) => seg.gapUsd !== 0)
    .sort((a, b) => b.gapUsd - a.gapUsd);

  return {
    sellSize,
    quotedReferenceUsd,
    quotedFullReferenceUsd,
    estimatedProceedsUsd,
    executionGapUsd,
    executionGapPct,
    walletTotalUsd,
    excludedTotalUsd,
    dustTotalUsd,
    dustCount,
    quotedCount,
    totalCount: holdings.filter((h) => !h.isDust).length,
    failedCount,
    noRouteCount,
    unquotedCount,
    staleCount,
    gapSegments,
  };
}
