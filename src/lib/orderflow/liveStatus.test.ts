import { describe, expect, it } from "vitest";
import { isRecentEvent, LIVE_DATA_MAX_AGE_MS } from "./liveStatus";

describe("live event freshness", () => {
  const now = 1_000_000;

  it("rejects absent and invalid timestamps", () => {
    expect(isRecentEvent(null, now)).toBe(false);
    expect(isRecentEvent(Number.NaN, now)).toBe(false);
  });

  it("accepts events at the freshness boundary and current time", () => {
    expect(isRecentEvent(now, now)).toBe(true);
    expect(isRecentEvent(now - LIVE_DATA_MAX_AGE_MS, now)).toBe(true);
  });

  it("rejects old and future events", () => {
    expect(isRecentEvent(now - LIVE_DATA_MAX_AGE_MS - 1, now)).toBe(false);
    expect(isRecentEvent(now + 1, now)).toBe(false);
  });
});
