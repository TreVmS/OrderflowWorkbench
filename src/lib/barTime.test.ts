import { describe, expect, it } from "vitest";
import { barTimeframeSec, historyFromIso } from "@/lib/barTime";

describe("historyFromIso", () => {
  it("covers limit bars for the timeframe", () => {
    const from = Date.parse(historyFromIso("5m", 12, 0));
    const spanMin = (Date.now() - from) / 60_000;
    expect(spanMin).toBeGreaterThanOrEqual(12 * 5 - 0.1);
    expect(spanMin).toBeLessThanOrEqual(12 * 5 + 0.1);
  });

  it("pads extra bars so alignment has headroom", () => {
    const tight = Date.parse(historyFromIso("1h", 10, 0));
    const padded = Date.parse(historyFromIso("1h", 10, 4));
    expect(padded).toBeLessThan(tight);
    expect((tight - padded) / 3600_000).toBeCloseTo(4, 5);
  });
});

describe("barTimeframeSec", () => {
  it("parses common chart intervals", () => {
    expect(barTimeframeSec("1m")).toBe(60);
    expect(barTimeframeSec("5m")).toBe(300);
    expect(barTimeframeSec("4h")).toBe(14_400);
    expect(barTimeframeSec("1d")).toBe(86_400);
  });
});
