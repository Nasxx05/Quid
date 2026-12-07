'use client';

import React, { useEffect, useRef } from 'react';
import {
  X,
  Copy,
  Check,
  Route,
  Database,
  Clock,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { truncateAddress } from '@/core/address';
import {
  formatSignedGapPct,
  formatSignedGapUsd,
  formatTokenAmount,
  formatUsd,
  formatUtcTimestamp,
} from '@/core/format';
import { SELL_SIZES, type SellSize, type TokenHolding } from '@/core/types';
import { LiquidityBadge, QuoteStatusBadge } from './StatusBadges';
import { TokenCoinIcon } from './TokenCoinIcon';
import { useCopyFeedback } from './useCopyFeedback';

interface TokenDetailPanelProps {
  holding: TokenHolding | null;
  activeSellSize: SellSize;
  onClose: () => void;
  onRetryToken?: (holding: TokenHolding) => void;
  retryingTokenId?: string | null;
}

export const TokenDetailPanel: React.FC<TokenDetailPanelProps> = ({
  holding,
  activeSellSize,
  onClose,
  onRetryToken,
  retryingTokenId,
}) => {
  const { copiedValue: copied, copy: copyWithFeedback } = useCopyFeedback<boolean>(1600);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!holding) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prevFocused?.focus?.();
    };
  }, [holding, onClose]);

  if (!holding) return null;

  const activeQuote = holding.quotesBySize?.[activeSellSize];
  const isRetrying = retryingTokenId === holding.id;

  const handleCopyMint = () => {
    void copyWithFeedback(holding.mintAddress, true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#111111]/25 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="token-panel-title"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-black/10 bg-white shadow-[0_28px_72px_rgba(17,17,17,0.16)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-black/8 bg-[#fafaf9] px-5 py-4 sm:px-6 sm:py-5">
          <div className="flex min-w-0 items-start gap-3">
            <TokenCoinIcon
              symbol={holding.symbol}
              mintAddress={holding.mintAddress}
              logoUrl={holding.logoUrl}
              size="lg"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="token-panel-title"
                  className="truncate text-xl font-bold tracking-[-0.025em] text-[#111111]"
                >
                  {holding.symbol}
                </h2>
                <span className="truncate text-sm font-medium text-[#71717a]">
                  {holding.name}
                </span>
                {holding.mergedWrappedSol && (
                  <span className="rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">
                    SOL + wSOL merged
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="font-mono-tabular text-xs text-[#71717a]">
                  {truncateAddress(holding.mintAddress, 6, 6)}
                </span>
                <button
                  type="button"
                  onClick={handleCopyMint}
                  className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#52525b] hover:border-[#111111] hover:text-[#111111]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-[#047857]" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>Copy mint</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close token details"
            className="rounded-full border border-black/10 bg-white p-1.5 text-[#52525b] hover:border-[#111111] hover:text-[#111111]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Status strip */}
          <div className="flex flex-wrap items-center gap-2">
            <QuoteStatusBadge status={holding.quoteStatus} />
            <LiquidityBadge tier={holding.liquidity} fragmented={holding.fragmented} />
          </div>

          {/* Special warnings for No route / Failed / Unquoted */}
          {holding.quoteStatus === 'No route' && (
            <div className="rounded-2xl border border-[#fecdd3] bg-[#fff1f2] p-4 text-sm">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#be123c]" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-[#be123c]">No DEX liquidity route found</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#52525b]">
                    Jupiter returned zero executable swap paths to USDC. Excluded from the
                    portfolio execution gap. <strong>No route does not always mean unsellable</strong>{' '}
                    (e.g., OTC desks, centralized venues, or direct peer-to-peer).
                  </p>
                </div>
              </div>
            </div>
          )}

          {holding.quoteStatus === 'Failed' && (
            <div className="rounded-2xl border border-[#fecdd3] bg-[#fff1f2] p-4 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#be123c]">Quote request failed</p>
                  <p className="mt-1 text-xs text-[#52525b]">
                    {holding.statusNote ?? 'Upstream quote aggregator timed out or rate-limited.'}
                  </p>
                </div>
                {onRetryToken && (
                  <button
                    type="button"
                    disabled={isRetrying}
                    onClick={() => onRetryToken(holding)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#fecdd3] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#be123c] hover:border-[#be123c] disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isRetrying ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{isRetrying ? 'Retrying…' : 'Retry'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {holding.quoteStatus === 'Unquoted' && (
            <div className="rounded-2xl border border-black/10 bg-[#f5f5f4] p-4 text-sm">
              <p className="font-semibold text-[#111111]">
                {holding.isDust ? 'Grouped dust holding (< $1)' : 'No verified price'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#52525b]">
                {holding.isDust
                  ? 'Holdings under $1 reference value are grouped as dust and not quoted to avoid noise and wasted aggregator capacity.'
                  : holding.dexProceedsEstimateUsd !== undefined
                    ? `Checked CoinGecko spot, CoinGecko on-chain, and Jupiter Price v3 — no verified price was found, so this token is excluded from reference and gap totals. A 100% DEX route exists (~${formatUsd(holding.dexProceedsEstimateUsd)} USDC).`
                    : 'Checked CoinGecko spot, CoinGecko on-chain, and Jupiter Price v3 — this token does not have a verified market price, so it is excluded from reference value and execution gap totals.'}
              </p>
            </div>
          )}

          {/* Core Figures */}
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-black/8 bg-[#fafaf9] p-4 sm:grid-cols-2">
            <div className="min-w-0">
              <span className="block text-xs text-[#71717a]">Wallet balance</span>
              <span className="mt-1 block font-mono-tabular text-base font-semibold break-words [overflow-wrap:anywhere] text-[#111111]">
                {formatTokenAmount(holding.balance)} {holding.symbol}
              </span>
              <span className="mt-0.5 block font-mono-tabular text-xs break-words [overflow-wrap:anywhere] text-[#71717a]">
                Unit:{' '}
                {holding.unitPriceUsd !== null ? formatUsd(holding.unitPriceUsd) : 'No verified price'}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-xs text-[#71717a]">Full reference value</span>
              <span className="mt-1 block font-mono-tabular text-base font-semibold break-words [overflow-wrap:anywhere] text-[#111111]">
                {holding.referenceUsd !== null ? formatUsd(holding.referenceUsd) : 'No verified price'}
              </span>
              <span className="mt-0.5 block font-mono-tabular text-xs break-words [overflow-wrap:anywhere] text-[#71717a]">
                {holding.poolDepthUsd !== undefined
                  ? `Est. pool depth: ${holding.poolDepthUsd > 0 ? formatUsd(holding.poolDepthUsd, false) : '$0'}`
                  : `Base units: ${holding.rawAmount}`}
              </span>
            </div>
          </div>

          {/* Route & Provenance */}
          <div className="space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#71717a]">
              Route &amp; Provenance
            </h3>
            <dl className="divide-y divide-black/8 rounded-2xl border border-black/8">
              <div className="flex items-start gap-3 p-3.5">
                <Route className="mt-0.5 h-4 w-4 shrink-0 text-[#71717a]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <dt className="text-xs text-[#71717a]">
                    Simulated route ({activeSellSize}% size)
                  </dt>
                  <dd className="mt-0.5 text-sm font-medium text-[#111111]">
                    {activeQuote
                      ? activeQuote.routeSummary
                      : holding.statusNote ?? 'No simulated route available'}
                  </dd>
                  {activeQuote && activeQuote.poolCount > 0 && (
                    <dd className="mt-1 font-mono-tabular text-xs text-[#71717a]">
                      Pools traversed: {activeQuote.poolCount}{' '}
                      {activeQuote.poolCount >= 3 ? '(Fragmented)' : ''}
                    </dd>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-3 p-3.5">
                <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#71717a]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <dt className="text-xs text-[#71717a]">Price &amp; quote sources</dt>
                  <dd className="mt-0.5 text-sm text-[#111111]">
                    {holding.priceSource} · {holding.quoteSource}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#71717a]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <dt className="text-xs text-[#71717a]">Quote timestamp</dt>
                  <dd className="mt-0.5 font-mono-tabular text-xs text-[#111111]">
                    {formatUtcTimestamp(holding.quoteTimestamp)}
                  </dd>
                </div>
              </div>
            </dl>
          </div>

          {/* Size-by-size exit impact */}
          {holding.quotesBySize && (
            <div className="space-y-3">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#71717a]">
                Exit impact by sell size (quoted separately)
              </h3>
              <div className="overflow-x-auto rounded-2xl border border-black/8">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-black/8 bg-[#f5f5f4] text-[#71717a]">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Size</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Reference</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Proceeds</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Gap</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/8 font-mono-tabular">
                    {SELL_SIZES.map((sz) => {
                      const q = holding.quotesBySize?.[sz];
                      if (!q) return null;
                      const isCurrent = sz === activeSellSize;
                      const isNeg = q.gapUsd < 0;
                      return (
                        <tr
                          key={sz}
                          className={isCurrent ? 'bg-[#fafaf9] font-semibold' : 'bg-white'}
                        >
                          <td className="px-3 py-2.5 text-[#111111]">
                            {sz}%{' '}
                            {isCurrent && (
                              <span className="text-[10px] text-[#71717a]">(active)</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right text-[#52525b]">
                            {formatUsd(q.referenceUsd)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-[#047857]">
                            {formatUsd(q.proceedsUsd)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right ${
                              isNeg
                                ? 'text-[#047857]'
                                : q.gapUsd > 0
                                  ? 'text-[#b45309]'
                                  : 'text-[#047857]'
                            }`}
                          >
                            {q.gapUsd !== 0
                              ? `${formatSignedGapUsd(q.gapUsd)} (${formatSignedGapPct(q.gapPct)})`
                              : '$0.00'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Read-only notice */}
          <p className="border-t border-black/8 pt-4 text-xs leading-relaxed text-[#71717a]">
            Quotes are read-only execution estimates, not guaranteed proceeds. Solana network fees
            and priority fees are not included. Each token and sell size is quoted separately.
          </p>
        </div>
      </div>
    </div>
  );
};
