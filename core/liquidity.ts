import Decimal from 'decimal.js';
import {
  DEFAULT_VALUATION_CONFIG,
  type LiquidityThresholds,
  type LiquidityTier,
} from './types';

/**
 * Classify execution gap percentage into a liquidity tier using configurable thresholds:
 * - Deep: < 1% (including negative gaps where quote exceeds spot reference)
 * - Moderate: 1% to < 5%
 * - Thin: 5% to < 25%
 * - Severe: 25%+
 */
export function classifyLiquidityTier(
  gapPct: number | Decimal,
  thresholds: LiquidityThresholds = DEFAULT_VALUATION_CONFIG.liquidity
): LiquidityTier {
  const pct = new Decimal(gapPct);
  if (pct.lt(thresholds.deepMaxExclusivePct)) {
    return 'Deep';
  }
  if (pct.lt(thresholds.moderateMaxExclusivePct)) {
    return 'Moderate';
  }
  if (pct.lt(thresholds.thinMaxExclusivePct)) {
    return 'Thin';
  }
  return 'Severe';
}

/**
 * Determine whether a quote route should carry the Fragmented tag (3+ pools by default).
 */
export function isFragmentedRoute(
  poolCount: number,
  thresholds: LiquidityThresholds = DEFAULT_VALUATION_CONFIG.liquidity
): boolean {
  return Number.isFinite(poolCount) && poolCount >= thresholds.fragmentedMinPools;
}
