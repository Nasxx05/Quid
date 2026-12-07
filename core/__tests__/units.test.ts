import { describe, expect, it } from 'vitest';
import {
  baseUnitsToDecimal,
  baseUnitsToNumber,
  computeReferenceUsd,
  scaleRawAmountBySellSize,
  sumRawAmounts,
} from '../units';

describe('core/units', () => {
  it('converts integer base units to Decimal without float rounding errors', () => {
    // 0.1 + 0.2 style exact decimal precision
    expect(baseUnitsToDecimal('15000000000', 9).toString()).toBe('15');
    expect(baseUnitsToDecimal('615673100', 6).toString()).toBe('615.6731');
    expect(baseUnitsToDecimal('14500', 0).toString()).toBe('14500');
    expect(baseUnitsToNumber('123456789', 6)).toBe(123.456789);
  });

  it('scales raw integer base units cleanly using exact floor division', () => {
    expect(scaleRawAmountBySellSize('1000000000', 25)).toBe(250000000n);
    expect(scaleRawAmountBySellSize('1000000000', 50)).toBe(500000000n);
    expect(scaleRawAmountBySellSize('1000000000', 75)).toBe(750000000n);
    expect(scaleRawAmountBySellSize('1000000000', 100)).toBe(1000000000n);

    // Odd integer division floors cleanly without rounding up past available balance
    expect(scaleRawAmountBySellSize('101', 25)).toBe(25n);
    expect(scaleRawAmountBySellSize('3', 50)).toBe(1n);
  });

  it('sums base-unit amounts cleanly and rejects negative or invalid inputs', () => {
    expect(sumRawAmounts('12000000000', '3000000000')).toBe('15000000000');
    expect(() => sumRawAmounts('-1', '10')).toThrow();
    expect(() => baseUnitsToDecimal('12.34', 6)).toThrow();
    expect(() => baseUnitsToDecimal('100', 19)).toThrow();
  });

  it('computes reference USD via Decimal multiplication', () => {
    const ref = computeReferenceUsd('615673100', 6, 1.04);
    expect(ref.toFixed(6)).toBe('640.300024');
  });
});
