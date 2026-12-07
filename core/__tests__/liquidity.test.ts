import { describe, expect, it } from 'vitest';
import { classifyLiquidityTier, isFragmentedRoute } from '../liquidity';

describe('core/liquidity', () => {
  it('classifies default liquidity thresholds accurately', () => {
    expect(classifyLiquidityTier(-1.5)).toBe('Deep');
    expect(classifyLiquidityTier(0)).toBe('Deep');
    expect(classifyLiquidityTier(0.99)).toBe('Deep');

    expect(classifyLiquidityTier(1)).toBe('Moderate');
    expect(classifyLiquidityTier(4.99)).toBe('Moderate');

    expect(classifyLiquidityTier(5)).toBe('Thin');
    expect(classifyLiquidityTier(24.99)).toBe('Thin');

    expect(classifyLiquidityTier(25)).toBe('Severe');
    expect(classifyLiquidityTier(64.07)).toBe('Severe');
  });

  it('supports configurable liquidity thresholds', () => {
    const custom = {
      deepMaxExclusivePct: 0.5,
      moderateMaxExclusivePct: 2,
      thinMaxExclusivePct: 10,
      fragmentedMinPools: 4,
    };

    expect(classifyLiquidityTier(0.4, custom)).toBe('Deep');
    expect(classifyLiquidityTier(0.5, custom)).toBe('Moderate');
    expect(classifyLiquidityTier(2, custom)).toBe('Thin');
    expect(classifyLiquidityTier(10, custom)).toBe('Severe');

    expect(isFragmentedRoute(3, custom)).toBe(false);
    expect(isFragmentedRoute(4, custom)).toBe(true);
  });

  it('tags routes splitting across 3+ pools as Fragmented by default', () => {
    expect(isFragmentedRoute(0)).toBe(false);
    expect(isFragmentedRoute(1)).toBe(false);
    expect(isFragmentedRoute(2)).toBe(false);
    expect(isFragmentedRoute(3)).toBe(true);
    expect(isFragmentedRoute(5)).toBe(true);
  });
});
