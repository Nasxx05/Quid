'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  ArrowUpDown,
  ChevronRight,
  RefreshCw,
  Coins,
  Copy,
  Check,
} from 'lucide-react';
import { truncateAddress } from '@/core/address';
import {
  formatSignedGapPct,
  formatSignedGapUsd,
  formatTokenAmount,
  formatUsd,
} from '@/core/format';
import type { DustSummary, QuoteStatus, SellSize, TokenHolding } from '@/core/types';
import { LiquidityBadge, QuoteStatusBadge } from './StatusBadges';
import { TokenCoinIcon } from './TokenCoinIcon';
import { useCopyFeedback } from './useCopyFeedback';

interface HoldingsScreenProps {
  holdings: TokenHolding[];
  dust: DustSummary;
  sellSize: SellSize;
  onInspectToken: (holding: TokenHolding) => void;
  onRetryToken: (holding: TokenHolding) => void;
  retryingTokenId?: string | null;
}

type FilterOption = 'All' | QuoteStatus | 'ThinSevere';
type SortField = 'reference' | 'proceeds' | 'gapUsd' | 'symbol';

const VIRTUALIZE_THRESHOLD = 100;
const DESKTOP_ROW_HEIGHT = 68;
const MOBILE_ROW_HEIGHT = 212;
const CONTAINER_HEIGHT = 600;
const OVERSCAN = 6;
const COPY_FEEDBACK_MS = 1500;

export const HoldingsScreen: React.FC<HoldingsScreenProps> = ({
  holdings,
  dust,
  sellSize,
  onInspectToken,
  onRetryToken,
  retryingTokenId,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterOption>('All');
  const [sortField, setSortField] = useState<SortField>('reference');
  const [sortAsc, setSortAsc] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [mobileScrollTop, setMobileScrollTop] = useState(0);
  const { copiedValue: copiedMintId, copy: copyWithFeedback } =
    useCopyFeedback<string>(COPY_FEEDBACK_MS);

  const handleCopyContract = (e: React.MouseEvent, holding: TokenHolding) => {
    e.stopPropagation();
    void copyWithFeedback(holding.mintAddress, holding.id);
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((v) => !v);
    } else {
      setSortField(field);
      setSortAsc(field === 'symbol');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return holdings
      .filter((h) => {
        if (
          q &&
          !h.symbol.toLowerCase().includes(q) &&
          !h.name.toLowerCase().includes(q) &&
          !h.mintAddress.toLowerCase().includes(q)
        ) {
          return false;
        }
        if (filter === 'All') return true;
        if (filter === 'ThinSevere') {
          return h.liquidity === 'Thin' || h.liquidity === 'Severe';
        }
        return h.quoteStatus === filter;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortField === 'symbol') {
          cmp = a.symbol.localeCompare(b.symbol);
        } else if (sortField === 'reference') {
          cmp = (a.referenceUsd ?? -1) - (b.referenceUsd ?? -1);
        } else if (sortField === 'proceeds') {
          cmp =
            (a.quotesBySize?.[sellSize]?.proceedsUsd ?? -1) -
            (b.quotesBySize?.[sellSize]?.proceedsUsd ?? -1);
        } else if (sortField === 'gapUsd') {
          cmp =
            (a.quotesBySize?.[sellSize]?.gapUsd ?? Number.NEGATIVE_INFINITY) -
            (b.quotesBySize?.[sellSize]?.gapUsd ?? Number.NEGATIVE_INFINITY);
        }
        return sortAsc ? cmp : -cmp;
      });
  }, [holdings, query, filter, sortField, sortAsc, sellSize]);

  const shouldVirtualize = filtered.length > VIRTUALIZE_THRESHOLD;

  const {
    visibleRows,
    topSpacerHeight,
    bottomSpacerHeight,
    mobileVisibleRows,
    mobileTopSpacer,
    mobileBottomSpacer,
  } = useMemo(() => {
    if (!shouldVirtualize) {
      return {
        visibleRows: filtered,
        topSpacerHeight: 0,
        bottomSpacerHeight: 0,
        mobileVisibleRows: filtered,
        mobileTopSpacer: 0,
        mobileBottomSpacer: 0,
      };
    }
    const startIdx = Math.max(0, Math.floor(scrollTop / DESKTOP_ROW_HEIGHT) - OVERSCAN);
    const visibleCount = Math.ceil(CONTAINER_HEIGHT / DESKTOP_ROW_HEIGHT) + OVERSCAN * 2;
    const endIdx = Math.min(filtered.length, startIdx + visibleCount);

    const mStart = Math.max(0, Math.floor(mobileScrollTop / MOBILE_ROW_HEIGHT) - OVERSCAN);
    const mCount = Math.ceil(CONTAINER_HEIGHT / MOBILE_ROW_HEIGHT) + OVERSCAN * 2;
    const mEnd = Math.min(filtered.length, mStart + mCount);

    return {
      visibleRows: filtered.slice(startIdx, endIdx),
      topSpacerHeight: startIdx * DESKTOP_ROW_HEIGHT,
      bottomSpacerHeight: Math.max(0, (filtered.length - endIdx) * DESKTOP_ROW_HEIGHT),
      mobileVisibleRows: filtered.slice(mStart, mEnd),
      mobileTopSpacer: mStart * MOBILE_ROW_HEIGHT,
      mobileBottomSpacer: Math.max(0, (filtered.length - mEnd) * MOBILE_ROW_HEIGHT),
    };
  }, [filtered, shouldVirtualize, scrollTop, mobileScrollTop]);

  const filterChips: Array<{ id: FilterOption; label: string }> = [
    { id: 'All', label: `All (${holdings.length})` },
    { id: 'Quoted', label: 'Quoted' },
    { id: 'Stale', label: 'Stale' },
    { id: 'No route', label: 'No route' },
    { id: 'Failed', label: 'Failed' },
    { id: 'Unquoted', label: 'Unpriced' },
    { id: 'ThinSevere', label: 'Thin / Severe' },
  ];

  const renderDesktopRow = (h: TokenHolding) => {
    const isExcluded = h.quoteStatus !== 'Quoted' && h.quoteStatus !== 'Stale';
    const q = !isExcluded ? h.quotesBySize?.[sellSize] : undefined;
    const isNegGap = q ? q.gapUsd < 0 : false;
    const isRetrying = retryingTokenId === h.id;
    const isCopied = copiedMintId === h.id;

    return (
      <tr
        key={h.id}
        onClick={() => onInspectToken(h)}
        style={shouldVirtualize ? { height: `${DESKTOP_ROW_HEIGHT}px` } : undefined}
        className="group cursor-pointer transition-colors hover:bg-[#fafaf9]"
      >
        <td className="min-w-[205px] max-w-[285px] px-3 py-3 xl:px-4">
          <div className="flex items-center gap-3 min-w-0">
            <TokenCoinIcon
              symbol={h.symbol}
              mintAddress={h.mintAddress}
              logoUrl={h.logoUrl}
              size="sm"
            />
            <div className="min-w-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onInspectToken(h);
                }}
                className="flex min-w-0 items-center gap-2 text-left hover:underline"
              >
                <span className="max-w-[96px] truncate text-sm font-bold text-[#111111]">
                  {h.symbol}
                </span>
                <span className="truncate text-xs text-[#71717a]">{h.name}</span>
              </button>

              <div className="mt-0.5 flex items-center gap-1.5">
                <span className="font-mono-tabular text-[11px] text-[#71717a]">
                  {truncateAddress(h.mintAddress, 4, 4)}
                </span>
                <button
                  type="button"
                  onClick={(e) => void handleCopyContract(e, h)}
                  aria-label={`Copy ${h.symbol} contract address`}
                  className="inline-flex items-center gap-1 rounded-full border border-black/8 bg-[#f5f5f4] px-2 py-0.5 text-[10px] font-medium text-[#52525b] hover:border-black/18 hover:text-[#111111]"
                >
                  {isCopied ? (
                    <>
                      <Check className="h-2.5 w-2.5 text-[#047857]" aria-hidden="true" />
                      <span className="text-[#047857]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Copy CA</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </td>

        <td
          title={formatTokenAmount(h.balance)}
          className="font-mono-tabular max-w-[150px] truncate px-3 py-3 text-right text-[#111111] xl:px-4"
        >
          {formatTokenAmount(h.balance)}
        </td>

        <td className="font-mono-tabular px-3 py-3 text-right whitespace-nowrap text-[#111111] xl:px-4">
          {q ? (
            formatUsd(q.referenceUsd)
          ) : h.referenceUsd !== null ? (
            formatUsd(h.referenceUsd)
          ) : (
            <span className="font-sans text-[11px] font-medium text-[#71717a]">
              No verified price
            </span>
          )}
        </td>

        <td className="font-mono-tabular px-3 py-3 text-right font-semibold whitespace-nowrap xl:px-4">
          {q ? (
            <span className="text-[#047857]">
              {formatUsd(q.proceedsUsd)}
              {h.noSwapNeeded && (
                <span className="block text-[10px] font-normal text-[#71717a]">
                  no swap needed
                </span>
              )}
            </span>
          ) : h.quoteStatus === 'No route' ? (
            <span className="text-[#be123c]">Zero liquidity</span>
          ) : h.dexProceedsEstimateUsd !== undefined ? (
            <span className="text-[#52525b]">
              ~{formatUsd(h.dexProceedsEstimateUsd)}
              <span className="block text-[10px] font-normal">DEX est.</span>
            </span>
          ) : (
            <span className="text-[#71717a]">—</span>
          )}
        </td>

        <td className="font-mono-tabular px-3 py-3 text-right whitespace-nowrap xl:px-4">
          {q ? (
            q.gapUsd !== 0 ? (
              <span
                className={`font-semibold ${isNegGap ? 'text-[#047857]' : 'text-[#b45309]'}`}
              >
                {formatSignedGapUsd(q.gapUsd)}{' '}
                <span className="text-[11px] font-normal">({formatSignedGapPct(q.gapPct)})</span>
              </span>
            ) : (
              <span className="text-[#047857]">$0.00 (0.0%)</span>
            )
          ) : (
            <span className="text-[11px] text-[#71717a]">Excluded</span>
          )}
        </td>

        <td className="px-3 py-3 xl:px-4">
          <LiquidityBadge tier={h.liquidity} fragmented={h.fragmented} compact />
        </td>

        <td className="px-3 py-3 xl:px-4">
          <div className="flex items-center gap-2">
            <QuoteStatusBadge status={h.quoteStatus} compact />
            {h.quoteStatus === 'Failed' && (
              <button
                type="button"
                disabled={isRetrying}
                onClick={(e) => {
                  e.stopPropagation();
                  onRetryToken(h);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-[#fecdd3] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#be123c] hover:border-[#be123c] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isRetrying ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isRetrying ? 'Retrying…' : 'Retry'}</span>
              </button>
            )}
          </div>
        </td>

        <td className="px-3 py-3 text-right xl:px-4">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspectToken(h);
            }}
            aria-label={`Inspect ${h.symbol} route details`}
            className="rounded-full p-1 text-[#71717a] hover:bg-[#f5f5f4] hover:text-[#111111]"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </td>
      </tr>
    );
  };

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 sm:py-8">
      <div className="overflow-hidden rounded-[22px] border border-black/9 bg-white shadow-[0_28px_72px_rgba(17,17,17,0.09),0_4px_16px_rgba(17,17,17,0.04)]">
        {/* Header & Controls */}
        <div className="border-b border-black/8 bg-[#fafaf9] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold tracking-[-0.025em] text-[#111111]">
                Holdings &amp; exit quotes ({sellSize}% size)
              </h1>
              <p className="mt-1 text-xs text-[#71717a]">
                Click Copy CA for any token&apos;s contract address, or select a row for route
                details.
                {shouldVirtualize &&
                  ` Virtualized list active (${filtered.length} holdings).`}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#71717a]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setScrollTop(0);
                  setMobileScrollTop(0);
                }}
                placeholder="Search symbol, name, or contract…"
                aria-label="Search holdings"
                className="w-full rounded-full border border-black/12 bg-white py-2 pr-4 pl-9 text-xs text-[#111111] placeholder:text-[#a1a1aa] hover:border-[#111111] focus:border-[#111111] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {filterChips.map((chip) => {
                const active = filter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      setFilter(chip.id);
                      setScrollTop(0);
                      setMobileScrollTop(0);
                    }}
                    aria-pressed={active}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? 'border-[#111111] bg-[#111111] text-white'
                        : 'border-black/8 bg-white text-[#52525b] hover:border-black/20 hover:text-[#111111]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Desktop Table (lg+) */}
        <div
          className={`hidden overflow-x-auto lg:block ${
            shouldVirtualize ? 'max-h-[600px] overflow-y-auto' : ''
          }`}
          onScroll={shouldVirtualize ? (e) => setScrollTop(e.currentTarget.scrollTop) : undefined}
        >
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-black/8 bg-[#f5f5f4] text-[#71717a]">
              <tr>
                <th className="px-3 py-3 text-[11px] font-bold uppercase tracking-[0.05em] xl:px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('symbol')}
                    className="inline-flex items-center gap-1 hover:text-[#111111]"
                  >
                    <span>Token &amp; Contract</span>
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="px-3 py-3 text-right text-[11px] font-bold uppercase tracking-[0.05em] xl:px-4">Balance</th>
                <th className="px-3 py-3 text-right text-[11px] font-bold uppercase tracking-[0.05em] whitespace-nowrap xl:px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('reference')}
                    className="inline-flex items-center gap-1 hover:text-[#111111]"
                  >
                    <span>Reference value</span>
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="px-3 py-3 text-right text-[11px] font-bold uppercase tracking-[0.05em] whitespace-nowrap xl:px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('proceeds')}
                    className="inline-flex items-center gap-1 hover:text-[#111111]"
                  >
                    <span>Sell quote ({sellSize}%)</span>
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="px-3 py-3 text-right text-[11px] font-bold uppercase tracking-[0.05em] whitespace-nowrap xl:px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('gapUsd')}
                    className="inline-flex items-center gap-1 hover:text-[#111111]"
                  >
                    <span>Exit gap</span>
                    <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="px-3 py-3 text-[11px] font-bold uppercase tracking-[0.05em] xl:px-4">Liquidity</th>
                <th className="px-3 py-3 text-[11px] font-bold uppercase tracking-[0.05em] xl:px-4">Status</th>
                <th className="px-3 py-3 text-right font-semibold xl:px-4">
                  <span className="sr-only">Inspect</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/8">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-[#536471]">
                    No holdings match your current search or filter.
                  </td>
                </tr>
              ) : (
                <>
                  {topSpacerHeight > 0 && (
                    <tr aria-hidden="true">
                      <td colSpan={8} style={{ height: `${topSpacerHeight}px`, padding: 0 }} />
                    </tr>
                  )}
                  {visibleRows.map(renderDesktopRow)}
                  {bottomSpacerHeight > 0 && (
                    <tr aria-hidden="true">
                      <td colSpan={8} style={{ height: `${bottomSpacerHeight}px`, padding: 0 }} />
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile & Tablet Stacked Rows (<1024px) */}
        <div
          className={`divide-y divide-[#E2E7EC] lg:hidden ${
            shouldVirtualize ? 'max-h-[600px] overflow-y-auto' : ''
          }`}
          onScroll={
            shouldVirtualize ? (e) => setMobileScrollTop(e.currentTarget.scrollTop) : undefined
          }
        >
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-[#536471]">
              No holdings match your current search or filter.
            </div>
          ) : (
            <>
              {mobileTopSpacer > 0 && (
                <div aria-hidden="true" style={{ height: `${mobileTopSpacer}px` }} />
              )}
              {mobileVisibleRows.map((h) => {
                const isExcluded = h.quoteStatus !== 'Quoted' && h.quoteStatus !== 'Stale';
                const q = !isExcluded ? h.quotesBySize?.[sellSize] : undefined;
                const isNegGap = q ? q.gapUsd < 0 : false;
                const isRetrying = retryingTokenId === h.id;
                const isCopied = copiedMintId === h.id;

                return (
                  <div key={h.id} className="group p-4">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectToken(h)}
                        className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                      >
                        <TokenCoinIcon
                          symbol={h.symbol}
                          mintAddress={h.mintAddress}
                          logoUrl={h.logoUrl}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="max-w-[110px] truncate text-sm font-bold text-[#111111]">
                              {h.symbol}
                            </span>
                            <span className="min-w-0 truncate text-xs text-[#71717a]">{h.name}</span>
                          </div>
                          <span className="font-mono-tabular mt-0.5 block text-xs break-words [overflow-wrap:anywhere] text-[#52525b]">
                            {formatTokenAmount(h.balance)} {h.symbol}
                          </span>
                        </div>
                      </button>
                      <div className="shrink-0">
                        <QuoteStatusBadge status={h.quoteStatus} compact />
                      </div>
                    </div>

                    <div className="mt-2 flex items-center gap-2 pl-10">
                      <span className="font-mono-tabular text-[11px] text-[#71717a]">
                        {truncateAddress(h.mintAddress, 6, 6)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => void handleCopyContract(e, h)}
                        aria-label={`Copy ${h.symbol} contract address`}
                        className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-[#f5f5f4] px-2.5 py-0.5 text-[11px] font-medium text-[#52525b] hover:border-[#111111] hover:text-[#111111]"
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3 w-3 text-[#047857]" aria-hidden="true" />
                            <span className="text-[#047857]">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            <span>Copy CA</span>
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onInspectToken(h)}
                      className="mt-2.5 w-full text-left"
                    >
                      <div className="grid grid-cols-1 gap-2 rounded-xl border border-black/8 bg-[#fafaf9] p-2.5 text-xs min-[420px]:grid-cols-2 sm:grid-cols-3">
                        <div className="min-w-0">
                          <span className="block text-[10px] text-[#71717a]">Reference</span>
                          <span className="block font-mono-tabular font-semibold break-words [overflow-wrap:anywhere] text-[#111111]">
                            {q
                              ? formatUsd(q.referenceUsd)
                              : h.referenceUsd !== null
                                ? formatUsd(h.referenceUsd)
                                : 'No price'}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="block text-[10px] text-[#71717a]">Sell quote</span>
                          <span className="block font-mono-tabular font-semibold break-words [overflow-wrap:anywhere] text-[#047857]">
                            {q
                              ? formatUsd(q.proceedsUsd)
                              : h.quoteStatus === 'No route'
                                ? 'Zero liq.'
                                : h.dexProceedsEstimateUsd !== undefined
                                  ? `~${formatUsd(h.dexProceedsEstimateUsd)}`
                                  : '—'}
                          </span>
                        </div>
                        <div className="min-w-0 min-[420px]:col-span-2 sm:col-span-1">
                          <span className="block text-[10px] text-[#71717a]">Exit gap</span>
                          <span
                            className={`block font-mono-tabular font-semibold break-words [overflow-wrap:anywhere] ${
                              isNegGap ? 'text-[#047857]' : 'text-[#b45309]'
                            }`}
                          >
                            {q
                              ? q.gapUsd !== 0
                                ? formatSignedGapUsd(q.gapUsd)
                                : '$0.00'
                              : 'Excluded'}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <LiquidityBadge tier={h.liquidity} fragmented={h.fragmented} compact />
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#111111]">
                          <span>Route</span>
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </button>

                    {h.quoteStatus === 'Failed' && (
                      <div className="mt-2 flex justify-end">
                        <button
                          type="button"
                          disabled={isRetrying}
                          onClick={() => onRetryToken(h)}
                          className="inline-flex items-center gap-1 rounded-full border border-[#fecdd3] bg-white px-3 py-1 text-xs font-semibold text-[#be123c]"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${isRetrying ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>{isRetrying ? 'Retrying…' : 'Retry'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {mobileBottomSpacer > 0 && (
                <div aria-hidden="true" style={{ height: `${mobileBottomSpacer}px` }} />
              )}
            </>
          )}
        </div>

        {/* Grouped Dust Footer */}
        {dust.count > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/8 bg-[#fafaf9] px-5 py-3.5 text-xs">
            <div className="flex items-center gap-2 text-[#52525b]">
              <Coins className="h-4 w-4 shrink-0 text-[#71717a]" aria-hidden="true" />
              <span>
                <strong className="text-[#111111]">
                  {dust.count} dust {dust.count === 1 ? 'holding' : 'holdings'} (&lt; $1)
                </strong>{' '}
                grouped and not quoted ({dust.symbols.join(', ')})
              </span>
            </div>
            <span className="font-mono-tabular font-semibold text-[#111111]">
              {formatUsd(dust.totalReferenceUsd)} ref
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
