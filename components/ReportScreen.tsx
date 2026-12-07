'use client';

import React, { useMemo, useState } from 'react';
import {
  Copy,
  Check,
  RefreshCw,
  AlertOctagon,
  ArrowUpRight,
  Wallet,
  HelpCircle,
  Coins,
} from 'lucide-react';
import { truncateAddress } from '@/core/address';
import {
  formatSignedGapPct,
  formatSignedGapUsd,
  formatTokenAmount,
  formatUsd,
  getSellSizeExplanation,
} from '@/core/format';
import { formatAgeLabel } from '@/core/freshness';
import type { ComputedTotals, SellSize, TokenHolding, WalletAnalysis } from '@/core/types';
import { SELL_SIZES } from '@/core/types';
import { computeTotals } from '@/core/valuation';
import {
  LiquidityBadge,
  PartialFailureBanner,
  QuoteStatusBadge,
  StaleBanner,
  TermTooltip,
} from './StatusBadges';
import { ValueToProceedsBar } from './ValueToProceedsBar';
import { SellSizeControl } from './SellSizeControl';
import { TokenCoinIcon } from './TokenCoinIcon';
import { useCopyFeedback } from './useCopyFeedback';

const COPY_FEEDBACK_MS = 1600;
const MAX_VISIBLE_NO_ROUTE = 6;

interface ReportScreenProps {
  analysis: WalletAnalysis;
  sellSize: SellSize;
  onChangeSellSize: (size: SellSize) => void;
  onRefresh: () => void;
  onRetryFailedToken: (holding: TokenHolding) => void;
  onRetryAllFailedTokens?: () => void;
  onRetryWholeAnalysis: () => void;
  onInspectToken: (holding: TokenHolding) => void;
  onBackToSearch: () => void;
  onNavigateHoldings: () => void;
  onNavigateScenarios: () => void;
  retryingTokenId?: string | null;
  pendingChecks?: number;
}

export const ReportScreen: React.FC<ReportScreenProps> = ({
  analysis,
  sellSize,
  onChangeSellSize,
  onRefresh,
  onRetryFailedToken,
  onRetryAllFailedTokens,
  onRetryWholeAnalysis,
  onInspectToken,
  onBackToSearch,
  onNavigateHoldings,
  onNavigateScenarios,
  retryingTokenId,
  pendingChecks = 0,
}) => {
  const [selectedGapTokenId, setSelectedGapTokenId] = useState<string | null>(null);
  const { copiedValue: copiedAddr, copy: copyWithFeedback } =
    useCopyFeedback<boolean>(COPY_FEEDBACK_MS);

  const { totalsBySize, sizeGapLabels } = useMemo(() => {
    const bySize = {} as Record<SellSize, ComputedTotals>;
    const labels: Partial<Record<SellSize, string>> = {};
    for (const sz of SELL_SIZES) {
      const t = computeTotals(analysis.holdings, sz, analysis.dust);
      bySize[sz] = t;
      labels[sz] = formatSignedGapUsd(t.executionGapUsd);
    }
    return { totalsBySize: bySize, sizeGapLabels: labels };
  }, [analysis.holdings, analysis.dust]);

  const ageLabel = formatAgeLabel(analysis.timestampIso);

  const handleCopyAddress = () => {
    void copyWithFeedback(analysis.address, true);
  };

  if (analysis.wholeFailed) {
    return (
      <div className="mx-auto max-w-[780px] px-4 py-10 sm:px-6">
        <div
          role="alert"
          className="rounded-[22px] border border-[#fecdd3] bg-white p-6 shadow-[0_8px_28px_rgba(17,17,17,0.05)] sm:p-8"
        >
          <div className="flex items-start gap-3">
            <AlertOctagon
              className="mt-0.5 h-6 w-6 shrink-0 text-[#be123c]"
              aria-hidden="true"
            />
            <div className="space-y-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#be123c]">
                  Analysis failed
                </p>
                <h1 className="mt-1 text-2xl font-semibold tracking-[-0.025em] text-[#111111]">
                  Unable to retrieve wallet balances or quotes
                </h1>
              </div>
              <p className="text-sm leading-relaxed text-[#52525b]">
                {analysis.failureReason ??
                  'Upstream RPC or DEX quote requests failed.'}
              </p>
              <p className="font-mono-tabular text-xs text-[#71717a]">
                Wallet: {truncateAddress(analysis.address, 6, 6)}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onRetryWholeAnalysis}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#111111] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#27272a]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry analysis</span>
                </button>
                <button
                  type="button"
                  onClick={onBackToSearch}
                  className="rounded-full border border-black/15 bg-white px-5 py-2.5 text-xs font-semibold text-[#111111] hover:border-[#111111]"
                >
                  Search another address
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (analysis.isEmpty || (analysis.holdings.length === 0 && analysis.dust.count === 0)) {
    return (
      <div className="mx-auto max-w-[780px] px-4 py-10 sm:px-6">
        <div className="rounded-[22px] border border-black/9 bg-white p-6 shadow-[0_8px_28px_rgba(17,17,17,0.05)] sm:p-8">
          <div className="flex items-start gap-3">
            <Wallet className="mt-0.5 h-6 w-6 shrink-0 text-[#52525b]" aria-hidden="true" />
            <div className="space-y-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#71717a]">
                  Empty wallet
                </p>
                <h1 className="mt-1 text-2xl font-semibold tracking-[-0.025em] text-[#111111]">
                  No SOL or SPL token balances found
                </h1>
              </div>
              <p className="text-sm leading-relaxed text-[#52525b]">
                Zero active native SOL, SPL, or Token-2022 balances were returned for{' '}
                <span className="font-mono-tabular font-medium text-[#111111]">
                  {truncateAddress(analysis.address, 6, 6)}
                </span>
                .
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onRefresh}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/15 bg-white px-5 py-2 text-xs font-semibold text-[#111111] hover:border-[#111111]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Re-check address</span>
                </button>
                <button
                  type="button"
                  onClick={onBackToSearch}
                  className="rounded-full bg-[#111111] px-5 py-2 text-xs font-semibold text-white hover:bg-[#27272a]"
                >
                  Search another address
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const totals: ComputedTotals = totalsBySize[sellSize];
  const explanation = getSellSizeExplanation(totals, analysis.holdings);

  const failedHoldings = analysis.holdings.filter((h) => h.quoteStatus === 'Failed');
  const noRouteHoldings = analysis.holdings.filter((h) => h.quoteStatus === 'No route');
  const unquotedHoldings = analysis.holdings.filter((h) => h.quoteStatus === 'Unquoted');
  const unquotedWithDexCount = unquotedHoldings.filter(
    (h) => h.dexProceedsEstimateUsd !== undefined
  ).length;

  const riskyQuotedHoldings = analysis.holdings
    .filter(
      (h) =>
        (h.quoteStatus === 'Quoted' || h.quoteStatus === 'Stale') &&
        h.quotesBySize?.[sellSize] &&
        (h.liquidity === 'Severe' ||
          h.liquidity === 'Thin' ||
          h.quotesBySize[sellSize]!.gapPct >= 1 ||
          h.quotesBySize[sellSize]!.gapUsd < 0)
    )
    .sort(
      (a, b) =>
        (b.quotesBySize?.[sellSize]?.gapUsd ?? 0) - (a.quotesBySize?.[sellSize]?.gapUsd ?? 0)
    );

  const visibleNoRoute = noRouteHoldings.slice(0, MAX_VISIBLE_NO_ROUTE);
  const extraNoRouteCount = Math.max(0, noRouteHoldings.length - visibleNoRoute.length);
  const isNegativeGap = totals.executionGapUsd < 0;

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 sm:py-8">
      {/* Contextual State Alerts */}
      {(analysis.isIllustrative || analysis.isStale || failedHoldings.length > 0) && (
        <div className="mb-5 space-y-2.5">
          {analysis.isIllustrative && (
            <div
              role="status"
              className="rounded-xl border border-[#fde68a] bg-[#fffbeb] px-4 py-3 text-xs leading-relaxed text-[#92400e]"
            >
              <strong className="font-semibold">Sample fixture data:</strong> Live API keys
              (<code className="font-mono-tabular">HELIUS_API_KEY</code>,{' '}
              <code className="font-mono-tabular">COINGECKO_PRO_API_KEY</code>,{' '}
              <code className="font-mono-tabular">JUPITER_API_KEY</code>) are not configured on this
              server, so the tokens below are simulated demo holdings rather than real on-chain
              balances for this wallet address.
            </div>
          )}
          {analysis.isStale && <StaleBanner ageLabel={ageLabel} onRefresh={onRefresh} />}
          {failedHoldings.length > 0 && (
            <PartialFailureBanner
              failedSymbols={failedHoldings.map((h) => h.symbol)}
              retrying={Boolean(retryingTokenId)}
              onRetryAll={() => {
                if (onRetryAllFailedTokens) {
                  onRetryAllFailedTokens();
                } else if (failedHoldings[0]) {
                  onRetryFailedToken(failedHoldings[0]);
                }
              }}
            />
          )}
        </div>
      )}

      <article className="divide-y divide-black/8 overflow-hidden rounded-[22px] border border-black/9 bg-white shadow-[0_28px_72px_rgba(17,17,17,0.09),0_4px_16px_rgba(17,17,17,0.04)]">
        {/* A. Snapshot Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#fafaf9] px-5 py-4 sm:px-8">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono-tabular text-sm font-semibold text-[#111111]">
              {truncateAddress(analysis.address, 6, 6)}
            </span>
            <button
              type="button"
              onClick={handleCopyAddress}
              aria-label="Copy full Solana wallet address"
              className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-xs font-medium text-[#52525b] hover:border-[#111111] hover:text-[#111111]"
            >
              {copiedAddr ? (
                <>
                  <Check className="h-3 w-3 text-[#047857]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
            <span className="text-xs text-[#d4d4d8]" aria-hidden="true">
              |
            </span>
            <span className="font-mono-tabular text-xs text-[#71717a]">{analysis.timestamp}</span>
            {analysis.isStale ? (
              <QuoteStatusBadge status="Stale" compact />
            ) : failedHoldings.length > 0 ? (
              <QuoteStatusBadge status="Failed" compact />
            ) : (
              <QuoteStatusBadge status="Quoted" compact />
            )}
            {analysis.isIllustrative && (
              <span className="rounded-full border border-black/10 bg-[#f5f5f4] px-2.5 py-0.5 text-[11px] font-semibold text-[#52525b]">
                Sample data
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {pendingChecks > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 py-1 text-xs font-medium text-[#52525b]">
                <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                <span>Checking sizes &amp; routes ({pendingChecks})</span>
              </span>
            )}
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/12 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#111111] hover:border-[#111111]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* B. Primary Values */}
        <div className="grid grid-cols-1 gap-6 px-5 py-7 md:grid-cols-2 md:gap-10 sm:px-8">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-[#71717a]">
              <span>Quoted reference value ({sellSize}%)</span>
              <TermTooltip termKey="referenceValue" />
            </div>
            <p className="font-mono-tabular mt-2 text-[clamp(1.75rem,3.6vw,3.125rem)] leading-tight font-bold tracking-[-0.025em] break-words [overflow-wrap:anywhere] text-[#111111]">
              {formatUsd(totals.quotedReferenceUsd)}
            </p>
            <p className="mt-2.5 text-xs text-[#71717a]">
              {totals.excludedTotalUsd > 0 ? (
                <>
                  Wallet total (100%):{' '}
                  <span className="font-mono-tabular font-semibold text-[#111111]">
                    {formatUsd(totals.walletTotalUsd)}
                  </span>{' '}
                  · Excluded:{' '}
                  <span className="font-mono-tabular font-semibold text-[#111111]">
                    {formatUsd(totals.excludedTotalUsd)}
                  </span>
                </>
              ) : (
                <>
                  {totals.quotedCount} quoted {totals.quotedCount === 1 ? 'holding' : 'holdings'} at{' '}
                  {sellSize}% size.
                </>
              )}
            </p>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-[#047857]">
              <span>Estimated sell proceeds</span>
              <TermTooltip termKey="estimatedProceeds" />
            </div>
            <p className="font-mono-tabular mt-2 text-[clamp(1.75rem,3.6vw,3.125rem)] leading-tight font-bold tracking-[-0.025em] break-words [overflow-wrap:anywhere] text-[#047857]">
              {formatUsd(totals.estimatedProceedsUsd)}
            </p>
            <p className="mt-2.5 text-xs text-[#71717a]">
              Simulated USDC via Jupiter routes · Estimates only; fees excluded.
            </p>
          </div>
        </div>

        {/* C. Execution Gap & Visual Comparison */}
        <div className="space-y-4 px-5 py-7 sm:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-[#71717a]">
                <span>Execution gap</span>
                <TermTooltip termKey="executionGap" />
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-3">
                <span
                  className={`font-mono-tabular text-2xl font-bold tracking-[-0.025em] sm:text-3xl ${
                    isNegativeGap ? 'text-[#047857]' : 'text-[#b45309]'
                  }`}
                >
                  {formatSignedGapUsd(totals.executionGapUsd)}
                </span>
                <span
                  className={`inline-flex items-center rounded-md border px-2.5 py-0.5 font-mono-tabular text-xs font-bold ${
                    isNegativeGap
                      ? 'border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]'
                      : 'border-[#fde68a] bg-[#fffbeb] text-[#b45309]'
                  }`}
                >
                  {isNegativeGap
                    ? `${Math.abs(totals.executionGapPct).toFixed(1)}% above reference`
                    : `${totals.executionGapPct.toFixed(1)}% below reference`}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onNavigateHoldings}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#111111] underline decoration-black/20 underline-offset-4 hover:decoration-[#111111]"
            >
              <span>Inspect all {analysis.holdings.length + analysis.dust.count} holdings</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <ValueToProceedsBar
            totals={totals}
            selectedTokenId={selectedGapTokenId}
            onSelectToken={setSelectedGapTokenId}
            onInspectToken={onInspectToken}
            variant="tall"
          />
        </div>

        {/* D. Sell Size Control */}
        <div className="space-y-4 px-5 py-6 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#71717a]">
              Sell size
            </h2>

            <button
              type="button"
              onClick={onNavigateScenarios}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#111111] underline decoration-black/20 underline-offset-4 hover:decoration-[#111111]"
            >
              <span>Compare all sizes</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <SellSizeControl value={sellSize} onChange={onChangeSellSize} sizeGaps={sizeGapLabels} />

          <p className="rounded-[14px] border border-black/8 bg-[#fafaf9] px-4 py-3 text-sm leading-relaxed text-[#111111]">
            {explanation}
          </p>
        </div>

        {/* E. Liquidity Risks, Zero-Liquidity Coins & Grouped Summary */}
        <div className="space-y-4 px-5 py-6 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#71717a]">
              Liquidity risks &amp; zero-liquidity assets
            </h2>
          </div>

          <div className="divide-y divide-black/8 overflow-hidden rounded-2xl border border-black/8 bg-white">
            {riskyQuotedHoldings.map((h) => {
              const q = h.quotesBySize![sellSize]!;
              const isNeg = q.gapUsd < 0;
              return (
                <div
                  key={h.id}
                  className="group flex flex-col items-start justify-between gap-2.5 px-4 py-3.5 transition-colors hover:bg-[#fafaf9] sm:flex-row sm:items-center sm:gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onInspectToken(h)}
                    className="flex w-full min-w-0 flex-1 items-start gap-3 text-left"
                  >
                    <TokenCoinIcon
                      symbol={h.symbol}
                      mintAddress={h.mintAddress}
                      logoUrl={h.logoUrl}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="max-w-[140px] truncate text-sm font-bold text-[#111111]">
                          {h.symbol}
                        </span>
                        <span className="max-w-[200px] truncate text-xs text-[#71717a]">
                          {h.name}
                        </span>
                        <LiquidityBadge tier={h.liquidity} fragmented={h.fragmented} compact />
                      </div>
                      <p className="mt-1 truncate text-xs text-[#52525b]">
                        {h.statusNote ?? q.routeSummary}
                      </p>
                    </div>
                  </button>

                  <div className="flex w-full items-center justify-between gap-3 text-left font-mono-tabular sm:w-auto sm:justify-end sm:text-right">
                    <div className="min-w-0">
                      <span
                        className={`block text-xs font-semibold break-words [overflow-wrap:anywhere] ${
                          isNeg ? 'text-[#047857]' : 'text-[#b45309]'
                        }`}
                      >
                        {formatSignedGapUsd(q.gapUsd)} ({formatSignedGapPct(q.gapPct)})
                      </span>
                      <span className="block text-[11px] break-words [overflow-wrap:anywhere] text-[#71717a]">
                        {formatUsd(q.proceedsUsd)} / {formatUsd(q.referenceUsd)}
                      </span>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-[#71717a]" aria-hidden="true" />
                  </div>
                </div>
              );
            })}

            {/* No route (Zero liquidity) holdings */}
            {visibleNoRoute.map((h) => (
              <div
                key={h.id}
                className="group flex flex-col items-start justify-between gap-2.5 bg-[#fff1f2]/35 px-4 py-3.5 transition-colors hover:bg-[#fff1f2]/55 sm:flex-row sm:items-center sm:gap-3"
              >
                <button
                  type="button"
                  onClick={() => onInspectToken(h)}
                  className="flex w-full min-w-0 flex-1 items-start gap-3 text-left"
                >
                  <TokenCoinIcon
                    symbol={h.symbol}
                    mintAddress={h.mintAddress}
                    logoUrl={h.logoUrl}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="max-w-[140px] truncate text-sm font-bold text-[#111111]">
                        {h.symbol}
                      </span>
                      <span className="max-w-[200px] truncate text-xs text-[#71717a]">
                        {h.name}
                      </span>
                      <QuoteStatusBadge status="No route" compact />
                      <span className="rounded-full border border-[#fecdd3] bg-[#fff1f2] px-2 py-0.5 text-[11px] font-semibold text-[#be123c]">
                        Zero liquidity
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#52525b]">
                      No DEX route to USDC — no route does not always mean unsellable.
                    </p>
                  </div>
                </button>

                <div className="w-full pl-11 text-left font-mono-tabular sm:w-auto sm:max-w-[240px] sm:pl-0 sm:text-right">
                  <span className="block text-xs font-semibold break-words [overflow-wrap:anywhere] text-[#111111]">
                    {h.referenceUsd !== null ? `${formatUsd(h.referenceUsd)} ref` : 'Unpriced'}
                  </span>
                  <span className="block text-[11px] break-words [overflow-wrap:anywhere] text-[#71717a]">
                    {formatTokenAmount(h.balance)} {h.symbol}
                  </span>
                </div>
              </div>
            ))}

            {extraNoRouteCount > 0 && (
              <div className="flex items-center justify-between bg-[#fff1f2]/25 px-4 py-3 text-xs">
                <span className="text-[#52525b]">
                  +{extraNoRouteCount} more zero-liquidity (No route) tokens
                </span>
                <button
                  type="button"
                  onClick={onNavigateHoldings}
                  className="font-semibold text-[#111111] underline"
                >
                  View in Holdings
                </button>
              </div>
            )}

            {/* Failed holdings */}
            {failedHoldings.map((h) => {
              const isRetrying = retryingTokenId === h.id;
              return (
                <div
                  key={h.id}
                  className="group flex flex-wrap items-center justify-between gap-3 bg-[#fff1f2]/35 px-4 py-3.5"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <TokenCoinIcon
                      symbol={h.symbol}
                      mintAddress={h.mintAddress}
                      logoUrl={h.logoUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="max-w-[120px] truncate text-sm font-bold text-[#111111]">
                          {h.symbol}
                        </span>
                        <QuoteStatusBadge status="Failed" compact />
                      </div>
                      <p className="mt-1 text-xs text-[#52525b]">
                        {h.statusNote ?? 'Quote timed out or hit rate limit.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-mono-tabular text-xs font-semibold text-[#111111]">
                      {h.referenceUsd !== null ? `${formatUsd(h.referenceUsd)} ref` : '—'}
                    </span>
                    <button
                      type="button"
                      disabled={isRetrying}
                      onClick={() => onRetryFailedToken(h)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#fecdd3] bg-white px-3 py-1 text-xs font-semibold text-[#be123c] hover:border-[#be123c] disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${isRetrying ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{isRetrying ? 'Retrying…' : 'Retry'}</span>
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Compact grouped Unpriced summary row */}
            {unquotedHoldings.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#fafaf9] px-4 py-3.5">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <HelpCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#71717a]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#111111]">
                        {unquotedHoldings.length} unpriced{' '}
                        {unquotedHoldings.length === 1 ? 'token' : 'tokens'}
                      </span>
                      <QuoteStatusBadge status="Unquoted" compact />
                    </div>
                    <p className="mt-1 text-xs text-[#52525b]">
                      Excluded from spot reference &amp; gap totals
                      {unquotedWithDexCount > 0
                        ? ` · ${unquotedWithDexCount} have active DEX routes`
                        : ''}
                      .
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onNavigateHoldings}
                  className="text-xs font-semibold text-[#111111] underline"
                >
                  Inspect in Holdings
                </button>
              </div>
            )}

            {/* Grouped Dust (< $1) row */}
            {analysis.dust.count > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#fafaf9] px-4 py-3.5">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <Coins className="mt-0.5 h-4 w-4 shrink-0 text-[#71717a]" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#111111]">
                        {analysis.dust.count} dust{' '}
                        {analysis.dust.count === 1 ? 'holding' : 'holdings'} (&lt; $1)
                      </span>
                      <QuoteStatusBadge status="Unquoted" compact />
                    </div>
                    <p className="mt-1 truncate text-xs text-[#52525b]">
                      Grouped and not quoted ({analysis.dust.symbols.slice(0, 6).join(', ')}
                      {analysis.dust.symbols.length > 6 ? '…' : ''})
                    </p>
                  </div>
                </div>
                <span className="font-mono-tabular text-xs font-semibold text-[#111111]">
                  {formatUsd(analysis.dust.totalReferenceUsd)} ref
                </span>
              </div>
            )}
          </div>
        </div>

        {/* F. Evidence & Scope */}
        <div className="space-y-3 px-5 py-6 sm:px-8">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#71717a]">
            Evidence &amp; scope
          </h2>
          <dl className="grid grid-cols-1 gap-4 rounded-2xl border border-black/8 bg-[#f5f5f4] p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="font-semibold text-[#111111]">Coverage</dt>
              <dd className="mt-1 leading-relaxed text-[#52525b]">{analysis.coverageNote}</dd>
            </div>

            <div>
              <dt className="font-semibold text-[#111111]">Sources</dt>
              <dd className="mt-1 leading-relaxed text-[#52525b]">
                {analysis.mode === 'live'
                  ? 'Helius DAS · CoinGecko Pro · Jupiter Swap v2'
                  : 'Sample fixture data (live APIs not used)'}
              </dd>
            </div>

            <div>
              <dt className="font-semibold text-[#111111]">Freshness</dt>
              <dd className="font-mono-tabular mt-1 leading-relaxed text-[#52525b]">
                {analysis.timestamp} ({ageLabel})
              </dd>
            </div>

            <div>
              <dt className="font-semibold text-[#111111]">Limitations</dt>
              <dd className="mt-1 leading-relaxed text-[#52525b]">
                Estimates only; fees excluded; tokens quoted separately; no route does not always
                mean unsellable. {analysis.outOfScope.note}
              </dd>
            </div>
          </dl>
        </div>
      </article>
    </div>
  );
};
