import { describe, expect, it } from "vitest";
import { changedTradePlan, readTradeScenario, tradePlanEvidence } from "./tradePlanEvidence";
import type { TradePlanRow } from "./types";

const row: TradePlanRow = { take: 105, r_multiple: 2, p_take: 0, p_stop: 0, p_timeout: 1, expected_r: 0 };

describe("Trade Plan denominators and evidence", () => {
  it("keeps the billing alias independent of the actual structured outcome", () => {
    expect(readTradeScenario({ plan: "explore" })).toBeUndefined();
    expect(readTradeScenario({ plan: { p_take: 0 } })).toBeUndefined();
    expect(readTradeScenario({ plan: row })).toBe(row);
    expect(readTradeScenario({ scenario_outcome: row, plan: "explore" })).toBe(row);
    expect(readTradeScenario({ scenario_outcome: "garbage", plan: row })).toBeUndefined();
  });
  it("distinguishes no simulated entries from real zero take/stop and 100% timeout", () => {
    expect(tradePlanEvidence(10000, 0, row)).toEqual({ total: 10000, filled: 0, fill: 0,
      take: null, stop: null, timeout: null, state: "no-entry" });
    expect(tradePlanEvidence(10000, 1, row)).toEqual({ total: 10000, filled: 10000, fill: 1,
      take: 0, stop: 0, timeout: 1, state: "complete" });
  });

  it("does not compute a complementary timeout or round weighted outcomes to counts", () => {
    expect(tradePlanEvidence(3333, 2441 / 3333, { ...row, p_take: .32, p_stop: .68, p_timeout: null }))
      .toMatchObject({ filled: 2441, take: .32, stop: .68, timeout: null, state: "incomplete" });
    expect(tradePlanEvidence(10000, .5, { ...row, p_take: .30, p_stop: .55, p_timeout: .30 }).state).toBe("incomplete");
    expect(tradePlanEvidence(3333, .31, row).filled).toBeNull();
    expect(tradePlanEvidence(null, undefined, row).state).toBe("incomplete");
    expect(tradePlanEvidence(10000, .4, { ...row, p_take: NaN }).take).toBeNull();
  });

  it("compares the accepted request to the entire draft, not just its instrument", () => {
    const request = { symbol: "BTCUSDT", side: "long" as const, entry_pct: null, stop_pct: 1, take_pct: 2, horizon: "24h" };
    expect(changedTradePlan(request, { ...request, entry_pct: undefined })).toBe(false);
    for (const change of [{ symbol: "ETHUSDC" }, { entry_pct: -50 }, { stop_pct: 4 }, { take_pct: 10 },
      { side: "short" as const }, { horizon: "1h" }]) expect(changedTradePlan(request, { ...request, ...change })).toBe(true);
  });
});
