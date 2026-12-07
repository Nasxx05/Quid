import Decimal from 'decimal.js';
import { USDC_MINT } from './address';
import {
  DEFAULT_VALUATION_CONFIG,
  type DustSummary,
  type TokenHolding,
} from './types';

/**
 * Determine whether a holding qualifies as dust (under $1 reference value by default).
 * - Unpriced holdings (referenceUsd === null) are NOT dust — they are Unquoted.
 * - USDC is already cash (face value, no swap needed), so it is not grouped as unquoted dust.
 */
export function isDustHolding(
  holding: Pick<TokenHolding, 'referenceUsd' | 'mintAddress' | 'noSwapNeeded'>,
  dustThresholdUsd: number = DEFAULT_VALUATION_CONFIG.dustThresholdUsd
): boolean {
  if (holding.referenceUsd === null) return false;
  if (holding.noSwapNeeded || holding.mintAddress === USDC_MINT) return false;
  return new Decimal(holding.referenceUsd).lt(dustThresholdUsd);
}

/**
 * Partition holdings into actionable (non-dust) holdings and a grouped DustSummary.
 */
export function groupDustHoldings(
  holdings: TokenHolding[],
  dustThresholdUsd: number = DEFAULT_VALUATION_CONFIG.dustThresholdUsd
): { nonDust: TokenHolding[]; dust: DustSummary } {
  const nonDust: TokenHolding[] = [];
  const dustHoldings: TokenHolding[] = [];
  let totalRef = new Decimal(0);

  for (const h of holdings) {
    if (h.isDust || isDustHolding(h, dustThresholdUsd)) {
      const normalized: TokenHolding = {
        ...h,
        isDust: true,
        quoteStatus: 'Unquoted',
        liquidity: null,
        fragmented: false,
        statusNote:
          h.statusNote ??
          `Dust balance under $${dustThresholdUsd.toFixed(0)} — grouped and not quoted`,
      };
      dustHoldings.push(normalized);
      if (normalized.referenceUsd !== null) {
        totalRef = totalRef.plus(normalized.referenceUsd);
      }
    } else {
      nonDust.push(h);
    }
  }

  return {
    nonDust,
    dust: {
      count: dustHoldings.length,
      totalReferenceUsd: totalRef.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
      symbols: dustHoldings.map((d) => d.symbol),
      holdings: dustHoldings,
    },
  };
}
