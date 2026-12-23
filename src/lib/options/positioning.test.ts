import { describe, expect, it } from "vitest";
import type { ChainRow } from "@/lib/options/analytics";
import { positioning } from "@/lib/options/positioning";

const NOW = Date.UTC(2026, 10, 9, 12);
const DAY = 86_400_000;
const row = (exp: string, expTs: number, strike: number, kind: 1 | -1, oi: number): ChainRow => ({
  sym: `BTC-${exp}-${strike}-${kind === 1 ? "C" : "P"}`, exp, expTs, strike, kind, iv: 50, bidIv: 49, askIv: 51,
  delta: kind === 1 ? 0.5 : -0.5, gamma: 0, vega: 0, theta: 0, oi, fwd: 100, mark: 0.01, ts: NOW,
});

describe("positioning", () => {
  const rows = [
    row("13NOV26", NOW + 3 * DAY, 100, 1, 10),
    row("13NOV26", NOW + 3 * DAY, 90, -1, 30),
    row("27NOV26", NOW + 17 * DAY, 110, 1, 40),
    row("27NOV26", NOW + 17 * DAY, 100, -1, 20),
    row("6NOV26", NOW - DAY, 100, 1, 999),
  ];
  const p = positioning(rows, NOW);

  it("skips expired contracts and sums notional", () => {
    expect(p.totalUsd).toBe(10_000);
    expect(p.expiries.map((e) => e.label)).toEqual(["13NOV26", "27NOV26"]);
  });

  it("reports expiry shares, put/call ratio and near-term share", () => {
    const [a, b] = p.expiries;
    expect(a.share).toBeCloseTo(0.4);
    expect(a.pcr).toBeCloseTo(3);
    expect(b.pcr).toBeCloseTo(0.5);
    expect(p.within7d).toBeCloseTo(0.4);
  });

  it("ranks strikes across expiries", () => {
    expect(p.topStrikes[0].strike).toBe(110);
    expect(p.topStrikes.find((s) => s.strike === 100)?.totalUsd).toBe(3000);
    expect(p.topShare).toBeCloseTo(1);
  });
});
