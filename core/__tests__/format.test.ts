import { describe, expect, it } from 'vitest';
import {
  formatSignedGapPct,
  formatSignedGapUsd,
  formatTokenAmount,
  formatUsd,
  formatUtcTimestamp,
  getSellSizeExplanation,
} from '../format';
import { computeTotals } from '../valuation';
import { BASE_HOLDINGS, DUST_BONK_HOLDING } from '../../providers/fixtures/data';

describe('core/format', () => {
  it('formats USD amounts, signed gaps, percentages, token amounts, and UTC timestamps', () => {
    expect(formatUsd(1234.5)).toBe('$1,234.50');
    expect(formatUsd(1234.5, false)).toBe('$1,235');

    expect(formatSignedGapUsd(305.14)).toBe('−$305.14');
    expect(formatSignedGapUsd(-4.2)).toBe('+$4.20');
    expect(formatSignedGapUsd(0)).toBe('$0.00');

    expect(formatSignedGapPct(-4.5)).toBe('-4.5%');
    expect(formatSignedGapPct(12.34)).toBe('12.3%');
    expect(formatSignedGapPct(0)).toBe('0.0%');

    expect(formatTokenAmount(1500)).toBe('1,500.00');
    expect(formatTokenAmount(0.004567)).toBe('0.004567');
    expect(formatTokenAmount(15.25)).toBe('15.25');

    expect(formatUtcTimestamp('2026-12-03T09:54:12.000Z')).toBe('Dec 3, 2026 · 09:54 UTC');
    expect(formatUtcTimestamp('not-a-date')).toBe('not-a-date');
  });

  it('produces size-specific explanations including empty and negative-gap cases', () => {
    const dust = {
      count: 1,
      totalReferenceUsd: 0.42,
      symbols: ['BONK'],
      holdings: [DUST_BONK_HOLDING],
    };

    const t25 = computeTotals(BASE_HOLDINGS, 25, dust);
    expect(getSellSizeExplanation(t25, BASE_HOLDINGS)).toContain('Selling 25%');

    const t100 = computeTotals(BASE_HOLDINGS, 100, dust);
    expect(getSellSizeExplanation(t100, BASE_HOLDINGS)).toContain('PEBL');

    const emptyTotals = computeTotals([], 100);
    expect(getSellSizeExplanation(emptyTotals, [])).toMatch(/No quoted holdings/i);

    const negativeTotals = { ...t100, executionGapUsd: -12.5, executionGapPct: -1.2 };
    expect(getSellSizeExplanation(negativeTotals, BASE_HOLDINGS)).toMatch(/exceed spot reference/i);
  });
});
