import { DEFAULT_VALUATION_CONFIG, type QuoteStatus, type TokenHolding } from './types';

/**
 * Determine whether a quote timestamp is stale (> 60s old by default).
 */
export function isQuoteStale(
  quoteTimestampIso: string,
  nowMs: number = Date.now(),
  staleAfterMs: number = DEFAULT_VALUATION_CONFIG.staleAfterMs
): boolean {
  const parsed = Date.parse(quoteTimestampIso);
  if (!Number.isFinite(parsed)) return false;
  return nowMs - parsed > staleAfterMs;
}

/**
 * Apply freshness check to a holding: Quoted holdings older than 60s become Stale.
 * Failed, No route, and Unquoted keep their status.
 */
export function applyFreshnessToHolding(
  holding: TokenHolding,
  nowMs: number = Date.now(),
  staleAfterMs: number = DEFAULT_VALUATION_CONFIG.staleAfterMs
): TokenHolding {
  if (holding.quoteStatus !== 'Quoted') return holding;
  if (holding.noSwapNeeded) return holding;
  if (!isQuoteStale(holding.quoteTimestamp, nowMs, staleAfterMs)) return holding;

  const ageSec = Math.max(1, Math.round((nowMs - Date.parse(holding.quoteTimestamp)) / 1000));
  return {
    ...holding,
    quoteStatus: 'Stale',
    statusNote: `Quote is ${ageSec}s old (exceeds ${Math.round(staleAfterMs / 1000)}s freshness threshold)`,
  };
}

/**
 * Format a human-readable relative age label from an ISO timestamp.
 */
export function formatAgeLabel(timestampIso: string, nowMs: number = Date.now()): string {
  const parsed = Date.parse(timestampIso);
  if (!Number.isFinite(parsed)) return 'Unknown age';
  const diffSec = Math.max(0, Math.round((nowMs - parsed) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHours = Math.floor(diffMin / 60);
  return `${diffHours}h ago`;
}

/**
 * Map an upstream provider failure reason to Quid's strict status taxonomy.
 * Timeouts and rate-limits ALWAYS map to 'Failed', never 'No route'.
 */
export function mapQuoteFailureToStatus(
  reason: 'no_route' | 'timeout' | 'rate_limited' | 'upstream_error' | 'unpriced'
): QuoteStatus {
  if (reason === 'no_route') return 'No route';
  if (reason === 'unpriced') return 'Unquoted';
  return 'Failed';
}
