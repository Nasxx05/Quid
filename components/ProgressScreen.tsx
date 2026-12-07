'use client';

import React from 'react';
import { CheckCircle2, Loader2, Circle, AlertTriangle } from 'lucide-react';
import { truncateAddress } from '@/core/address';
import { formatTokenAmount, formatUsd } from '@/core/format';
import type { TokenHolding } from '@/core/types';
import { QuoteStatusBadge } from './StatusBadges';
import { TokenCoinIcon } from './TokenCoinIcon';

export interface ProgressState {
  address: string;
  stage: 'balances' | 'prices' | 'quotes' | 'done' | 'error';
  totalHoldings: number;
  dustCount: number;
  resolved100Count: number;
  quotableCount: number;
  streamedHoldings: TokenHolding[];
  errorMessage?: string;
}

interface ProgressScreenProps {
  progress: ProgressState;
  onCancel: () => void;
  onRetry?: () => void;
}

export const ProgressScreen: React.FC<ProgressScreenProps> = ({
  progress,
  onCancel,
  onRetry,
}) => {
  const {
    address,
    stage,
    resolved100Count,
    quotableCount,
    dustCount,
    streamedHoldings,
    errorMessage,
  } = progress;

  const stepState = (target: 'balances' | 'prices' | 'quotes') => {
    const order = ['balances', 'prices', 'quotes', 'done'];
    if (stage === 'error') return target === 'balances' ? 'active' : 'pending';
    const currentIdx = order.indexOf(stage);
    const targetIdx = order.indexOf(target);
    if (currentIdx > targetIdx) return 'done';
    if (currentIdx === targetIdx) return 'active';
    return 'pending';
  };

  return (
    <div className="mx-auto max-w-[1040px] px-4 py-8 sm:px-6 sm:py-14">
      <div className="overflow-hidden rounded-[22px] border border-black/9 bg-white p-5 shadow-[0_28px_72px_rgba(17,17,17,0.09),0_4px_16px_rgba(17,17,17,0.04)] sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/8 pb-5">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#71717a]">
              Liquidity quote stream
            </p>
            <h1 className="mt-1 text-xl font-semibold tracking-[-0.025em] text-[#111111] sm:text-2xl">
              Analyzing{' '}
              <span className="font-mono-tabular">{truncateAddress(address, 6, 6)}</span>
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-full border border-black/12 bg-white px-4 py-1.5 text-xs font-semibold text-[#52525b] hover:border-[#111111] hover:text-[#111111]"
            >
              Cancel
            </button>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#fecdd3] bg-[#fff1f2] p-4 text-xs text-[#be123c]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="rounded-full border border-[#fecdd3] bg-white px-3.5 py-1 font-semibold text-[#be123c] hover:border-[#be123c]"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* 3 Steps */}
        <ol className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {(
            [
              { key: 'balances', title: '1. Balances', sub: 'Helius DAS · SOL + SPL + Token-2022' },
              { key: 'prices', title: '2. Prices', sub: 'CoinGecko Pro + Jupiter fallback' },
              {
                key: 'quotes',
                title: '3. Quotes',
                sub:
                  quotableCount > 0
                    ? `${resolved100Count} / ${quotableCount} tokens quoted`
                    : '100% largest-first…',
              },
            ] as const
          ).map((item) => {
            const st = stepState(item.key);
            return (
              <li
                key={item.key}
                className={`rounded-[14px] border p-3.5 transition-all ${
                  st === 'done'
                    ? 'border-[#a7f3d0] bg-[#ecfdf5]'
                    : st === 'active'
                      ? 'border-[#111111] bg-[#fafaf9]'
                      : 'border-black/8 bg-white opacity-60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#111111]">{item.title}</span>
                  {st === 'done' && (
                    <CheckCircle2 className="h-4 w-4 text-[#047857]" aria-hidden="true" />
                  )}
                  {st === 'active' && (
                    <Loader2 className="h-4 w-4 animate-spin text-[#111111]" aria-hidden="true" />
                  )}
                  {st === 'pending' && (
                    <Circle className="h-4 w-4 text-black/15" aria-hidden="true" />
                  )}
                </div>
                <p className="mt-1 font-mono-tabular text-xs text-[#52525b]">{item.sub}</p>
              </li>
            );
          })}
        </ol>

        {/* Live Count + Streaming Rows */}
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#71717a]">
            <span className="font-semibold text-[#111111]">
              Live quote stream (100% size first, largest holdings first)
            </span>
            <span className="font-mono-tabular rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-3 py-1 font-semibold text-[#047857]" aria-live="polite">
              {resolved100Count} / {quotableCount} quoted
              {dustCount > 0 ? ` · ${dustCount} dust grouped` : ''}
            </span>
          </div>

          <div className="mt-3 overflow-hidden rounded-[14px] border border-black/8">
            {streamedHoldings.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-[#71717a]">
                {stage === 'balances'
                  ? 'Fetching on-chain token accounts…'
                  : stage === 'prices'
                    ? 'Fetching spot reference prices…'
                    : 'Starting 100% sell-size quote stream…'}
              </div>
            ) : (
              <div className="divide-y divide-black/8">
                {streamedHoldings.map((h) => {
                  const q100 = h.quotesBySize?.[100];
                  return (
                    <div
                      key={h.id}
                      className="group flex flex-col gap-2 bg-white px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <TokenCoinIcon
                          symbol={h.symbol}
                          mintAddress={h.mintAddress}
                          logoUrl={h.logoUrl}
                          size="xs"
                        />
                        <span className="max-w-[96px] shrink-0 truncate font-bold text-[#111111]">
                          {h.symbol}
                        </span>
                        <span className="min-w-0 font-mono-tabular text-xs break-words [overflow-wrap:anywhere] text-[#52525b]">
                          {formatTokenAmount(h.balance)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end sm:gap-3">
                        <span className="hidden font-mono-tabular text-xs text-[#71717a] sm:inline">
                          Ref {h.referenceUsd !== null ? formatUsd(h.referenceUsd) : '—'}
                        </span>
                        <span className="font-mono-tabular text-xs font-semibold break-words [overflow-wrap:anywhere] text-[#111111]">
                          {h.quoteStatus === 'Quoted' || h.quoteStatus === 'Stale'
                            ? q100
                              ? `Proceeds ${formatUsd(q100.proceedsUsd)}`
                              : '—'
                            : h.quoteStatus}
                        </span>
                        <QuoteStatusBadge status={h.quoteStatus} compact />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
