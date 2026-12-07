import Decimal from 'decimal.js';
import type { SellSize } from './types';

/**
 * Convert integer base units (string or bigint) and token decimals into a Decimal whole-token amount.
 */
export function baseUnitsToDecimal(rawAmount: string | bigint, decimals: number): Decimal {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new RangeError(`Invalid token decimals: ${decimals}`);
  }
  const rawStr = typeof rawAmount === 'bigint' ? rawAmount.toString() : rawAmount.trim();
  if (!/^\d+$/.test(rawStr)) {
    throw new RangeError(`Invalid integer base unit amount: ${rawStr}`);
  }
  if (decimals === 0) {
    return new Decimal(rawStr);
  }
  const divisor = new Decimal(10).pow(decimals);
  return new Decimal(rawStr).div(divisor);
}

/**
 * Convert integer base units and decimals to a plain JS number for display formatting.
 */
export function baseUnitsToNumber(rawAmount: string | bigint, decimals: number): number {
  return baseUnitsToDecimal(rawAmount, decimals).toNumber();
}

/**
 * Compute exact integer base units for a percentage sell size (25, 50, 75, 100) using floor division.
 * Never uses floating-point arithmetic.
 */
export function scaleRawAmountBySellSize(rawAmount: string | bigint, sellSize: SellSize): bigint {
  const raw = typeof rawAmount === 'bigint' ? rawAmount : BigInt(rawAmount.trim());
  if (raw < 0n) {
    throw new RangeError('Raw token amount cannot be negative');
  }
  if (sellSize === 100) return raw;
  return (raw * BigInt(sellSize)) / 100n;
}

/**
 * Sum two non-negative base-unit integer strings cleanly (e.g. merging native SOL + wSOL).
 */
export function sumRawAmounts(a: string | bigint, b: string | bigint): string {
  const left = typeof a === 'bigint' ? a : BigInt(a.trim());
  const right = typeof b === 'bigint' ? b : BigInt(b.trim());
  if (left < 0n || right < 0n) {
    throw new RangeError('Raw token amounts cannot be negative');
  }
  return (left + right).toString();
}

/**
 * Multiply whole-token balance (from integer base units + decimals) by unit USD price using Decimal.
 */
export function computeReferenceUsd(
  rawAmount: string | bigint,
  decimals: number,
  unitPriceUsd: number | string | Decimal
): Decimal {
  const wholeTokens = baseUnitsToDecimal(rawAmount, decimals);
  return wholeTokens.mul(new Decimal(unitPriceUsd));
}
