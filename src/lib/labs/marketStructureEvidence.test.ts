import { describe, expect, it } from "vitest";
import type { BetaRow, MarketStructureResult } from "./types";
import { marketCoefficientLabel, marketStructureEvidence } from "./marketStructureEvidence";

const row = (symbol: string, vol_ann_pct: number, coverage = 1): BetaRow => ({
  symbol, vol_ann_pct, coverage, cluster: 0, beta: null, beta_se: null, corr: 0, r2: 0, idio_vol_ann_pct: 0,
  beta_up: null, beta_down: null, beta_calm: null, beta_stress: null, corr_calm: null, corr_stress: null,
});
const legacy: MarketStructureResult = { status: "ok", version: "1.0", panel_age_s: 2, window: "24h", resolution: "1h",
  universe: 3, loaded: 3, observations: 24, symbols: ["BTCUSDT", "ORTHUSDT", "FLATUSDT"], matrix: [[1,0,0],[0,1,0],[0,0,1]],
  betas: [row("BTCUSDT",22),row("ORTHUSDT",13,22 / 24),row("FLATUSDT",0)], mean_pairwise_corr: 0, mean_corr_to_btc: 0 };

describe("Market Structure support", () => {
  it("shows legacy per-asset support but does not pass off a compatibility zero as an estimate", () => {
    const view = marketStructureEvidence(legacy);
    expect(view.observedRange).toEqual([22, 24]);
    expect(view.fillRange).toEqual([0, 2]);
    expect(view.support("ORTHUSDT")).toEqual({ observed: 22, zeroFilled: 2, variable: true });
    expect(marketCoefficientLabel(view.at("BTCUSDT","ORTHUSDT"))).toBe("0.00");
    expect(marketCoefficientLabel(view.at("BTCUSDT","FLATUSDT"))).toBe("Undefined: zero variation");
    expect(view.pairwise).toEqual({ n: 1, mean: null });
  });

  it("accepts a measured zero from the new summary and does not invent an exact overlap", () => {
    const view = marketStructureEvidence({ ...legacy, evidence: { version: 1, gap_fill: "zero", grid_intervals: 24,
      series: [{ symbol: "ORTHUSDT", observed_returns: 23, zero_filled_returns: 1, correlation_defined: true }],
      pairwise_pairs: 1, mean_pairwise_corr: 0, btc_pairs: 1, mean_corr_to_btc: 0 } });
    expect(view.pairwise).toEqual({ n: 1, mean: 0 });
    expect(view.againstBtc).toEqual({ n: 1, mean: 0 });
    expect(view.support("ORTHUSDT")).toEqual({ observed: 23, zeroFilled: 1, variable: true });
    expect(view.at("BTCUSDT","UNKNOWN")).toEqual({ kind: "unavailable" });
  });

  it("keeps a solo instrument or unknown coverage out of a false mean/zero", () => {
    const solo = marketStructureEvidence({ ...legacy, symbols: ["BTCUSDT"], matrix: [[1]], betas: [row("BTCUSDT",22)] });
    expect(solo.pairwise).toEqual({ n: 0, mean: null });
    const absent = marketStructureEvidence({ ...legacy, betas: undefined });
    expect(absent.support("BTCUSDT")).toEqual({ observed: null, zeroFilled: null, variable: null });
    expect(absent.observedRange).toBeNull();
  });
});
