import { describe, expect, it } from "vitest";
import { heatmapLevel, heatmapScale } from "./heatmapScale";

describe("heatmapScale", () => {
  it("keeps typical book levels below white at the default gain", () => {
    const values = Array.from({ length: 1000 }, (_, index) => 10 * 1000 ** (index / 999));
    const { low, high, peak } = heatmapScale(values);
    const median = values[500];

    expect(heatmapLevel(median, low, high, peak, 1.6)).toBeLessThan(0.85);
    expect(heatmapLevel(high, low, high, peak, 1.6)).toBe(0.84);
    expect(heatmapLevel(peak, low, high, peak, 1.6)).toBe(1);
  });

  it("bounds large-window percentile error while preserving the exact peak", () => {
    const values = Array.from({ length: 100_000 }, (_, index) => 1 + (index / 99_999) * 999);
    const exact = [...values].sort((a, b) => a - b);
    const result = heatmapScale(values);
    const maxLogBinWidth = Math.log1p(1_000) / 4_096;

    expect(result.peak).toBe(1_000);
    expect(Math.log(exact[Math.floor((exact.length - 1) * 0.1)] / result.low)).toBeLessThan(maxLogBinWidth * 1.1);
    expect(Math.log(result.high / exact[Math.floor((exact.length - 1) * 0.975)])).toBeLessThan(maxLogBinWidth * 1.1);
  });

  it("handles empty, invalid, and uniform quantities", () => {
    expect(heatmapScale([Number.NaN, Infinity, 0])).toEqual({ low: 0, high: 1, peak: 1 });
    expect(heatmapLevel(10, 10, 10, 10, 1.6)).toBe(0.52);
    expect(heatmapLevel(-1, 0, 10, 10, 1.6)).toBe(0);
  });

  it("keeps tied upper-percentile liquidity below pure white", () => {
    const values = [...Array(90).fill(1), ...Array(10).fill(100)];
    const { low, high, peak } = heatmapScale(values);

    expect(high).toBe(100);
    expect(heatmapLevel(100, low, high, peak, 1.6)).toBe(0.84);
  });

  it("still highlights rare walls when the percentile range is tied", () => {
    const values = [...Array(98).fill(1), ...Array(2).fill(100)];
    const { low, high, peak } = heatmapScale(values);

    expect(low).toBe(high);
    expect(heatmapLevel(1, low, high, peak, 1.6)).toBe(0.52);
    expect(heatmapLevel(100, low, high, peak, 1.6)).toBe(1);
  });
});

describe("heatmap legend thresholds", () => {
  it("names the top 1/5/10/20% by rank", async () => {
    const { heatmapTopThresholds } = await import("./heatmapScale");
    const values = Array.from({ length: 1000 }, (_, i) => i + 1);
    expect(heatmapTopThresholds(values)).toEqual([990, 950, 900, 800]);
    expect(heatmapTopThresholds([0, -1, NaN])).toEqual([0, 0, 0, 0]);
  });
});
