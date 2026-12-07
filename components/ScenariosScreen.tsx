'use client';

import React, { useMemo } from 'react';
import { ArrowUpRight, AlertTriangle, Ban, HelpCircle, Coins } from 'lucide-react';
import {
  formatSignedGapPct,
  formatSignedGapUsd,
  formatUsd,
  getSellSizeExplanation,
} from '@/core/format';
import { SELL_SIZES, type SellSize, type TokenHolding, type WalletAnalysis } from '@/core/types';
import { computeTotals } from '@/core/valuation';
import { LiquidityBadge, QuoteStatusBadge } from './StatusBadges';
import { TokenCoinIcon } from './TokenCoinIcon';

interface ScenariosScreenProps {
  analysis: WalletAnalysis;
  activeSellSize: SellSize;
  onSelectSellSize: (size: SellSize) => void;
  onInspectToken: (holding: TokenHolding) => void;
  onOpenReportAtSize: (size: SellSize) => void;
}

export const ScenariosScreen: React.FC<ScenariosScreenProps> = ({
  analysis,
  activeSellSize,
  onSelectSellSize,
  onInspectToken,
  onOpenReportAtSize,
}) => {
  const holdings = analysis.holdings;
  const { scenarios, quotedHoldings, excludedHoldings } = useMemo(() => {
    const nextScenarios = SELL_SIZES.map((sz) => ({
      size: sz,
      totals: computeTotals(holdings, sz, analysis.dust),
    }));
    const nextQuoted = holdings.filter(
      (h) => h.quoteStatus === 'Quoted' || h.quoteStatus === 'Stale'
    );
    const nextExcluded = holdings.filter(
      (h) => h.quoteStatus !== 'Quoted' && h.quoteStatus !== 'Stale'
    );
    return {
      scenarios: nextScenarios,
      quotedHoldings: nextQuoted,
      excludedHoldings: nextExcluded,
    };
  }, [holdings, analysis.dust]);

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.025em] text-[#111111] sm:text-2xl">
            Exit size scenarios (25% – 100%)
          </h1>
          <p className="mt-1 text-xs text-[#71717a]">
            Compare how simulated USDC proceeds and execution gap change as each trade size is
            quoted separately against pool depth.
          </p>
        </div>
      </div>

      {/* 4 Side-by-side Scenario Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {scenarios.map(({ size, totals }) => {
          const isSelected = activeSellSize === size;
          const isNeg = totals.executionGapUsd < 0;
          const proceedsPct =
            totals.quotedReferenceUsd > 0
              ? Math.max(
                  0,
                  Math.min(100, (totals.estimatedProceedsUsd / totals.quotedReferenceUsd) * 100)
                )
              : 0;
          const gapBarPct = !isNeg ? Math.max(0, 100 - proceedsPct) : 0;

          return (
            <section
              key={size}
              className={`flex min-w-0 flex-col justify-between rounded-[22px] border p-5 transition-all ${
                isSelected
                  ? 'border-[#111111] bg-white shadow-[0_8px_28px_rgba(17,17,17,0.06)] ring-1 ring-[#111111]'
                  : 'border-black/8 bg-white shadow-[0_8px_28px_rgba(17,17,17,0.04)]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-lg font-bold text-[#111111]">
                    {size}% exit
                  </span>
                  {isSelected && (
                    <span className="rounded-full bg-[#111111] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                      Active
                    </span>
                  )}
                </div>

                <div className="mt-4 space-y-2.5 border-t border-black/8 pt-4">
                  <div>
                    <span className="block text-[11px] font-medium text-[#71717a]">
                      Quoted reference ({size}%)
                    </span>
                    <span className="font-mono-tabular text-sm font-semibold text-[#52525b]">
                      {formatUsd(totals.quotedReferenceUsd)}
                    </span>
                  </div>

                  <div>
                    <span className="block text-[11px] font-semibold text-[#047857]">
                      Estimated proceeds
                    </span>
                    <span className="font-mono-tabular block text-[clamp(1.25rem,1.9vw,1.5rem)] leading-tight font-bold tracking-[-0.025em] break-words [overflow-wrap:anywhere] text-[#111111]">
                      {formatUsd(totals.estimatedProceedsUsd)}
                    </span>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-[#71717a]">Execution gap</span>
                    <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono-tabular">
                      <span
                        className={`text-base font-bold break-words [overflow-wrap:anywhere] ${
                          isNeg ? 'text-[#047857]' : 'text-[#b45309]'
                        }`}
                      >
                        {formatSignedGapUsd(totals.executionGapUsd)}
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          isNeg ? 'text-[#047857]' : 'text-[#b45309]'
                        }`}
                      >
                        ({formatSignedGapPct(totals.executionGapPct)})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Mini Value-to-Proceeds Bar */}
                <div className="mt-4">
                  <div className="flex h-3 w-full overflow-hidden rounded-md border border-black/12 bg-[#f4f4f5]">
                    <div
                      className="h-full bg-[#10b981]"
                      style={{ width: `${proceedsPct}%` }}
                    />
                    {gapBarPct > 0 && (
                      <div
                        className="gap-hatch-1 h-full border-l border-[#111111]"
                        style={{ width: `${gapBarPct}%` }}
                      />
                    )}
                  </div>
                </div>

                <p className="mt-4 text-xs leading-relaxed text-[#52525b]">
                  {getSellSizeExplanation(totals, holdings)}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between gap-2 border-t border-black/8 pt-3">
                <button
                  type="button"
                  onClick={() => onSelectSellSize(size)}
                  className="text-xs font-semibold text-[#52525b] hover:text-[#111111]"
                >
                  {isSelected ? 'Selected' : 'Select size'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenReportAtSize(size)}
                  className="inline-flex items-center gap-1 rounded-full border border-black/12 bg-[#fafaf9] px-3 py-1 text-xs font-semibold text-[#111111] hover:border-[#111111]"
                >
                  <span>Open in report</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {/* Per-Token Breakdown Matrix */}
      <section className="overflow-hidden rounded-[22px] border border-black/9 bg-white shadow-[0_28px_72px_rgba(17,17,17,0.09),0_4px_16px_rgba(17,17,17,0.04)]">
        <div className="border-b border-black/8 bg-[#fafaf9] px-5 py-4 sm:px-6">
          <h2 className="text-sm font-semibold tracking-[-0.015em] text-[#111111]">
            Per-token breakdown across all sell sizes
          </h2>
          <p className="mt-0.5 text-xs text-[#71717a]">
            Proceeds and execution gap per holding. Every sell size is quoted independently.
          </p>
        </div>

        {/* Desktop Table (lg+) */}
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-black/8 bg-[#f5f5f4] text-[#71717a]">
              <tr>
                <th className="px-4 py-3 text-[11px] font-bold uppercase tracking-[0.05em] xl:px-6">
                  Token
                </th>
                <th className="px-3 py-3 text-[11px] font-bold uppercase tracking-[0.05em] xl:px-4">
                  Liquidity
                </th>
                {SELL_SIZES.map((sz) => (
                  <th
                    key={sz}
                    className="px-3 py-3 text-right text-[11px] font-bold uppercase tracking-[0.05em] whitespace-nowrap xl:px-4"
                  >
                    {sz}% proceeds / gap
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-black/8">
              {quotedHoldings.map((h) => (
                <tr
                  key={h.id}
                  onClick={() => onInspectToken(h)}
                  className="group cursor-pointer hover:bg-[#fafaf9]"
                >
                  <td className="px-4 py-3.5 xl:px-6">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectToken(h);
                      }}
                      className="flex items-center gap-3 text-left hover:underline"
                    >
                      <TokenCoinIcon
                        symbol={h.symbol}
                        mintAddress={h.mintAddress}
                        logoUrl={h.logoUrl}
                        size="sm"
                      />
                      <div>
                        <div className="max-w-[160px] truncate font-bold text-[#111111]">{h.symbol}</div>
                        <div className="max-w-[160px] truncate text-[11px] text-[#71717a]">{h.name}</div>
                      </div>
                    </button>
                  </td>
                  <td className="px-3 py-3.5 xl:px-4">
                    <LiquidityBadge tier={h.liquidity} fragmented={h.fragmented} compact />
                  </td>
                  {SELL_SIZES.map((sz) => {
                    const q = h.quotesBySize?.[sz];
                    if (!q)
                      return (
                        <td key={sz} className="px-3 py-3.5 text-right xl:px-4">
                          —
                        </td>
                      );
                    const isNeg = q.gapUsd < 0;
                    return (
                      <td key={sz} className="font-mono-tabular px-3 py-3.5 text-right xl:px-4">
                        <span className="block font-semibold text-[#111111]">
                          {formatUsd(q.proceedsUsd)}
                        </span>
                        <span
                          className={`block text-[11px] ${
                            isNeg
                              ? 'text-[#047857]'
                              : q.gapUsd > 0
                                ? 'text-[#b45309]'
                                : 'text-[#047857]'
                          }`}
                        >
                          {q.gapUsd !== 0
                            ? `${formatSignedGapUsd(q.gapUsd)} (${formatSignedGapPct(q.gapPct)})`
                            : h.noSwapNeeded
                              ? 'no swap needed'
                              : '$0.00'}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile & Tablet Stacked Cards (<1024px) */}
        <div className="divide-y divide-black/8 lg:hidden">
          {quotedHoldings.map((h) => (
            <div key={h.id} className="group p-4">
              <button
                type="button"
                onClick={() => onInspectToken(h)}
                className="w-full text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <TokenCoinIcon
                      symbol={h.symbol}
                      mintAddress={h.mintAddress}
                      logoUrl={h.logoUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-[#111111]">{h.symbol}</span>
                      <span className="ml-2 truncate text-xs text-[#71717a]">{h.name}</span>
                    </div>
                  </div>
                  <LiquidityBadge tier={h.liquidity} fragmented={h.fragmented} compact />
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  {SELL_SIZES.map((sz) => {
                    const q = h.quotesBySize?.[sz];
                    if (!q) return null;
                    const isNeg = q.gapUsd < 0;
                    return (
                      <div
                        key={sz}
                        className="min-w-0 rounded-xl border border-black/8 bg-[#fafaf9] p-2.5 font-mono-tabular"
                      >
                        <span className="block text-[10px] font-semibold text-[#71717a]">
                          {sz}% size
                        </span>
                        <span className="block text-xs font-bold break-words [overflow-wrap:anywhere] text-[#111111]">
                          {formatUsd(q.proceedsUsd)}
                        </span>
                        <span
                          className={`block text-[11px] break-words [overflow-wrap:anywhere] ${
                            isNeg ? 'text-[#047857]' : 'text-[#b45309]'
                          }`}
                        >
                          {q.gapUsd !== 0 ? formatSignedGapUsd(q.gapUsd) : '$0.00'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </button>
            </div>
          ))}
        </div>

        {/* Excluded Holdings & Dust Footer */}
        {(excludedHoldings.length > 0 || analysis.dust.count > 0) && (
          <div className="border-t border-black/8 bg-[#fafaf9] px-5 py-4 sm:px-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#71717a]">
              Excluded from scenario totals
            </p>
            <div className="mt-2.5 space-y-2">
              {excludedHoldings.map((h) => (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/8 bg-white px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    {h.quoteStatus === 'No route' ? (
                      <Ban className="h-3.5 w-3.5 text-[#be123c]" aria-hidden="true" />
                    ) : h.quoteStatus === 'Failed' ? (
                      <AlertTriangle className="h-3.5 w-3.5 text-[#be123c]" aria-hidden="true" />
                    ) : (
                      <HelpCircle className="h-3.5 w-3.5 text-[#71717a]" aria-hidden="true" />
                    )}
                    <span className="font-bold text-[#111111]">{h.symbol}</span>
                    <QuoteStatusBadge status={h.quoteStatus} compact />
                    <span className="text-[#52525b]">
                      {h.quoteStatus === 'No route'
                        ? 'No route does not always mean unsellable'
                        : h.statusNote}
                    </span>
                  </div>
                  <span className="font-mono-tabular font-semibold text-[#111111]">
                    {h.referenceUsd !== null ? `${formatUsd(h.referenceUsd)} ref` : 'Unpriced'}
                  </span>
                </div>
              ))}

              {analysis.dust.count > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/8 bg-white px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <Coins className="h-3.5 w-3.5 text-[#71717a]" aria-hidden="true" />
                    <span className="font-bold text-[#111111]">
                      Dust (&lt;$1, {analysis.dust.count} grouped)
                    </span>
                    <QuoteStatusBadge status="Unquoted" compact />
                    <span className="text-[#52525b]">{analysis.dust.symbols.join(', ')}</span>
                  </div>
                  <span className="font-mono-tabular font-semibold text-[#111111]">
                    {formatUsd(analysis.dust.totalReferenceUsd)} ref
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
