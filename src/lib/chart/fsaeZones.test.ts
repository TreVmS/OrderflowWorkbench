import { describe, expect, it } from "vitest";
import {
  approachForTouch,
  barTouchesLine,
  detectFsaeLineTouches,
  detectFsaeTouchesAgainstZones,
  detectFsaeTouchesForSeries,
  fsaeAboveBelowFlags,
} from "@/lib/chart/fsaeZones";

describe("fsaeZones touch detection", () => {
  it("detects bar range intersecting a line", () => {
    expect(barTouchesLine({ high: 110, low: 90 }, 100)).toBe(true);
    expect(barTouchesLine({ high: 99, low: 90 }, 100)).toBe(false);
  });

  it("classifies approach from prev close", () => {
    expect(approachForTouch(105, 100)).toBe("from_above");
    expect(approachForTouch(95, 100)).toBe("from_below");
    expect(approachForTouch(100, 100)).toBeNull();
    expect(approachForTouch(null, 100)).toBeNull();
  });

  it("emits directional touches for zone lines", () => {
    const zones = [{ zone_low: 98, zone_high: 102, anomaly_score: 0.8 }];
    const fromAbove = detectFsaeLineTouches({
      bar: { high: 110, low: 99, ts_open: "2026-08-10T00:05:00Z" },
      prevClose: 108,
      zones,
    });
    expect(fromAbove.length).toBeGreaterThan(0);
    expect(fromAbove.every((t) => t.approach === "from_above")).toBe(true);

    const fromBelow = detectFsaeLineTouches({
      bar: { high: 101, low: 90, ts_open: "2026-08-10T00:10:00Z" },
      prevClose: 92,
      zones,
    });
    expect(fromBelow.length).toBeGreaterThan(0);
    expect(fromBelow.every((t) => t.approach === "from_below")).toBe(true);
  });

  it("builds binary fsae_above / fsae_below flags", () => {
    const zones = [{ zone_low: 100, zone_high: 100, anomaly_score: 0.9 }];
    expect(
      fsaeAboveBelowFlags({
        high: 101,
        low: 99,
        prevClose: 105,
        zones,
      }),
    ).toEqual({ fsae_above: 1, fsae_below: 0 });
    expect(
      fsaeAboveBelowFlags({
        high: 101,
        low: 99,
        prevClose: 95,
        zones,
      }),
    ).toEqual({ fsae_above: 0, fsae_below: 1 });
  });

  it("matches ISO timestamp variants and forward-fills zones onto later bars", () => {
    const bars = [
      {
        ts_open: "2026-08-10T00:00:00+00:00",
        high: 95,
        low: 90,
        close: 92,
      },
      {
        ts_open: "2026-08-10T00:05:00+00:00",
        high: 108,
        low: 93,
        close: 106,
      },
    ];
    // Point uses Z suffix; only first bar has FSAE — second must inherit via forward-fill.
    const points = [
      {
        ts_open: "2026-08-10T00:00:00.000Z",
        payload: {
          critical_zones: [{ zone_low: 100, zone_high: 102, anomaly_score: 0.9 }],
        },
      },
    ];
    const touches = detectFsaeTouchesForSeries({ bars, points });
    expect(touches.some((t) => t.ts_open === bars[1]!.ts_open && t.approach === "from_below")).toBe(
      true,
    );
  });

  it("detects crosses of displayed (latest) zone lines across history", () => {
    const zones = [{ zone_low: 100, zone_high: 110, anomaly_score: 0.9 }];
    const bars = [
      { ts_open: "2026-08-10T00:00:00Z", high: 95, low: 90, close: 92 },
      { ts_open: "2026-08-10T00:05:00Z", high: 105, low: 93, close: 104 },
    ];
    const touches = detectFsaeTouchesAgainstZones({ bars, zones });
    expect(touches.some((t) => t.approach === "from_below" && t.price === 100)).toBe(true);
  });
});
