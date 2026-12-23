import { describe, expect, it } from "vitest";
import type { FundingCarryVenue } from "./types";
import { FUNDING_TAPE_WINDOW_MS, fundingInputAge, fundingTapeRow, fundingUSD, fundingUTC, nextReportedFunding } from "./fundingCarryPresentation";

const H = 3_600_000;
const NOW = Date.UTC(2026, 11, 21, 8);
const row: FundingCarryVenue = {
  venue: "bybit", available: true, interval_hours: 8, settlements: 30,
  last_settled_at: NOW - 4 * H, next_funding_time: NOW + 4 * H,
  position_carry_next_settlement: -12543.21, position_carry_per_day: -37629.63,
};

describe("Funding Carry time and USD evidence", () => {
  it("keeps the offered timestamp and possible conditional sequence separate", () => {
    const plan = fundingTapeRow(row, NOW);
    expect(plan.state).toBe("in-window");
    expect(plan.reportedAt).toBe(NOW + 4 * H);
    expect(plan.projected).toEqual([NOW + 12 * H, NOW + 20 * H]);
    expect(plan.lastSettledAt).toBe(NOW - 4 * H);
    expect(fundingUTC(plan.reportedAt!)).toBe("2026-12-21 12:00 UTC");
    expect(fundingInputAge(plan.lastSettledAt!, NOW)).toBe("4h 0m ago");
    expect(fundingInputAge(plan.reportedAt!, NOW)).toBe("ahead of device clock");
  });

  it("never advances a passed or absent time by guessing the cadence", () => {
    const old = fundingTapeRow({ ...row, venue: "binance", next_funding_time: NOW - 10 * H }, NOW);
    const crossed = fundingTapeRow(row, NOW + 4 * H);
    const missing = fundingTapeRow({ ...row, next_funding_time: null }, NOW);
    const malformed = fundingTapeRow({ ...row, next_funding_time: Math.floor(NOW / 1000) }, NOW);
    const future = fundingTapeRow({ ...row, next_funding_time: NOW + FUNDING_TAPE_WINDOW_MS + 1 }, NOW);
    expect([old.state, crossed.state, missing.state, malformed.state, future.state])
      .toEqual(["passed", "passed", "not-reported", "not-reported", "after-window"]);
    for (const x of [old, crossed, missing, malformed, future]) expect(x.projected).toEqual([]);
    expect(nextReportedFunding([old, crossed, missing])).toBeNull();
    expect(nextReportedFunding([old, future, fundingTapeRow(row, NOW)])?.reportedAt).toBe(NOW + 4 * H);
    expect(nextReportedFunding([old, future])?.reportedAt).toBe(future.reportedAt);
  });

  it("distinguishes a valid forecast of zero, old omitted amounts and unavailable history", () => {
    const nil = fundingTapeRow({ ...row, position_carry_next_settlement: undefined, position_carry_per_day: null }, NOW);
    const neutral = fundingTapeRow({ ...row, position_carry_next_settlement: -0, position_carry_per_day: 0 }, NOW);
    const invalid = fundingTapeRow({ ...row, available: false }, NOW);
    expect(nil).toMatchObject({ modelPerSettlement: null, modelPerDay: null, projected: [], state: "in-window" });
    expect(neutral).toMatchObject({ modelPerSettlement: 0, modelPerDay: 0 });
    expect(neutral.projected).toHaveLength(2);
    expect(invalid).toMatchObject({ modelPerSettlement: null, modelPerDay: null, lastSettledAt: null, projected: [] });
    expect(fundingUSD(nil.modelPerSettlement)).toBe("—");
    expect(fundingUSD(neutral.modelPerSettlement)).toBe("0.00 USD");
    expect(fundingUSD(row.position_carry_next_settlement)).toBe("−12,543.21 USD");
    expect(fundingUSD(10000,false)).toBe("10,000.00 USD");
    expect(fundingUSD(0.0003)).toBe("+0.0003 USD");
  });

  it("reports bounded repeats explicitly and never spins on a malformed interval", () => {
    const many = fundingTapeRow({ ...row, interval_hours: 0.25, next_funding_time: NOW + H }, NOW);
    expect(many.possibleRepeats).toBe(92);
    expect(many.projected).toHaveLength(24);
    expect(many.projected.at(-1)).toBe(NOW + 7 * H);
    for (const hours of [null, 0, -8, 1e-20, NaN, Infinity]) {
      expect(fundingTapeRow({ ...row, interval_hours: hours }, NOW).projected).toEqual([]);
    }
  });
});
