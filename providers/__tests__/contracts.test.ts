import { describe, expect, it } from 'vitest';
import { SOL_MINT, USDC_MINT } from '../../core/address';
import { computeTotals } from '../../core/valuation';
import {
  FIXTURE_MINTS,
  PRESET_ADDRESSES,
  SAMPLE_WALLET_ADDRESS,
} from '../fixtures/data';
import {
  FixtureBalanceSource,
  FixturePriceSource,
  FixtureQuoteSource,
} from '../fixtures/fixtureSources';
import type { QuoteRequest, QuoteSource } from '../interfaces';
import { retrySingleHolding, runWalletAnalysis } from '../pipeline';
import { SharedRateLimitedQueue } from '../queue';

describe('providers/contracts & pipeline', () => {
  it('quotes 100% first (largest holdings first), then 25/50/75%, merges SOL+wSOL, and skips USDC & dust', async () => {
    const quoteCalls: Array<{ mint: string; size: number }> = [];
    const baseQuoteSource = new FixtureQuoteSource({
      nowIso: '2026-12-03T10:00:00.000Z',
    });

    const spyQuoteSource: QuoteSource = {
      name: baseQuoteSource.name,
      async getQuote(req: QuoteRequest, signal?: AbortSignal) {
        quoteCalls.push({ mint: req.inputMint, size: req.sellSize });
        return baseQuoteSource.getQuote(req, signal);
      },
    };

    const queue = new SharedRateLimitedQueue({
      timeoutMs: 2000,
      retries: 1,
      retryBackoffMs: 10,
      cacheTtlMs: 30_000,
    });

    const analysis = await runWalletAnalysis({
      address: SAMPLE_WALLET_ADDRESS,
      mode: 'fixture',
      presetId: 'illustrative',
      balanceSource: new FixtureBalanceSource({
        presetId: 'illustrative',
        nowIso: '2026-12-03T10:00:00.000Z',
      }),
      priceSource: new FixturePriceSource({
        presetId: 'illustrative',
        nowIso: '2026-12-03T10:00:00.000Z',
      }),
      quoteSource: spyQuoteSource,
      queue,
      nowMs: Date.parse('2026-12-03T10:00:00.000Z'),
    });

    // Native SOL (12) + wSOL (3) merged into 15 SOL
    const sol = analysis.holdings.find((h) => h.mintAddress === SOL_MINT)!;
    expect(sol.rawAmount).toBe('15000000000');
    expect(sol.mergedWrappedSol).toBe(true);

    // Dust (<$1) grouped and never sent to QuoteSource
    expect(analysis.dust.count).toBe(1);
    expect(analysis.dust.totalReferenceUsd).toBe(0.42);
    expect(quoteCalls.some((c) => c.mint === FIXTURE_MINTS.BONK_DUST)).toBe(false);

    // USDC never sent to QuoteSource
    expect(quoteCalls.some((c) => c.mint === USDC_MINT)).toBe(false);

    // First 5 calls must all be 100% size in descending reference value order:
    // SOL ($2610) -> JUP ($640.30) -> MOSS ($520) -> PEBL ($270) -> NOVA ($112.40)
    const firstFive = quoteCalls.slice(0, 5);
    expect(firstFive).toEqual([
      { mint: SOL_MINT, size: 100 },
      { mint: FIXTURE_MINTS.JUP, size: 100 },
      { mint: FIXTURE_MINTS.MOSS, size: 100 },
      { mint: FIXTURE_MINTS.PEBL, size: 100 },
      { mint: FIXTURE_MINTS.NOVA, size: 100 },
    ]);

    // NOVA returned no_route at 100% -> No route status, excluded from 25/50/75 calls & gap
    const nova = analysis.holdings.find((h) => h.mintAddress === FIXTURE_MINTS.NOVA)!;
    expect(nova.quoteStatus).toBe('No route');
    expect(quoteCalls.filter((c) => c.mint === FIXTURE_MINTS.NOVA)).toHaveLength(1);

    // Fragmented tag applied on 3+ pool splits (SOL 100% has 3 pools, MOSS has 3 pools, PEBL has 3 pools)
    const moss = analysis.holdings.find((h) => h.mintAddress === FIXTURE_MINTS.MOSS)!;
    expect(moss.fragmented).toBe(true);
    expect(moss.liquidity).toBe('Severe');

    // Non-scaled independent quotes preserved: PEBL 100% ($97.01) < PEBL 75% ($100.98)
    const pebl = analysis.holdings.find((h) => h.mintAddress === FIXTURE_MINTS.PEBL)!;
    expect(pebl.quotesBySize?.[75]?.proceedsUsd).toBe(100.98);
    expect(pebl.quotesBySize?.[100]?.proceedsUsd).toBe(97.01);

    // Portfolio totals match exact values
    const totals100 = computeTotals(analysis.holdings, 100, analysis.dust);
    expect(totals100.quotedReferenceUsd).toBe(5240.3);
    expect(totals100.estimatedProceedsUsd).toBe(4742.18);
    expect(totals100.executionGapUsd).toBe(498.12);
    expect(totals100.excludedTotalUsd).toBe(112.82); // 112.40 NOVA + 0.42 dust
    expect(totals100.walletTotalUsd).toBe(5353.12);
  });

  it('handles partial failure (Failed vs No route) and single-token retry recovery', async () => {
    const queue = new SharedRateLimitedQueue({
      timeoutMs: 1000,
      retries: 1,
      retryBackoffMs: 10,
    });

    const partial = await runWalletAnalysis({
      address: PRESET_ADDRESSES['partial-failure'],
      mode: 'fixture',
      presetId: 'partial-failure',
      balanceSource: new FixtureBalanceSource({
        presetId: 'partial-failure',
        nowIso: '2026-12-03T10:00:00.000Z',
      }),
      priceSource: new FixturePriceSource({
        presetId: 'partial-failure',
        nowIso: '2026-12-03T10:00:00.000Z',
      }),
      quoteSource: new FixtureQuoteSource({
        presetId: 'partial-failure',
        nowIso: '2026-12-03T10:00:00.000Z',
      }),
      queue,
      nowMs: Date.parse('2026-12-03T10:00:00.000Z'),
    });

    const failedJup = partial.holdings.find((h) => h.mintAddress === FIXTURE_MINTS.JUP)!;
    expect(failedJup.quoteStatus).toBe('Failed');

    // Retry JUP with healthy quote source
    const recovered = await retrySingleHolding({
      mintAddress: failedJup.mintAddress,
      rawAmount: failedJup.rawAmount,
      decimals: failedJup.decimals,
      symbol: failedJup.symbol,
      name: failedJup.name,
      unitPriceUsd: failedJup.unitPriceUsd,
      quoteSource: new FixtureQuoteSource({
        presetId: 'illustrative',
        nowIso: '2026-12-03T10:00:05.000Z',
      }),
      queue,
      mode: 'fixture',
      nowMs: Date.parse('2026-12-03T10:00:05.000Z'),
    });

    expect(recovered.quoteStatus).toBe('Quoted');
    expect(recovered.quotesBySize?.[100]?.proceedsUsd).toBe(628.14);
    expect(recovered.quotesBySize?.[25]?.proceedsUsd).toBe(159.31);
  });

  it('handles empty-wallet and whole-failed presets cleanly', async () => {
    const queue = new SharedRateLimitedQueue({ retries: 0 });

    const empty = await runWalletAnalysis({
      address: PRESET_ADDRESSES['empty-wallet'],
      mode: 'fixture',
      presetId: 'empty-wallet',
      balanceSource: new FixtureBalanceSource({ presetId: 'empty-wallet' }),
      priceSource: new FixturePriceSource({ presetId: 'empty-wallet' }),
      quoteSource: new FixtureQuoteSource({ presetId: 'empty-wallet' }),
      queue,
    });
    expect(empty.isEmpty).toBe(true);
    expect(empty.holdings).toHaveLength(0);

    const wholeFailed = await runWalletAnalysis({
      address: PRESET_ADDRESSES['whole-failed'],
      mode: 'fixture',
      presetId: 'whole-failed',
      balanceSource: new FixtureBalanceSource({ presetId: 'whole-failed' }),
      priceSource: new FixturePriceSource({ presetId: 'whole-failed' }),
      quoteSource: new FixtureQuoteSource({ presetId: 'whole-failed' }),
      queue,
    });
    expect(wholeFailed.wholeFailed).toBe(true);
    expect(wholeFailed.failureReason).toMatch(/timed out/i);
  });

  it('emits report_ready before 25/50/75% background updates and flags zero-liquidity unpriced tokens as No route', async () => {
    const queue = new SharedRateLimitedQueue({ retries: 0 });
    const events: string[] = [];

    const analysis = await runWalletAnalysis({
      address: PRESET_ADDRESSES['unpriced-token'],
      mode: 'fixture',
      presetId: 'unpriced-token',
      balanceSource: new FixtureBalanceSource({ presetId: 'unpriced-token' }),
      priceSource: new FixturePriceSource({ presetId: 'unpriced-token' }),
      quoteSource: new FixtureQuoteSource({ presetId: 'unpriced-token' }),
      queue,
      unpricedRouteCheckLimit: 5,
      onEvent: (ev) => {
        events.push(ev.type);
      },
    });

    expect(events).toContain('report_ready');
    expect(events).toContain('analysis_updated');
    expect(events.at(-1)).toBe('complete');

    // AIRX (unpriced) was checked on Jupiter -> zero route -> flagged as No route
    const airx = analysis.holdings.find((h) => h.mintAddress === FIXTURE_MINTS.AIRX)!;
    expect(airx.quoteStatus).toBe('No route');
    expect(airx.referenceUsd).toBeNull();
  });

  it('isolates balance cache entries per wallet address on sequential live-mode runs', async () => {
    const queue = new SharedRateLimitedQueue({ retries: 0, cacheTtlMs: 30_000 });
    const walletA = SAMPLE_WALLET_ADDRESS;
    const walletB = PRESET_ADDRESSES['partial-failure'];
    const mintA = FIXTURE_MINTS.JUP;
    const mintB = FIXTURE_MINTS.MOSS;

    const balanceSource = {
      name: 'Mock Helius',
      async getBalances(ownerAddress: string) {
        if (ownerAddress === walletA) {
          return {
            balances: [
              {
                mintAddress: mintA,
                symbol: 'JUP',
                name: 'Jupiter',
                rawAmount: '100000000',
                decimals: 6,
                tokenProgram: 'spl' as const,
              },
            ],
            outOfScope: { nftsExcluded: 0, lpExcluded: 0, stakedExcluded: 0, note: '' },
            sourceName: 'Mock Helius',
            fetchedAt: '2026-12-07T10:00:00.000Z',
          };
        }
        return {
          balances: [
            {
              mintAddress: mintB,
              symbol: 'MOSS',
              name: 'Moss Protocol',
              rawAmount: '200000000',
              decimals: 6,
              tokenProgram: 'token-2022' as const,
            },
          ],
          outOfScope: { nftsExcluded: 0, lpExcluded: 0, stakedExcluded: 0, note: '' },
          sourceName: 'Mock Helius',
          fetchedAt: '2026-12-07T10:00:01.000Z',
        };
      },
    };

    const priceSource = {
      name: 'Mock Price',
      async getPrices(mints: string[]) {
        const map = new Map<string, { mintAddress: string; unitPriceUsd: number; priceSource: string; fetchedAt: string }>();
        for (const mint of mints) {
          map.set(mint, {
            mintAddress: mint,
            unitPriceUsd: 2,
            priceSource: 'Mock',
            fetchedAt: '2026-12-07T10:00:00.000Z',
          });
        }
        return map;
      },
    };

    const quoteSource = new FixtureQuoteSource({ nowIso: '2026-12-07T10:00:00.000Z' });

    const resA = await runWalletAnalysis({
      address: walletA,
      mode: 'live',
      balanceSource,
      priceSource,
      quoteSource,
      queue,
    });
    const resB = await runWalletAnalysis({
      address: walletB,
      mode: 'live',
      balanceSource,
      priceSource,
      quoteSource,
      queue,
    });

    expect(resA.address).toBe(walletA);
    expect(resA.holdings.map((h) => h.mintAddress)).toEqual([mintA]);
    expect(resB.address).toBe(walletB);
    expect(resB.holdings.map((h) => h.mintAddress)).toEqual([mintB]);
  });
});
