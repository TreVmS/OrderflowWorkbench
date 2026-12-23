import { describe, expect, it } from "vitest";
import { MINUTE_MS } from "./footprint";
import { scanTrades } from "./scan";

function cols(rows: [number, number, number, 1 | -1][]) {
  return {
    ts: rows.map((r) => r[0]),
    price: rows.map((r) => r[1]),
    qty: rows.map((r) => r[2]),
    side: rows.map((r) => r[3]),
  };
}

describe("scanTrades", () => {
  it("keeps the exact percentile-based whale cutoff", () => {
    const t0 = 1_000_000;
    const rows: [number, number, number, 1 | -1][] = [];
    for (let i = 0; i < 97; i++) rows.push([t0 + i, 100, 0.01, 1]);
    rows.push([t0 + 97, 100, 10, 1], [t0 + 98, 100, 10, 1], [t0 + 99, 100, 11, 1]);
    const alerts = scanTrades("BTCUSDT", cols(rows), t0, t0 + 10_000, 0.1);
    expect(alerts.filter((a) => a.kind === "whale").map((a) => a.qty)).toEqual([10, 10, 11]);
  });

  it("flags a print that dwarfs the local tape", () => {
    const t0 = 1_000_000;
    const rows: [number, number, number, 1 | -1][] = [];
    for (let i = 0; i < 40; i++) rows.push([t0 + i * 200, 100, 0.01, 1]);
    rows.push([t0 + 8_000, 100.2, 4, 1]);
    const alerts = scanTrades("BTCUSDT", cols(rows), t0, t0 + 12_000, 0.1);
    expect(alerts.some((a) => a.kind === "whale" && a.qty === 4 && a.side === 1)).toBe(true);
  });

  it("flags a stacked buy imbalance on the last complete minute", () => {
    const minute = 60 * MINUTE_MS;
    const rows: [number, number, number, 1 | -1][] = [];
    for (let i = 0; i < 8; i++) {
      const px = 100 + i * 0.1;
      rows.push([minute + 1_000 + i * 50, px, 3, 1]);
      rows.push([minute + 1_100 + i * 50, px, 0.1, -1]);
    }
    const alerts = scanTrades("ETHUSDT", cols(rows), minute - 5_000, minute + MINUTE_MS + 1_000, 0.1);
    expect(alerts.some((a) => a.kind === "stacked" && a.side === 1)).toBe(true);
  });
});
