import { describe, expect, it } from "vitest";
import {
  currentOpenInterest,
  isLiveOpenInterestFresh,
  oneHourOpenInterestChange,
  openInterestAgeMinutes,
  pointTimestamp,
  type OpenInterestPoint,
} from "./derivatives";

describe("open-interest source freshness", () => {
  const now = Date.parse("2026-10-01T00:20:00Z");
  const history: OpenInterestPoint[] = [
    { ts: "2026-09-30T23:15:00Z", open_interest_value: 100 },
    { ts: "2026-10-01T00:00:00Z", open_interest_value: 110 },
  ];

  it("ignores realtime totals without a fresh OI timestamp", () => {
    expect(isLiveOpenInterestFresh({ open_interest_value: 120, as_of: "2026-10-01T00:19:00Z" }, now)).toBe(false);
    expect(currentOpenInterest({ open_interest_value: 120 }, history, now)).toEqual({
      value: 110,
      at: Date.parse("2026-10-01T00:00:00Z"),
      live: false,
    });
  });

  it("accepts a fresh OI value and retains source coverage metadata", () => {
    const live = {
      open_interest_value: 120,
      open_interest_as_of: "2026-10-01T00:15:00Z",
      open_interest_sources: 4,
      open_interest_expected_sources: 5,
    };
    expect(isLiveOpenInterestFresh(live, now)).toBe(true);
    expect(currentOpenInterest(live, history, now)).toEqual({
      value: 120,
      at: Date.parse("2026-10-01T00:15:00Z"),
      live: true,
    });
  });

  it("parses millisecond and ISO history timestamps", () => {
    expect(pointTimestamp({ timestamp: now })).toBe(now);
    expect(pointTimestamp({ ts: "2026-10-01T00:00:00Z" })).toBe(Date.parse("2026-10-01T00:00:00Z"));
  });
});

describe("open-interest change window", () => {
  it("compares against the nearest stored point at or before one hour", () => {
    const history: OpenInterestPoint[] = [
      { ts: "2026-09-30T22:50:00Z", open_interest_value: 90 },
      { ts: "2026-09-30T23:15:00Z", open_interest_value: 100 },
      { ts: "2026-10-01T00:00:00Z", open_interest_value: 110 },
    ];
    expect(oneHourOpenInterestChange(history, Date.parse("2026-10-01T00:15:00Z"), 110)).toBeCloseTo(10);
  });

  it("does not report a one-hour change when the baseline is too far away", () => {
    const history: OpenInterestPoint[] = [{ ts: "2026-09-30T22:30:00Z", open_interest_value: 100 }];
    expect(oneHourOpenInterestChange(history, Date.parse("2026-10-01T00:00:00Z"), 110)).toBeNull();
  });

  it("reports the historical age in minutes", () => {
    expect(openInterestAgeMinutes(Date.parse("2026-10-01T00:00:00Z"), Date.parse("2026-10-01T00:20:59Z"))).toBe(20);
  });
});
