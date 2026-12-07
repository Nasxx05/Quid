import { SOL_MINT, USDC_MINT, redactAddressesForLog } from '../core/address';
import { groupDustHoldings } from '../core/dust';
import { formatCoverageNote, formatUsd, formatUtcTimestamp } from '../core/format';
import { applyFreshnessToHolding, mapQuoteFailureToStatus } from '../core/freshness';
import {
  DEFAULT_VALUATION_CONFIG,
  type DataMode,
  type DatasetPresetId,
  type OutOfScopeSummary,
  type SellSize,
  type SizeQuote,
  type TokenHolding,
  type ValuationConfig,
  type WalletAnalysis,
} from '../core/types';
import {
  baseUnitsToDecimal,
  baseUnitsToNumber,
  computeReferenceUsd,
  scaleRawAmountBySellSize,
} from '../core/units';
import {
  buildSizeQuoteFromRawUsdc,
  buildUsdcHolding,
  computeTotals,
  deriveHoldingLiquidity,
  mergeSolAndDuplicateMints,
} from '../core/valuation';
import {
  ProviderError,
  type BalanceSource,
  type PriceSource,
  type QuoteSource,
  type TokenPricePoint,
} from './interfaces';
import { SharedRateLimitedQueue } from './queue';

export type AnalysisProgressEvent =
  | { type: 'stage'; stage: 'balances' | 'prices' | 'quotes' }
  | { type: 'balances_loaded'; totalHoldings: number; dustCount: number }
  | { type: 'holding_updated'; holding: TokenHolding; resolved100Count: number; quotableCount: number }
  | { type: 'report_ready'; analysis: WalletAnalysis; pendingChecks: number }
  | { type: 'analysis_updated'; analysis: WalletAnalysis; pendingChecks: number }
  | { type: 'complete'; analysis: WalletAnalysis }
  | { type: 'error'; message: string; analysis: WalletAnalysis };

export interface RunAnalysisOptions {
  address: string;
  mode: DataMode;
  presetId?: DatasetPresetId;
  balanceSource: BalanceSource;
  priceSource: PriceSource;
  quoteSource: QuoteSource;
  queue: SharedRateLimitedQueue;
  config?: ValuationConfig;
  /** Max unpriced non-dust holdings to probe at 100% for zero-liquidity (No route) flagging. Default: 20 in live mode, 0 in fixture mode. */
  unpricedRouteCheckLimit?: number;
  nowMs?: number;
  signal?: AbortSignal;
  onEvent?: (event: AnalysisProgressEvent) => void;
}

const OTHER_SIZES: SellSize[] = [25, 50, 75];

function makeHoldingId(mintAddress: string, symbol: string): string {
  if (mintAddress === SOL_MINT) return 'sol';
  if (mintAddress === USDC_MINT) return 'usdc';
  const cleanSym = symbol.toLowerCase().replace(/[^a-z0-9]/g, '');
  return cleanSym ? `${cleanSym}-${mintAddress.slice(0, 6).toLowerCase()}` : mintAddress.slice(0, 10);
}

/**
 * Build a standardized whole-analysis failure payload without leaking addresses or keys.
 */
export function buildWholeFailedAnalysis(params: {
  id: string;
  mode: DataMode;
  presetId?: DatasetPresetId;
  label?: string;
  address: string;
  timestampIso?: string;
  timestamp?: string;
  failureReason: string;
}): WalletAnalysis {
  const timestampIso = params.timestampIso ?? new Date().toISOString();
  return {
    id: params.id,
    mode: params.mode,
    presetId: params.presetId,
    label: params.label ?? (params.mode === 'fixture' ? 'Whole Analysis Failed' : 'Analysis Failed'),
    address: params.address,
    timestampIso,
    timestamp: params.timestamp ?? formatUtcTimestamp(timestampIso),
    isIllustrative: params.mode === 'fixture',
    isStale: false,
    wholeFailed: true,
    failureReason: params.failureReason,
    holdings: [],
    dust: { count: 0, totalReferenceUsd: 0, symbols: [], holdings: [] },
    outOfScope: {
      nftsExcluded: 0,
      lpExcluded: 0,
      stakedExcluded: 0,
      note: 'NFTs, LP positions, and staked positions are out of scope.',
    },
    coverageNote: 'No balance or quote data retrieved',
  };
}

function mapProviderErrorToStatus(err: unknown) {
  const code = err instanceof ProviderError ? err.code : 'upstream_error';
  if (code === 'no_route') return mapQuoteFailureToStatus('no_route');
  if (code === 'timeout') return mapQuoteFailureToStatus('timeout');
  if (code === 'rate_limited') return mapQuoteFailureToStatus('rate_limited');
  return mapQuoteFailureToStatus('upstream_error');
}

function buildFailedQuoteHolding(
  holding: TokenHolding,
  err: unknown,
  timestampIso: string,
  fallbackMessage: string,
  overrides?: Partial<TokenHolding>
): TokenHolding {
  const status = mapProviderErrorToStatus(err);
  return {
    ...holding,
    ...overrides,
    quoteStatus: status,
    liquidity: status === 'No route' ? 'Severe' : null,
    fragmented: false,
    statusNote:
      status === 'No route'
        ? 'Zero DEX liquidity (no route to USDC) — may still be sellable elsewhere'
        : redactAddressesForLog(err instanceof Error ? err.message : fallbackMessage),
    quoteTimestamp: timestampIso,
  };
}

function enqueueQuote(params: {
  queue: SharedRateLimitedQueue;
  quoteSource: QuoteSource;
  mode: DataMode;
  presetId?: DatasetPresetId;
  mintAddress: string;
  rawAmount: string;
  decimals: number;
  sellSize: SellSize;
  signal?: AbortSignal;
  skipCache?: boolean;
}) {
  const {
    queue,
    quoteSource,
    mode,
    presetId,
    mintAddress,
    rawAmount,
    decimals,
    sellSize,
    signal,
    skipCache = false,
  } = params;

  return queue.enqueue(
    (qSignal) =>
      quoteSource.getQuote(
        {
          inputMint: mintAddress,
          rawAmount,
          decimals,
          sellSize,
        },
        signal ?? qSignal
      ),
    {
      cacheKey: `quote:${mode}:${presetId ?? 'live'}:${mintAddress}:${rawAmount}:${sellSize}`,
      skipCache,
      bucket: mode === 'live' ? 'quotes' : 'default',
    }
  );
}

function buildInitialHoldings(
  mergedBalances: ReturnType<typeof mergeSolAndDuplicateMints>,
  priceMap: Map<string, TokenPricePoint>,
  quoteSourceName: string,
  timestampIso: string
): TokenHolding[] {
  return mergedBalances.map((b) => {
    if (b.mintAddress === USDC_MINT) {
      return buildUsdcHolding({
        rawAmount: b.rawAmount,
        decimals: b.decimals,
        timestampIso,
        logoUrl: b.logoUrl,
      });
    }

    const pricePoint = priceMap.get(b.mintAddress);
    const balance = baseUnitsToNumber(b.rawAmount, b.decimals);

    if (!pricePoint) {
      return {
        id: makeHoldingId(b.mintAddress, b.symbol),
        symbol: b.symbol,
        name: b.name,
        mintAddress: b.mintAddress,
        ...(b.logoUrl ? { logoUrl: b.logoUrl } : {}),
        tokenProgram: b.tokenProgram,
        rawAmount: b.rawAmount,
        balance,
        decimals: b.decimals,
        mergedWrappedSol: b.mergedWrappedSol,
        unitPriceUsd: null,
        referenceUsd: null,
        liquidity: null,
        fragmented: false,
        quoteStatus: 'Unquoted',
        statusNote: 'This token has no verified price across CoinGecko or Jupiter',
        priceSource: 'No verified price',
        quoteSource: 'Pending liquidity check',
        quoteTimestamp: timestampIso,
      };
    }

    const refUsd = computeReferenceUsd(b.rawAmount, b.decimals, pricePoint.unitPriceUsd)
      .toDecimalPlaces(2)
      .toNumber();

    return {
      id: makeHoldingId(b.mintAddress, b.symbol),
      symbol: b.symbol,
      name: b.name,
      mintAddress: b.mintAddress,
      ...(b.logoUrl ? { logoUrl: b.logoUrl } : {}),
      tokenProgram: b.tokenProgram,
      rawAmount: b.rawAmount,
      balance,
      decimals: b.decimals,
      mergedWrappedSol: b.mergedWrappedSol,
      unitPriceUsd: pricePoint.unitPriceUsd,
      referenceUsd: refUsd,
      liquidity: null,
      fragmented: false,
      quoteStatus: 'Unquoted',
      priceSource: pricePoint.priceSource,
      quoteSource: quoteSourceName,
      quoteTimestamp: timestampIso,
    };
  });
}

function isFatalPipelineError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  return err instanceof ProviderError && err.code === 'auth_error';
}

function buildSnapshot(params: {
  mode: DataMode;
  presetId?: DatasetPresetId;
  address: string;
  timestampIso: string;
  nonDust: TokenHolding[];
  dust: ReturnType<typeof groupDustHoldings>['dust'];
  outOfScope: OutOfScopeSummary;
  config: ValuationConfig;
  nowMs: number;
}): WalletAnalysis {
  const { mode, presetId, address, timestampIso, nonDust, dust, outOfScope, config, nowMs } = params;
  const holdingsSnapshot = nonDust.map((h) => ({ ...h }));
  const totals = computeTotals(holdingsSnapshot, 100, dust);
  const isStale = holdingsSnapshot.some((h) => h.quoteStatus === 'Stale');

  return {
    id: `${mode}-${nowMs}`,
    mode,
    presetId,
    label: mode === 'fixture' ? 'Fixture Simulation' : 'Live Solana Snapshot',
    address,
    timestampIso,
    timestamp: formatUtcTimestamp(timestampIso),
    isIllustrative: mode === 'fixture',
    isStale,
    holdings: holdingsSnapshot,
    dust,
    outOfScope,
    coverageNote: formatCoverageNote(totals, dust.count, {
      dustThresholdUsd: config.dustThresholdUsd,
    }),
  };
}

/**
 * Execute the 3-stage wallet liquidity analysis pipeline (balances -> prices -> 100% then 25/50/75% quotes)
 * and emit streaming progress events as each stage completes.
 */
export async function runWalletAnalysis(
  options: RunAnalysisOptions
): Promise<WalletAnalysis> {
  const {
    address,
    mode,
    presetId,
    balanceSource,
    priceSource,
    quoteSource,
    queue,
    config = DEFAULT_VALUATION_CONFIG,
    unpricedRouteCheckLimit = mode === 'live' ? 20 : 0,
    nowMs = Date.now(),
    signal,
    onEvent,
  } = options;

  const timestampIso = new Date(nowMs).toISOString();

  onEvent?.({ type: 'stage', stage: 'balances' });

  let balanceResult;
  try {
    balanceResult = await queue.enqueue(
      (qSignal) => balanceSource.getBalances(address, signal ?? qSignal),
      {
        cacheKey: `balances:${mode}:${presetId ?? 'live'}:${address}`,
        bucket: 'balances',
        timeoutMs: 30_000,
      }
    );
  } catch (err) {
    const safeMessage = redactAddressesForLog(
      err instanceof Error ? err.message : 'Unable to fetch on-chain balances.'
    );
    const failedAnalysis = buildWholeFailedAnalysis({
      id: `${mode}-${nowMs}`,
      mode,
      presetId,
      address,
      timestampIso,
      failureReason: safeMessage,
    });
    onEvent?.({ type: 'error', message: safeMessage, analysis: failedAnalysis });
    return failedAnalysis;
  }

  const mergedBalances = mergeSolAndDuplicateMints(balanceResult.balances);

  if (mergedBalances.length === 0) {
    const emptyAnalysis: WalletAnalysis = {
      id: `${mode}-${nowMs}`,
      mode,
      presetId,
      label: mode === 'fixture' ? 'Empty Wallet' : 'Live Analysis',
      address,
      timestampIso,
      timestamp: formatUtcTimestamp(timestampIso),
      isIllustrative: mode === 'fixture',
      isStale: false,
      isEmpty: true,
      holdings: [],
      dust: { count: 0, totalReferenceUsd: 0, symbols: [], holdings: [] },
      outOfScope: balanceResult.outOfScope,
      coverageNote: '0 SPL, Token-2022, or native SOL balances found on-chain',
    };
    onEvent?.({ type: 'complete', analysis: emptyAnalysis });
    return emptyAnalysis;
  }

  onEvent?.({ type: 'stage', stage: 'prices' });

  const priceLookupMints = mergedBalances
    .map((b) => b.mintAddress)
    .filter((mint) => mint !== USDC_MINT);

  let priceMap: Map<string, TokenPricePoint>;
  try {
    priceMap =
      priceLookupMints.length > 0
        ? await queue.enqueue(
            (qSignal) => priceSource.getPrices(priceLookupMints, signal ?? qSignal),
            {
              cacheKey: `prices:${mode}:${presetId ?? 'live'}:${priceLookupMints.slice().sort().join(',')}`,
              bucket: 'prices',
              timeoutMs: 20_000,
            }
          )
        : new Map();
  } catch (err) {
    const safeMessage = redactAddressesForLog(
      err instanceof Error ? err.message : 'Unable to fetch token reference prices.'
    );
    const failedAnalysis = buildWholeFailedAnalysis({
      id: `${mode}-${nowMs}`,
      mode,
      presetId,
      address,
      timestampIso,
      failureReason: safeMessage,
    });
    onEvent?.({ type: 'error', message: safeMessage, analysis: failedAnalysis });
    return failedAnalysis;
  }

  const initialHoldings = buildInitialHoldings(
    mergedBalances,
    priceMap,
    quoteSource.name,
    timestampIso
  );

  // Partition dust (< $1) before quoting
  const { nonDust, dust } = groupDustHoldings(initialHoldings, config.dustThresholdUsd);

  // Sort non-dust holdings largest reference value first (unpriced sorted by token balance descending)
  nonDust.sort((a, b) => {
    const refDiff = (b.referenceUsd ?? -1) - (a.referenceUsd ?? -1);
    if (refDiff !== 0) return refDiff;
    return b.balance - a.balance;
  });

  onEvent?.({
    type: 'balances_loaded',
    totalHoldings: nonDust.length,
    dustCount: dust.count,
  });

  onEvent?.({ type: 'stage', stage: 'quotes' });

  // Identify priced quotable holdings (non-USDC, non-dust) in descending reference value order
  const quotableIndices: number[] = [];
  const unpricedCheckIndices: number[] = [];

  nonDust.forEach((h, idx) => {
    if (h.unitPriceUsd !== null && !h.noSwapNeeded) {
      quotableIndices.push(idx);
    } else if (
      h.unitPriceUsd === null &&
      !h.noSwapNeeded &&
      BigInt(h.rawAmount) > 0n &&
      unpricedCheckIndices.length < unpricedRouteCheckLimit
    ) {
      unpricedCheckIndices.push(idx);
    }
  });

  let resolved100Count = 0;

  // Phase A of quoting: 100% sell size FIRST, largest priced holdings first
  const succeeded100Indices: number[] = [];

  for (const idx of quotableIndices) {
    if (signal?.aborted) break;
    const h = nonDust[idx];
    const scaledRaw100 = scaleRawAmountBySellSize(h.rawAmount, 100);
    if (scaledRaw100 <= 0n) {
      nonDust[idx] = {
        ...h,
        quoteStatus: 'Unquoted',
        statusNote: 'Balance too small in base units to quote',
      };
      resolved100Count += 1;
      onEvent?.({
        type: 'holding_updated',
        holding: nonDust[idx],
        resolved100Count,
        quotableCount: quotableIndices.length,
      });
      continue;
    }

    try {
      const res = await enqueueQuote({
        queue,
        quoteSource,
        mode,
        presetId,
        mintAddress: h.mintAddress,
        rawAmount: scaledRaw100.toString(),
        decimals: h.decimals,
        sellSize: 100,
        signal,
      });

      const q100 = buildSizeQuoteFromRawUsdc({
        rawAmount: h.rawAmount,
        decimals: h.decimals,
        unitPriceUsd: h.unitPriceUsd!,
        sellSize: 100,
        outUsdcRawAmount: res.outUsdcRawAmount,
        routeSummary: res.routeSummary,
        poolCount: res.poolCount,
        priceImpactPct: res.priceImpactPct,
        fetchedAt: res.fetchedAt,
      });

      const quotesBySize: Partial<Record<SellSize, SizeQuote>> = { 100: q100 };
      const liq = deriveHoldingLiquidity(quotesBySize, config);

      nonDust[idx] = applyFreshnessToHolding(
        {
          ...h,
          quoteStatus: 'Quoted',
          quoteSource: res.quoteSource,
          quoteTimestamp: res.fetchedAt,
          poolDepthUsd: res.poolDepthUsd,
          liquidity: liq.liquidity,
          fragmented: liq.fragmented,
          quotesBySize,
        },
        nowMs,
        config.staleAfterMs
      );
      succeeded100Indices.push(idx);
    } catch (err) {
      nonDust[idx] = buildFailedQuoteHolding(h, err, timestampIso, 'Quote request failed');
    }

    resolved100Count += 1;
    onEvent?.({
      type: 'holding_updated',
      holding: nonDust[idx],
      resolved100Count,
      quotableCount: quotableIndices.length,
    });
  }

  if (signal?.aborted) {
    return buildSnapshot({
      mode,
      presetId,
      address,
      timestampIso,
      nonDust,
      dust,
      outOfScope: balanceResult.outOfScope,
      config,
      nowMs,
    });
  }

  const remainingSizeChecks = succeeded100Indices.length * OTHER_SIZES.length;
  const remainingUnpricedChecks = unpricedCheckIndices.length;
  const totalPendingAfter100 = remainingSizeChecks + remainingUnpricedChecks;

  // Report is immediately viewable after 100% quotes finish!
  if (totalPendingAfter100 > 0) {
    onEvent?.({
      type: 'report_ready',
      analysis: buildSnapshot({
        mode,
        presetId,
        address,
        timestampIso,
        nonDust,
        dust,
        outOfScope: balanceResult.outOfScope,
        config,
        nowMs,
      }),
      pendingChecks: totalPendingAfter100,
    });
  }

  let completedBackground = 0;

  // Phase B: Quote 25%, 50%, 75% independently for holdings that succeeded at 100%
  for (const sellSize of OTHER_SIZES) {
    for (const idx of succeeded100Indices) {
      if (signal?.aborted) break;
      const h = nonDust[idx];
      const scaledRaw = scaleRawAmountBySellSize(h.rawAmount, sellSize);
      if (scaledRaw <= 0n) {
        completedBackground += 1;
        continue;
      }

      try {
        const res = await enqueueQuote({
          queue,
          quoteSource,
          mode,
          presetId,
          mintAddress: h.mintAddress,
          rawAmount: scaledRaw.toString(),
          decimals: h.decimals,
          sellSize,
          signal,
        });

        const sq = buildSizeQuoteFromRawUsdc({
          rawAmount: h.rawAmount,
          decimals: h.decimals,
          unitPriceUsd: h.unitPriceUsd!,
          sellSize,
          outUsdcRawAmount: res.outUsdcRawAmount,
          routeSummary: res.routeSummary,
          poolCount: res.poolCount,
          priceImpactPct: res.priceImpactPct,
          fetchedAt: res.fetchedAt,
        });

        nonDust[idx] = {
          ...h,
          quotesBySize: {
            ...h.quotesBySize,
            [sellSize]: sq,
          },
        };
      } catch (err) {
        if (isFatalPipelineError(err, signal)) throw err;
        // Keep other sizes if one partial size fails
      }

      completedBackground += 1;
      onEvent?.({
        type: 'analysis_updated',
        analysis: buildSnapshot({
          mode,
          presetId,
          address,
          timestampIso,
          nonDust,
          dust,
          outOfScope: balanceResult.outOfScope,
          config,
          nowMs,
        }),
        pendingChecks: Math.max(0, totalPendingAfter100 - completedBackground),
      });
    }
  }

  // Phase C: Probe unpriced non-dust holdings at 100% on Jupiter to flag zero-liquidity (No route) coins
  for (const idx of unpricedCheckIndices) {
    if (signal?.aborted) break;
    const h = nonDust[idx];
    const scaledRaw100 = scaleRawAmountBySellSize(h.rawAmount, 100);
    if (scaledRaw100 > 0n) {
      try {
        const res = await enqueueQuote({
          queue,
          quoteSource,
          mode,
          presetId,
          mintAddress: h.mintAddress,
          rawAmount: scaledRaw100.toString(),
          decimals: h.decimals,
          sellSize: 100,
          signal,
        });

        const dexEstUsd = baseUnitsToDecimal(res.outUsdcRawAmount, 6)
          .toDecimalPlaces(2)
          .toNumber();

        nonDust[idx] = {
          ...h,
          quoteStatus: 'Unquoted',
          dexProceedsEstimateUsd: dexEstUsd,
          quoteSource: res.quoteSource,
          quoteTimestamp: res.fetchedAt,
          statusNote: `No verified price · DEX route exists (~${formatUsd(dexEstUsd)} USDC at 100%)`,
        };
      } catch (err) {
        if (isFatalPipelineError(err, signal)) throw err;
        const code = err instanceof ProviderError ? err.code : 'upstream_error';
        if (code === 'no_route') {
          nonDust[idx] = {
            ...h,
            quoteStatus: 'No route',
            liquidity: 'Severe',
            quoteSource: quoteSource.name,
            quoteTimestamp: timestampIso,
            statusNote: 'No verified price · Zero DEX liquidity (no route to USDC)',
          };
        }
      }
    }

    completedBackground += 1;
    onEvent?.({
      type: 'analysis_updated',
      analysis: buildSnapshot({
        mode,
        presetId,
        address,
        timestampIso,
        nonDust,
        dust,
        outOfScope: balanceResult.outOfScope,
        config,
        nowMs,
      }),
      pendingChecks: Math.max(0, totalPendingAfter100 - completedBackground),
    });
  }

  const finalAnalysis = buildSnapshot({
    mode,
    presetId,
    address,
    timestampIso,
    nonDust,
    dust,
    outOfScope: balanceResult.outOfScope,
    config,
    nowMs,
  });

  if (!signal?.aborted) {
    onEvent?.({ type: 'complete', analysis: finalAnalysis });
  }
  return finalAnalysis;
}

/**
 * Quote all 4 sell sizes independently for a single token retry.
 */
export async function retrySingleHolding(params: {
  mintAddress: string;
  rawAmount: string;
  decimals: number;
  symbol: string;
  name: string;
  unitPriceUsd: number | null;
  quoteSource: QuoteSource;
  queue: SharedRateLimitedQueue;
  mode: DataMode;
  presetId?: DatasetPresetId;
  config?: ValuationConfig;
  nowMs?: number;
  signal?: AbortSignal;
}): Promise<TokenHolding> {
  const {
    mintAddress,
    rawAmount,
    decimals,
    symbol,
    name,
    unitPriceUsd,
    quoteSource,
    queue,
    mode,
    presetId,
    config = DEFAULT_VALUATION_CONFIG,
    nowMs = Date.now(),
    signal,
  } = params;

  const timestampIso = new Date(nowMs).toISOString();
  const balance = baseUnitsToNumber(rawAmount, decimals);

  if (mintAddress === USDC_MINT) {
    return buildUsdcHolding({ rawAmount, decimals, timestampIso });
  }

  if (unitPriceUsd === null) {
    return {
      id: makeHoldingId(mintAddress, symbol),
      symbol,
      name,
      mintAddress,
      rawAmount,
      balance,
      decimals,
      unitPriceUsd: null,
      referenceUsd: null,
      liquidity: null,
      fragmented: false,
      quoteStatus: 'Unquoted',
      statusNote: 'Unpriced token — no reference price available',
      priceSource: 'None',
      quoteSource: 'Skipped',
      quoteTimestamp: timestampIso,
    };
  }

  const fullRef = computeReferenceUsd(rawAmount, decimals, unitPriceUsd)
    .toDecimalPlaces(2)
    .toNumber();

  const quotesBySize: Partial<Record<SellSize, SizeQuote>> = {};
  let latestSource = quoteSource.name;
  let latestPoolDepth: number | undefined;
  let latestTs = timestampIso;

  const orderedSizes: SellSize[] = [100, 25, 50, 75];
  for (const sellSize of orderedSizes) {
    const scaledRaw = scaleRawAmountBySellSize(rawAmount, sellSize);
    if (scaledRaw <= 0n) continue;

    try {
      const res = await enqueueQuote({
        queue,
        quoteSource,
        mode,
        presetId,
        mintAddress,
        rawAmount: scaledRaw.toString(),
        decimals,
        sellSize,
        signal,
        skipCache: true,
      });

      latestSource = res.quoteSource;
      latestPoolDepth = res.poolDepthUsd;
      latestTs = res.fetchedAt;

      quotesBySize[sellSize] = buildSizeQuoteFromRawUsdc({
        rawAmount,
        decimals,
        unitPriceUsd,
        sellSize,
        outUsdcRawAmount: res.outUsdcRawAmount,
        routeSummary: res.routeSummary,
        poolCount: res.poolCount,
        priceImpactPct: res.priceImpactPct,
        fetchedAt: res.fetchedAt,
      });
    } catch (err) {
      if (sellSize === 100) {
        return buildFailedQuoteHolding(
          {
            id: makeHoldingId(mintAddress, symbol),
            symbol,
            name,
            mintAddress,
            rawAmount,
            balance,
            decimals,
            unitPriceUsd,
            referenceUsd: fullRef,
            liquidity: null,
            quoteStatus: 'Failed',
            priceSource: 'Retained snapshot price',
            quoteSource: quoteSource.name,
            quoteTimestamp: timestampIso,
          },
          err,
          timestampIso,
          'Retry failed'
        );
      }
    }
  }

  const liq = deriveHoldingLiquidity(quotesBySize, config);
  return {
    id: makeHoldingId(mintAddress, symbol),
    symbol,
    name,
    mintAddress,
    rawAmount,
    balance,
    decimals,
    unitPriceUsd,
    referenceUsd: fullRef,
    liquidity: liq.liquidity,
    fragmented: liq.fragmented,
    quoteStatus: 'Quoted',
    statusNote: 'Recovered after retry',
    priceSource: 'Retained snapshot price',
    quoteSource: latestSource,
    quoteTimestamp: latestTs,
    poolDepthUsd: latestPoolDepth,
    quotesBySize,
  };
}
