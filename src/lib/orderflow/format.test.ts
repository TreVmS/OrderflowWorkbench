import { describe, expect, it } from 'vitest';
import { fmtQty } from './format';
describe('footprint base quantity', () => {
  it('formats billion-unit altcoin volumes without million overflow', () => {
    expect(fmtQty(6_901_100_000)).toBe('6.90B');
    expect(fmtQty(-12_300_000_000)).toBe('-12.3B');
    expect(fmtQty(474_700_000)).toBe('474.7M');
  });
  it('preserves small quantities for BTC and fractional assets', () => {
    expect(fmtQty(0.00041)).toBe('0.00041');
    expect(fmtQty(0)).toBe('0');
  });
});
