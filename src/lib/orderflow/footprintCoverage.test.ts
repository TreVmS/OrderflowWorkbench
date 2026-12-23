import { describe, expect, it } from "vitest";
import { MINUTE_MS, summarizeSharedMinuteGaps } from "./footprint";

describe("shared minute coverage", () => {
  const start = Math.floor(1_000_000_000_000 / MINUTE_MS) * MINUTE_MS;

  it("counts only gaps bracketed by stored market activity", () => {
    const present = new Set([start, start + 4 * MINUTE_MS, start + 7 * MINUTE_MS]);
    expect(summarizeSharedMinuteGaps(present, start, start + 8 * MINUTE_MS)).toEqual({
      minutes: 5,
      gaps: 2,
      longestMinutes: 3,
    });
  });

  it("ignores leading and trailing empty edges with unknown coverage", () => {
    const present = new Set([start + 2 * MINUTE_MS, start + 3 * MINUTE_MS]);
    expect(summarizeSharedMinuteGaps(present, start, start + 5 * MINUTE_MS)).toEqual({
      minutes: 0,
      gaps: 0,
      longestMinutes: 0,
    });
  });
});
