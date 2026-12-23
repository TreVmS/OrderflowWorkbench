import { describe, expect, it } from "vitest";
import type { LiquidationHorizon } from "./types";
import { leverageCell, liquidationDraftChanged, liquidationLeverages, liquidationPaths, liquidationPercent,
  liquidationProbabilityRuns, liquidationQuote, liquidationUtc } from "./liquidationEvidence";

const first: LiquidationHorizon = { horizon: "1h", paths: 10_000, p_liquidation: 0, distance_sigma: 15,
  leverage_grid: [{ leverage: 15, p_liquidation: 0, liquidation_price: 95 },
    { leverage: 10, p_liquidation: 0.06, liquidation_price: 90 }],
  max_leverage_p1: 15, max_leverage_p5: 15 };

describe("Liquidation scenario evidence", () => {
  it("uses the last submitted side, levels and model parameters until another run", () => {
    const draft = { symbol: "BTCUSDT", side: "long" as const, leverage: 10, entry: null, stop: null,
      maintenance_margin: .005, closing_fee: .0005 };
    expect(liquidationDraftChanged({ ...draft, entry: undefined, stop: undefined }, draft)).toBe(false);
    for (const change of [{ symbol: "ETHUSDC" }, { leverage: 15 }, { stop: 98 }, { entry: 100 },
      { maintenance_margin: .008 }, { closing_fee: .001 }, { side: "short" as const }]) {
      expect(liquidationDraftChanged(draft, { ...draft, ...change })).toBe(true);
    }
  });

  it("uses each horizon's sample and reports missing, zero and small fractions separately", () => {
    expect([10000, 3333, 1428, 0, null, NaN].map(liquidationPaths)).toEqual(["10,000", "3,333", "1,428", "—", "—", "—"]);
    expect([0, .000004, .0001, .0231, 1, undefined, NaN, 1.4].map((p) => liquidationPercent(p)))
      .toEqual(["0.00%", "<0.01%", "0.01%", "2.31%", "100.00%", "—", "—", "—"]);
    expect(liquidationQuote("ETHUSDC")).toBe("USDC");
    expect(liquidationQuote("BTCUSDT")).toBe("USDT");
    expect(liquidationQuote("BTC")).toBeNull();
    expect(liquidationUtc(Date.UTC(2026, 11, 21, 8))).toBe("2026-12-21 08:00 UTC");
    expect(liquidationUtc(null)).toBeNull();
  });

  it("looks up probabilities by leverage and never treats missing levels as modelled zeros", () => {
    const second = { ...first, horizon: "4h", leverage_grid: [{ leverage: 10, p_liquidation: .8, liquidation_price: 90 }] };
    expect(liquidationLeverages([first, second])).toEqual([10, 15]);
    expect(leverageCell(first, 15)).toBe(0);
    expect(leverageCell(second, 15)).toBeNull();
    expect(leverageCell(second, 10)).toBe(.8);
  });

  it("keeps a genuine zero point and does not bridge an absent horizon", () => {
    expect(liquidationProbabilityRuns([0, null, .04, .1, undefined, .99])).toEqual([
      [{ index: 0, value: 0 }], [{ index: 2, value: .04 }, { index: 3, value: .1 }], [{ index: 5, value: .99 }],
    ]);
  });
});
