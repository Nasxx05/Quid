import { describe, expect, it } from 'vitest';
import { SOL_MINT, USDC_MINT } from '../address';
import { groupDustHoldings, isDustHolding } from '../dust';
import {
  applyFreshnessToHolding,
  isQuoteStale,
  mapQuoteFailureToStatus,
} from '../freshness';
import type { TokenHolding } from '../types';
import {
  buildSizeQuoteFromRawUsdc,
  buildUsdcHolding,
  computeTotals,
  mergeSolAndDuplicateMints,
} from '../valuation';

describe('core/valuation, dust & freshness', () => {
  it('merges native SOL and wrapped SOL (wSOL) using exact integer base units', () => {
    const merged = mergeSolAndDuplicateMints([
      {
        mintAddress: SOL_MINT,
        symbol: 'SOL',
        name: 'Solana',
        rawAmount: '12000000000',
        decimals: 9,
        tokenProgram: 'native',
      },
      {
        mintAddress: SOL_MINT,
        symbol: 'wSOL',
        name: 'Wrapped SOL',
        rawAmount: '3000000000',
        decimals: 9,
        tokenProgram: 'spl',
      },
      {
        mintAddress: USDC_MINT,
        symbol: 'USDC',
        name: 'USD Coin',
        rawAmount: '500000000',
        decimals: 6,
        tokenProgram: 'spl',
      },
      {
        mintAddress: USDC_MINT,
        symbol: 'USDC',
        name: 'USD Coin',
        rawAmount: '700000000',
        decimals: 6,
        tokenProgram: 'spl',
      },
    ]);

    expect(merged).toHaveLength(2);
    const sol = merged.find((m) => m.mintAddress === SOL_MINT)!;
    expect(sol.rawAmount).toBe('15000000000');
    expect(sol.mergedWrappedSol).toBe(true);
    expect(sol.symbol).toBe('SOL');

    const usdc = merged.find((m) => m.mintAddress === USDC_MINT)!;
    expect(usdc.rawAmount).toBe('1200000000');
  });

  it('treats USDC as face value with zero swap and zero gap across all sizes', () => {
    const usdc = buildUsdcHolding({
      rawAmount: '1200000000',
      timestampIso: '2026-12-03T10:00:00.000Z',
    });

    expect(usdc.noSwapNeeded).toBe(true);
    expect(usdc.quoteStatus).toBe('Quoted');
    expect(usdc.liquidity).toBe('Deep');
    expect(usdc.quotesBySize?.[25]?.proceedsUsd).toBe(300);
    expect(usdc.quotesBySize?.[50]?.proceedsUsd).toBe(600);
    expect(usdc.quotesBySize?.[75]?.proceedsUsd).toBe(900);
    expect(usdc.quotesBySize?.[100]?.proceedsUsd).toBe(1200);
    expect(usdc.quotesBySize?.[100]?.gapUsd).toBe(0);
  });

  it('shows negative gaps without clamping when quoted proceeds exceed reference value', () => {
    const quote = buildSizeQuoteFromRawUsdc({
      rawAmount: '100000000', // 100 tokens @ 6 decimals
      decimals: 6,
      unitPriceUsd: 1.0,
      sellSize: 100,
      outUsdcRawAmount: '104500000', // 104.50 USDC
      routeSummary: 'TOKEN → USDC via Orca',
      poolCount: 1,
      priceImpactPct: -4.5,
      fetchedAt: '2026-12-03T10:00:00.000Z',
    });

    expect(quote.referenceUsd).toBe(100);
    expect(quote.proceedsUsd).toBe(104.5);
    expect(quote.gapUsd).toBe(-4.5);
    expect(quote.gapPct).toBe(-4.5);

    const holding: TokenHolding = {
      id: 'surplus',
      symbol: 'SURP',
      name: 'Surplus Token',
      mintAddress: 'Surp111111111111111111111111111111111111111',
      rawAmount: '100000000',
      balance: 100,
      decimals: 6,
      unitPriceUsd: 1.0,
      referenceUsd: 100,
      liquidity: 'Deep',
      quoteStatus: 'Quoted',
      priceSource: 'CoinGecko',
      quoteSource: 'Jupiter',
      quoteTimestamp: '2026-12-03T10:00:00.000Z',
      quotesBySize: { 100: quote },
    };

    const totals = computeTotals([holding], 100);
    expect(totals.executionGapUsd).toBe(-4.5);
    expect(totals.executionGapPct).toBe(-4.5);
    expect(totals.gapSegments).toHaveLength(1);
    expect(totals.gapSegments[0].gapUsd).toBe(-4.5);
  });

  it('groups dust under $1, excludes unpriced/failed/no-route from gap, and separates wallet total vs excluded total', () => {
    const dustHolding: TokenHolding = {
      id: 'dust',
      symbol: 'DUST',
      name: 'Tiny Token',
      mintAddress: 'Dust111111111111111111111111111111111111111',
      rawAmount: '1000000',
      balance: 1,
      decimals: 6,
      unitPriceUsd: 0.45,
      referenceUsd: 0.45,
      liquidity: null,
      quoteStatus: 'Unquoted',
      priceSource: 'CoinGecko',
      quoteSource: 'Skipped',
      quoteTimestamp: '2026-12-03T10:00:00.000Z',
    };

    const usdcMicro = buildUsdcHolding({
      rawAmount: '500000', // $0.50 USDC
      timestampIso: '2026-12-03T10:00:00.000Z',
    });

    const noRouteHolding: TokenHolding = {
      id: 'nr',
      symbol: 'NOROUTE',
      name: 'Illiquid',
      mintAddress: 'NoRt111111111111111111111111111111111111111',
      rawAmount: '1000000',
      balance: 1,
      decimals: 6,
      unitPriceUsd: 50,
      referenceUsd: 50,
      liquidity: 'Severe',
      quoteStatus: 'No route',
      priceSource: 'CoinGecko',
      quoteSource: 'Jupiter',
      quoteTimestamp: '2026-12-03T10:00:00.000Z',
    };

    const unpricedHolding: TokenHolding = {
      id: 'unp',
      symbol: 'UNPR',
      name: 'Unpriced',
      mintAddress: 'Unpr111111111111111111111111111111111111111',
      rawAmount: '100',
      balance: 100,
      decimals: 0,
      unitPriceUsd: null,
      referenceUsd: null,
      liquidity: null,
      quoteStatus: 'Unquoted',
      priceSource: 'None',
      quoteSource: 'Skipped',
      quoteTimestamp: '2026-12-03T10:00:00.000Z',
    };

    expect(isDustHolding(dustHolding)).toBe(true);
    expect(isDustHolding(usdcMicro)).toBe(false);
    expect(isDustHolding(unpricedHolding)).toBe(false);

    const { nonDust, dust } = groupDustHoldings([
      dustHolding,
      usdcMicro,
      noRouteHolding,
      unpricedHolding,
    ]);

    expect(dust.count).toBe(1);
    expect(dust.totalReferenceUsd).toBe(0.45);
    expect(nonDust).toHaveLength(3);

    const totals = computeTotals(nonDust, 100, dust);
    expect(totals.quotedReferenceUsd).toBe(0.5);
    expect(totals.estimatedProceedsUsd).toBe(0.5);
    expect(totals.executionGapUsd).toBe(0);
    expect(totals.excludedTotalUsd).toBe(50.45);
    expect(totals.dustTotalUsd).toBe(0.45);
    expect(totals.walletTotalUsd).toBe(50.95);
  });

  it('marks quotes older than 60s as Stale and maps timeouts/rate-limits to Failed (never No route)', () => {
    const baseMs = Date.parse('2026-12-03T10:00:00.000Z');
    const quoteTs = '2026-12-03T09:58:59.000Z'; // 61s old

    expect(isQuoteStale(quoteTs, baseMs)).toBe(true);
    expect(isQuoteStale('2026-12-03T09:59:00.000Z', baseMs)).toBe(false); // exactly 60s is still fresh

    const holding: TokenHolding = {
      id: 'sol',
      symbol: 'SOL',
      name: 'Solana',
      mintAddress: SOL_MINT,
      rawAmount: '1000000000',
      balance: 1,
      decimals: 9,
      unitPriceUsd: 174,
      referenceUsd: 174,
      liquidity: 'Deep',
      quoteStatus: 'Quoted',
      priceSource: 'CoinGecko',
      quoteSource: 'Jupiter',
      quoteTimestamp: quoteTs,
    };

    const checked = applyFreshnessToHolding(holding, baseMs);
    expect(checked.quoteStatus).toBe('Stale');

    expect(mapQuoteFailureToStatus('timeout')).toBe('Failed');
    expect(mapQuoteFailureToStatus('rate_limited')).toBe('Failed');
    expect(mapQuoteFailureToStatus('upstream_error')).toBe('Failed');
    expect(mapQuoteFailureToStatus('no_route')).toBe('No route');
    expect(mapQuoteFailureToStatus('unpriced')).toBe('Unquoted');
  });
});
