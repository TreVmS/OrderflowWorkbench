import { describe, expect, it } from "vitest";
import { foldTapeIntoState, organismStateFromTicker, parseBybitTrades } from "./marketOrganism";

describe("organismStateFromTicker", () => {
  it("maps high volume and small move to absorption", () => {
    const state = organismStateFromTicker({
      lastPrice: 70_000,
      price24hPcnt: 0.001,
      high24: 70_200,
      low24: 69_800,
      turnover24: 4e10,
      bid1Size: 80,
      ask1Size: 20,
    });
    expect(state).not.toBeNull();
    expect(state!.absorption).toBeGreaterThan(0.55);
    expect(state!.buyPressure).toBeGreaterThan(0.7);
    expect(Math.abs(state!.priceVelocity)).toBeLessThan(0.2);
  });

  it("maps a strong up-day to TREND_UP with displacement", () => {
    const state = organismStateFromTicker({
      lastPrice: 70_000,
      price24hPcnt: 0.06,
      high24: 71_000,
      low24: 65_000,
      turnover24: 2e10,
      bid1Size: 40,
      ask1Size: 40,
      prevPrice1h: 69_000,
    });
    expect(state?.regime).toBe("TREND_UP");
    expect(state!.hurst).toBeGreaterThan(0.5);
    expect(state!.priceVelocity).toBeGreaterThan(0.4);
  });
});

describe("foldTapeIntoState", () => {
  it("turns a buy burst with no price move into absorption + pulse", () => {
    const base = organismStateFromTicker({
      lastPrice: 70_000,
      price24hPcnt: 0,
      high24: 70_100,
      low24: 69_900,
      turnover24: 1e9,
      bid1Size: 10,
      ask1Size: 10,
    })!;
    const trades = parseBybitTrades([
      { execId: "1", price: "70000", size: "12", side: "Buy", time: "2" },
      { execId: "2", price: "70001", size: "9", side: "Buy", time: "1" },
      { execId: "3", price: "70000", size: "1", side: "Sell", time: "0" },
    ]);
    const folded = foldTapeIntoState(base, trades, [{ price: 69999, size: 40 }], [{ price: 70001, size: 8 }]);
    expect(folded.pulse).toBeGreaterThan(0.2);
    expect(folded.pulseSide).toBeGreaterThan(0.4);
    expect(folded.absorption).toBeGreaterThan(0.35);
    expect(folded.liquidityImbalance).toBeGreaterThan(0);
  });
});
