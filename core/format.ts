import type { ComputedTotals, TokenHolding } from './types';

export function formatUsd(amount: number, showDecimals = true): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(amount);
}

/**
 * Format an execution gap clearly, preserving negative gaps (proceeds > reference).
 * Positive gap (loss): "−$305.14"
 * Zero gap: "$0.00"
 * Negative gap (surplus): "+$4.20" (or explicit signed gap)
 */
export function formatSignedGapUsd(gapUsd: number): string {
  if (gapUsd > 0) {
    return `−${formatUsd(gapUsd)}`;
  }
  if (gapUsd < 0) {
    return `+${formatUsd(Math.abs(gapUsd))}`;
  }
  return '$0.00';
}

export function formatSignedGapPct(gapPct: number): string {
  return `${gapPct.toFixed(1)}%`;
}

export function formatTokenAmount(amount: number): string {
  if (amount >= 1000) {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  }
  if (amount > 0 && amount < 0.01) {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }).format(amount);
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(amount);
}

export function formatUtcTimestamp(timestampIso: string): string {
  const date = new Date(timestampIso);
  if (Number.isNaN(date.getTime())) return timestampIso;
  const month = date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  const day = date.getUTCDate();
  const year = date.getUTCFullYear();
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${month} ${day}, ${year} · ${hh}:${mm} UTC`;
}

/**
 * Format the portfolio-level quote coverage summary shown in ReportScreen Evidence & Scope.
 */
export function formatCoverageNote(
  totals: ComputedTotals,
  dustCount: number,
  options: {
    dustThresholdUsd?: number;
    isStale?: boolean;
    noRouteSuffix?: string;
  } = {}
): string {
  const { dustThresholdUsd = 1, isStale = false, noRouteSuffix = ' (zero liquidity)' } = options;
  const pct =
    totals.walletTotalUsd > 0
      ? ((totals.quotedFullReferenceUsd / totals.walletTotalUsd) * 100).toFixed(1)
      : '0.0';

  const parts = [
    `${totals.quotedCount} of ${totals.totalCount} holdings quoted (${pct}% of priced wallet value)`,
  ];
  if (totals.failedCount > 0) parts.push(`${totals.failedCount} failed (retryable)`);
  if (totals.noRouteCount > 0) parts.push(`${totals.noRouteCount} no route${noRouteSuffix}`);
  if (totals.unquotedCount > 0) parts.push(`${totals.unquotedCount} unpriced`);
  if (dustCount > 0) parts.push(`${dustCount} dust (<$${dustThresholdUsd}) grouped`);
  if (isStale) parts.push('quotes >60s old');
  return parts.join(' · ');
}

export const GLOSSARY: Record<string, { term: string; explanation: string }> = {
  referenceValue: {
    term: 'Reference value',
    explanation:
      'Spot balance multiplied by CoinGecko reference price (with on-chain fallback if unindexed). Reflects headline value before market depth is considered.',
  },
  estimatedProceeds: {
    term: 'Estimated sell proceeds',
    explanation:
      'Simulated USDC returned by routing each token separately through Jupiter DEX liquidity at the selected sell size. Estimates only; network fees excluded.',
  },
  executionGap: {
    term: 'Execution gap',
    explanation:
      'Reference value minus simulated sell proceeds for holdings that have both. Can be negative when a DEX quote exceeds the reference price.',
  },
  fragmented: {
    term: 'Fragmented',
    explanation:
      'Route splits across 3 or more liquidity pools, indicating dispersed depth that can widen slippage on larger exits.',
  },
  noRoute: {
    term: 'No route',
    explanation:
      'No aggregated DEX route could settle this token into USDC. Excluded from the execution gap; no route does not always mean unsellable.',
  },
  unquoted: {
    term: 'Unquoted',
    explanation:
      'Token lacks a reliable reference price or was grouped as sub-$1 dust, so it is excluded from quoted proceeds and gap totals.',
  },
};

export function getSellSizeExplanation(totals: ComputedTotals, holdings: TokenHolding[]): string {
  const { sellSize, executionGapUsd, executionGapPct, gapSegments } = totals;
  if (totals.quotedCount === 0) {
    return 'No quoted holdings are currently included in this simulation.';
  }

  if (executionGapUsd < 0) {
    return `At ${sellSize}% sell size, simulated DEX proceeds exceed spot reference value by ${formatUsd(Math.abs(executionGapUsd))} (${Math.abs(executionGapPct).toFixed(1)}% negative gap), reflecting favorable on-chain pricing relative to the reference snapshot.`;
  }

  const positiveDrivers = gapSegments.filter((s) => s.gapUsd > 0);
  const topDriver = positiveDrivers[0];
  const secondDriver = positiveDrivers[1];

  const hasPeblDrop =
    sellSize === 100 &&
    holdings.some(
      (h) => h.id === 'pebl' && (h.quoteStatus === 'Quoted' || h.quoteStatus === 'Stale')
    );

  if (sellSize === 25) {
    return `Selling 25% keeps the execution gap at ${formatUsd(executionGapUsd)} (${executionGapPct.toFixed(1)}%). Small clips clear nearer the top of the book${topDriver ? `, though ${topDriver.holding.symbol} already contributes ${formatUsd(topDriver.gapUsd)}` : ''}.`;
  }
  if (sellSize === 50) {
    return `At 50% size, the execution gap widens to ${formatUsd(executionGapUsd)} (${executionGapPct.toFixed(1)}%). ${topDriver && secondDriver ? `${topDriver.holding.symbol} and ${secondDriver.holding.symbol} account for ${Math.round(topDriver.shareOfGapPct + secondDriver.shareOfGapPct)}% of the gap` : 'Thinner pools absorb most of the impact'}.`;
  }
  if (sellSize === 75) {
    return `Selling 75% pushes the execution gap to ${formatUsd(executionGapUsd)} (${executionGapPct.toFixed(1)}%).${topDriver ? ` ${topDriver.holding.symbol} (${formatUsd(topDriver.gapUsd)} gap) is the largest contributor.` : ''}`;
  }

  return `Liquidating 100% of quoted holdings incurs a ${formatUsd(executionGapUsd)} (${executionGapPct.toFixed(1)}%) execution gap.${topDriver && secondDriver ? ` ${topDriver.holding.symbol} and ${secondDriver.holding.symbol} drive ${Math.round(topDriver.shareOfGapPct + secondDriver.shareOfGapPct)}% of that gap.` : ''}${hasPeblDrop ? ' Notably, PEBL returns less total USDC at 100% ($97.01) than at 75% ($100.98) because the final clip exhausts its shallow pool.' : ''}`;
}
