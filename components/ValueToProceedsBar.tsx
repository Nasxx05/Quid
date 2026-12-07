'use client';

import React from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import { formatSignedGapPct, formatSignedGapUsd, formatUsd } from '@/core/format';
import type { ComputedTotals, TokenHolding } from '@/core/types';
import { LiquidityBadge } from './StatusBadges';
import { TokenCoinIcon } from './TokenCoinIcon';

interface ValueToProceedsBarProps {
  totals: ComputedTotals;
  selectedTokenId: string | null;
  onSelectToken: (tokenId: string | null) => void;
  onInspectToken?: (holding: TokenHolding) => void;
  variant?: 'default' | 'tall';
}

const HATCH_CLASSES = ['gap-hatch-1', 'gap-hatch-2', 'gap-hatch-3', 'gap-hatch-4'];

export const ValueToProceedsBar: React.FC<ValueToProceedsBarProps> = ({
  totals,
  selectedTokenId,
  onSelectToken,
  onInspectToken,
  variant = 'default',
}) => {
  const { quotedReferenceUsd, estimatedProceedsUsd, executionGapUsd, executionGapPct, gapSegments } =
    totals;

  const isNegativeGap = executionGapUsd < 0;
  const proceedsPct =
    quotedReferenceUsd > 0
      ? Math.max(0, Math.min(100, (estimatedProceedsUsd / quotedReferenceUsd) * 100))
      : 0;
  const gapPctBar = quotedReferenceUsd > 0 && !isNegativeGap ? Math.max(0, 100 - proceedsPct) : 0;
  const positiveGapSegments = gapSegments.filter((s) => s.gapUsd > 0);
  const positiveGapSum = positiveGapSegments.reduce((acc, s) => acc + s.gapUsd, 0);

  const selectedSegment = gapSegments.find((s) => s.holding.id === selectedTokenId) ?? null;

  const barHeightClass = variant === 'tall' ? 'h-14 sm:h-16' : 'h-12 sm:h-14';

  if (quotedReferenceUsd <= 0) {
    return (
      <div className="rounded-lg border border-[#E2E7EC] bg-[#F1F4F7] p-4 text-sm text-[#536471]">
        No quoted holdings available to compare.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top summary legend (clean swatches, no alarm icons) */}
      <div className="flex flex-wrap items-end justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#047857]">
            <span
              className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[#10b981]"
              aria-hidden="true"
            />
            <span>
              Proceeds:{' '}
              <strong className="font-mono-tabular font-semibold text-[#111111]">
                {formatUsd(estimatedProceedsUsd)}
              </strong>{' '}
              ({((estimatedProceedsUsd / quotedReferenceUsd) * 100).toFixed(1)}%)
            </span>
          </span>

          <span
            className={`inline-flex items-center gap-1.5 font-medium ${
              isNegativeGap ? 'text-[#047857]' : 'text-[#b45309]'
            }`}
          >
            <span
              className={`inline-block h-2.5 w-2.5 rounded-[3px] border ${
                isNegativeGap
                  ? 'border-[#10b981] bg-[#ecfdf5]'
                  : 'gap-hatch-1 border-[#d97706]'
              }`}
              aria-hidden="true"
            />
            <span>
              Gap:{' '}
              <strong
                className={`font-mono-tabular font-semibold ${
                  isNegativeGap ? 'text-[#047857]' : 'text-[#b45309]'
                }`}
              >
                {formatSignedGapUsd(executionGapUsd)}
              </strong>{' '}
              ({formatSignedGapPct(executionGapPct)})
            </span>
          </span>
        </div>

        <span className="font-mono-tabular text-[#71717a]">
          {formatUsd(quotedReferenceUsd)} reference
        </span>
      </div>

      {/* Main Signature Bar */}
      <div
        role="group"
        aria-label={`Value to proceeds bar: ${formatUsd(estimatedProceedsUsd)} estimated proceeds and ${formatSignedGapUsd(executionGapUsd)} execution gap out of ${formatUsd(quotedReferenceUsd)} quoted reference`}
        className="relative"
      >
        <div
          className={`flex w-full overflow-hidden rounded-xl border border-black/12 bg-[#f4f4f5] ${barHeightClass}`}
        >
          <button
            type="button"
            onClick={() => onSelectToken(null)}
            title={`Estimated sell proceeds: ${formatUsd(estimatedProceedsUsd)}`}
            className="relative flex h-full min-w-0 items-center justify-between overflow-hidden bg-[#10B981] px-3 text-left transition-colors hover:bg-[#0EA572] focus-visible:z-10"
            style={{ width: `${proceedsPct}%` }}
          >
            <span className="truncate text-xs font-semibold text-[#052E22] sm:text-sm">
              Proceeds · <span className="font-mono-tabular">{formatUsd(estimatedProceedsUsd)}</span>
            </span>
            {proceedsPct > 28 && (
              <span className="hidden font-mono-tabular text-xs font-semibold text-[#052E22]/80 sm:inline">
                {((estimatedProceedsUsd / quotedReferenceUsd) * 100).toFixed(1)}%
              </span>
            )}
          </button>

          {positiveGapSegments.length > 0 && gapPctBar > 0 && (
            <div
              className="flex h-full border-l-2 border-[#0F1419]"
              style={{ width: `${gapPctBar}%`, minWidth: gapPctBar > 0 ? '28px' : undefined }}
            >
              {positiveGapSegments.map((seg, idx) => {
                const isSelected = selectedTokenId === seg.holding.id;
                const widthInsideGap =
                  positiveGapSum > 0 ? (seg.gapUsd / positiveGapSum) * 100 : 0;
                const hatchClass = isSelected
                  ? 'gap-hatch-active'
                  : HATCH_CLASSES[idx % HATCH_CLASSES.length];

                return (
                  <button
                    key={seg.holding.id}
                    type="button"
                    onClick={() => onSelectToken(isSelected ? null : seg.holding.id)}
                    aria-pressed={isSelected}
                    aria-label={`${seg.holding.symbol} causes ${formatUsd(seg.gapUsd)} execution gap (${Math.round(seg.shareOfGapPct)}% of total gap). Select to inspect.`}
                    style={{
                      width: `${widthInsideGap}%`,
                      minWidth: seg.gapUsd > 0 ? '4px' : undefined,
                    }}
                    className={`group relative flex h-full items-center justify-center border-r border-[#D97706]/50 transition-all last:border-r-0 focus-visible:z-20 ${hatchClass} ${
                      isSelected ? 'ring-2 ring-inset ring-[#0F1419]' : 'hover:brightness-95'
                    }`}
                  >
                    {widthInsideGap >= 22 && (
                      <span className="truncate px-1 text-[11px] font-bold tracking-tight text-[#78350F]">
                        {seg.holding.symbol}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div
          aria-hidden="true"
          className="mt-1.5 flex justify-between font-mono-tabular text-[11px] text-[#536471]"
        >
          <span>$0</span>
          <span>25%</span>
          <span>50%</span>
          <span>75%</span>
          <span>{formatUsd(quotedReferenceUsd)}</span>
        </div>
      </div>

      {/* Gap Attribution Strip */}
      {gapSegments.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[#536471]">
            <span>Gap attribution by token</span>
            {selectedTokenId && (
              <button
                type="button"
                onClick={() => onSelectToken(null)}
                className="inline-flex items-center gap-1 font-medium text-[#0F1419] hover:underline"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {gapSegments.map((seg, idx) => {
              const isSelected = selectedTokenId === seg.holding.id;
              const segNegative = seg.gapUsd < 0;
              const hatchClass = segNegative
                ? 'bg-[#ECFDF5]'
                : isSelected
                  ? 'gap-hatch-active'
                  : HATCH_CLASSES[idx % HATCH_CLASSES.length];

              return (
                <button
                  key={seg.holding.id}
                  type="button"
                  onClick={() => onSelectToken(isSelected ? null : seg.holding.id)}
                  aria-pressed={isSelected}
                  className={`group flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all ${
                    isSelected
                      ? 'border-[#111111] bg-[#fffbeb] ring-1 ring-[#111111]'
                      : 'border-black/8 bg-white hover:border-black/16 hover:bg-[#fafaf9]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`h-4 w-2 shrink-0 rounded-[3px] border ${
                        segNegative ? 'border-[#10b981]' : 'border-[#d97706]'
                      } ${hatchClass}`}
                      aria-hidden="true"
                    />
                    <TokenCoinIcon
                      symbol={seg.holding.symbol}
                      mintAddress={seg.holding.mintAddress}
                      logoUrl={seg.holding.logoUrl}
                      size="xs"
                    />
                    <div className="min-w-0">
                      <span className="block truncate text-xs font-bold text-[#111111]">
                        {seg.holding.symbol}
                      </span>
                      <span className="block font-mono-tabular text-[11px] text-[#71717a]">
                        {segNegative ? 'Quote > ref' : `${seg.shareOfGapPct.toFixed(1)}% of gap`}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono-tabular">
                    <span
                      className={`block text-xs font-semibold ${
                        segNegative ? 'text-[#047857]' : 'text-[#b45309]'
                      }`}
                    >
                      {formatSignedGapUsd(seg.gapUsd)}
                    </span>
                    <span className="block text-[11px] text-[#536471]">
                      {formatSignedGapPct(
                        seg.holding.quotesBySize?.[totals.sellSize]?.gapPct ?? 0
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Segment Callout */}
      {selectedSegment && (
        <div className="rounded-lg border border-[#0F1419] bg-[#FFFFFF] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-bold text-[#0F1419]">
                  {selectedSegment.holding.symbol} · {selectedSegment.holding.name}
                </span>
                <LiquidityBadge
                  tier={selectedSegment.holding.liquidity}
                  fragmented={selectedSegment.holding.fragmented}
                  compact
                />
              </div>
              <p className="mt-1 text-xs text-[#536471]">
                {selectedSegment.holding.quotesBySize?.[totals.sellSize]?.routeSummary}
              </p>
            </div>

            {onInspectToken && (
              <button
                type="button"
                onClick={() => onInspectToken(selectedSegment.holding)}
                className="inline-flex items-center gap-1 rounded-md border border-[#CBD4DD] bg-[#F7F8FA] px-2.5 py-1.5 text-xs font-semibold text-[#0F1419] hover:border-[#0F1419]"
              >
                <span>Route details</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#E2E7EC] pt-3 sm:grid-cols-4">
            <div>
              <span className="block text-[11px] text-[#536471]">
                Reference ({totals.sellSize}%)
              </span>
              <span className="font-mono-tabular text-sm font-semibold text-[#0F1419]">
                {formatUsd(selectedSegment.referenceUsd)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#536471]">Proceeds</span>
              <span className="font-mono-tabular text-sm font-semibold text-[#047857]">
                {formatUsd(selectedSegment.proceedsUsd)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#536471]">Gap</span>
              <span
                className={`font-mono-tabular text-sm font-semibold ${
                  selectedSegment.gapUsd < 0 ? 'text-[#047857]' : 'text-[#B45309]'
                }`}
              >
                {formatSignedGapUsd(selectedSegment.gapUsd)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#536471]">Share of gap</span>
              <span className="font-mono-tabular text-sm font-semibold text-[#0F1419]">
                {selectedSegment.gapUsd < 0
                  ? 'Surplus'
                  : `${selectedSegment.shareOfGapPct.toFixed(1)}%`}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
