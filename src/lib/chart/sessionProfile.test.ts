import { describe, expect, it } from "vitest";
import { buildProfiles, nakedPocs, niceStep, sessionOf, sessionOverlay, type ProfileBar } from "@/lib/chart/sessionProfile";

const DAY = 86_400_000;
const D0 = Date.UTC(2026, 9, 19); // Monday 2026-10-19 00:00 UTC
const bar = (h: number, low: number, high: number, volume: number, close = (low + high) / 2): ProfileBar => ({ at: D0 + h * 3_600_000, low, high, volume, close });

describe("sessions", () => {
  it("maps times to fixed UTC windows", () => {
    expect(sessionOf(D0 + 3_600_000)?.id).toBe("asia");
    expect(sessionOf(D0 + 8 * 3_600_000)?.id).toBe("europe");
    expect(sessionOf(D0 + 14.5 * 3_600_000)?.id).toBe("us");
    expect(sessionOf(D0 + 21 * 3_600_000)).toBeNull();
  });
  it("rounds tick sizes to 1-2-5", () => {
    expect([niceStep(0.7), niceStep(1.3), niceStep(3), niceStep(7), niceStep(35)]).toEqual([1, 2, 5, 10, 50]);
  });
});

describe("profiles", () => {
  const price = 100;
  it("puts the POC where most volume printed and the value area around it", () => {
    const bars = [
      bar(1, 99.9, 100.1, 10), bar(2, 100.0, 100.2, 500), bar(3, 100.0, 100.1, 400),
      bar(4, 101.0, 101.2, 20), bar(5, 98.9, 99.1, 20),
    ].map((b) => ({ ...b, close: price }));
    const [p] = buildProfiles(bars, D0 + DAY);
    expect(p.id).toBe("asia");
    expect(p.complete).toBe(true);
    expect(p.poc).toBeGreaterThan(99.95);
    expect(p.poc).toBeLessThan(100.25);
    expect(p.val).toBeLessThanOrEqual(p.poc);
    expect(p.vah).toBeGreaterThanOrEqual(p.poc);
    expect(p.vah - p.val).toBeLessThan(1.5);
    expect(p.high).toBe(101.2);
    expect(p.low).toBe(98.9);
  });
  it("splits sessions and ignores the dead hours", () => {
    const bars = [bar(2, 100, 101, 5), bar(10, 105, 106, 5), bar(16, 110, 111, 5), bar(22, 120, 121, 5)];
    const profiles = buildProfiles(bars, D0 + DAY);
    expect(profiles.map((p) => p.id)).toEqual(["asia", "europe", "us"]);
  });
  it("marks the running session incomplete", () => {
    const [p] = buildProfiles([bar(2, 100, 101, 5)], D0 + 3 * 3_600_000);
    expect(p.complete).toBe(false);
  });
});

describe("naked POC", () => {
  const asia = [bar(1, 100, 101, 100), bar(2, 100.4, 100.6, 900), bar(3, 100, 101, 100)];
  it("stays open until a later bar trades through it", () => {
    const later = [bar(9, 102, 103, 10), bar(12, 101.5, 102.5, 10)];
    const profiles = buildProfiles([...asia, ...later], D0 + DAY);
    const asiaProfile = profiles.find((p) => p.id === "asia")!;
    const naked = nakedPocs(profiles, [...asia, ...later]);
    expect(naked.find((n) => n.id === "asia")?.touchedAt).toBeNull();
    expect(naked.find((n) => n.id === "asia")?.price).toBe(asiaProfile.poc);
    const touching = [...later, bar(15, 100, 101.5, 10)];
    const naked2 = nakedPocs(buildProfiles([...asia, ...touching], D0 + DAY), [...asia, ...touching]);
    expect(naked2.find((n) => n.id === "asia")?.touchedAt).toBe(D0 + 15 * 3_600_000);
  });
  it("is not touched by bars inside its own session", () => {
    const profiles = buildProfiles(asia, D0 + DAY);
    expect(nakedPocs(profiles, asia)[0].touchedAt).toBeNull();
  });
  it("draws only untested levels to the right edge", () => {
    const profiles = buildProfiles(asia, D0 + DAY);
    const overlay = sessionOverlay(profiles, nakedPocs(profiles, asia));
    expect(overlay.bands).toHaveLength(1);
    const naked = overlay.priceLines.filter((l) => l.label?.startsWith("nPOC"));
    expect(naked).toHaveLength(1);
    expect(naked[0].to).toBeUndefined();
    expect(naked[0].from).toBe(D0 + 8 * 3_600_000);
  });
});
