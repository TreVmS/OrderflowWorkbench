import { describe, expect, it } from "vitest";
import { correction, dominantSide, fmtComponentRaw, sideShares, stressLevel, topSymbols, type StressWindow } from "./marketStress";

const w = (over: Partial<StressWindow> = {}): StressWindow => ({
  range: { from: "2026-11-02T08:00:00Z", to: "2026-11-02T08:57:00Z" },
  buckets: 12,
  observed_events: 100,
  estimated_events: 160,
  observed_notional: 1e6,
  estimated_notional: 1.6e6,
  coverage: 0.625,
  long_estimated_notional: 1.2e6,
  short_estimated_notional: 0.4e6,
  long_share: 0.75,
  saturated_minutes: 0,
  by_venue: {},
  percentile: 97,
  percentile_sample: 8000,
  independent_windows: 666,
  oi_usd: 1e10,
  liq_to_oi_bp: 1.6,
  turnover_usd: 1e9,
  liq_to_turnover_pct: 0.16,
  oi_change_pct: -1,
  median_price_change_pct: -2,
  btc_price_change_pct: -1.5,
  bars_to: null,
  top: [{ symbol: "BTCUSDT" } as StressWindow["top"][number], { symbol: "ETHUSDT" } as StressWindow["top"][number]],
  age_secs: 5,
  ...over,
});

describe("market stress helpers", () => {
  it("grades percentiles", () => {
    expect(stressLevel(null)).toBeNull();
    expect(stressLevel(10)).toBe("quiet");
    expect(stressLevel(50)).toBe("normal");
    expect(stressLevel(85)).toBe("elevated");
    expect(stressLevel(96)).toBe("high");
    expect(stressLevel(99.5)).toBe("extreme");
  });

  it("splits sides by estimated notional", () => {
    expect(sideShares(w())).toEqual({ long: 75, short: 25 });
    expect(dominantSide(w())).toBe("long");
    expect(dominantSide(w({ long_estimated_notional: 1, short_estimated_notional: 1 }))).toBe("both");
    expect(sideShares(w({ long_estimated_notional: 0, short_estimated_notional: 0 }))).toBeNull();
  });

  it("reports the coverage correction and the selection", () => {
    expect(correction(w())).toBeCloseTo(1.6);
    expect(correction(w({ observed_notional: 0 }))).toBeNull();
    expect(topSymbols(w(), 1)).toEqual(["BTCUSDT"]);
    expect(topSymbols(undefined)).toEqual([]);
  });

  it("formats component units", () => {
    expect(fmtComponentRaw({ id: "breadth", raw: 0.8 })).toBe("80%");
    expect(fmtComponentRaw({ id: "positioning", raw: 0.0123 })).toBe("1.23%");
    expect(fmtComponentRaw({ id: "funding", raw: null })).toBe("—");
  });
});
