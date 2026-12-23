import { describe, expect, it } from "vitest";
import { autoRowMult, medianBarRange, rowsPerBar, TARGET_ROWS } from "./rowStep";

const bars = (ranges: number[], price = 100) => ranges.map((r) => ({ high: price + r / 2, low: price - r / 2, volume: 1 }));

describe("auto footprint row size", () => {
  it("needs at least five traded bars", () => {
    expect(medianBarRange(bars([1, 2, 3, 4]))).toBeNull();
    expect(autoRowMult(bars([1, 2, 3, 4]), 0.01)).toBeNull();
  });

  it("ignores bars without trades and uses the median, not one spike", () => {
    const list = [...bars([1, 1, 1, 1, 1, 50]), { high: 200, low: 0, volume: 0 }];
    expect(medianBarRange(list)).toBe(1);
  });

  it("keeps a quiet BTC minute fine and coarsens a volatile alt hour", () => {
    // BTC near 100k, base step 0.5 bp = 5 USD, median 1m range ~60 USD → 12 rows at ×1.
    expect(autoRowMult(bars(Array(30).fill(60), 100_000), 5)).toBe(1);
    // Alt near 2 USD, base step 0.0001, median 1h range 0.08 → ×5 gives 160 rows, ×50 gives 16.
    expect(autoRowMult(bars(Array(30).fill(0.08), 2), 0.0001)).toBe(50);
  });

  it("lands within a factor of 2.5 of the target for any range", () => {
    for (let r = 0.003; r < 400; r *= 1.37) {
      const m = autoRowMult(bars(Array(10).fill(r)), 0.001)!;
      const rows = rowsPerBar(bars(Array(10).fill(r)), 0.001, m)!;
      if (r / 0.001 >= TARGET_ROWS && r / (0.001 * 500) <= TARGET_ROWS) {
        expect(rows).toBeGreaterThan(TARGET_ROWS / 2.5);
        expect(rows).toBeLessThan(TARGET_ROWS * 2.5);
      }
    }
  });

  it("keeps the finest row for a pinned price", () => {
    expect(autoRowMult(bars(Array(10).fill(0)), 0.01)).toBe(1);
  });
});

describe("finer base step for quiet majors", async () => {
  const { finerBaseStep } = await import("./rowStep");
  it("goes finer for BTC when a 1m bar spans only 4 rows of 5 USD", () => {
    // 20 USD median range at 100k: want 20/12 ≈ 1.7, floor 0.2 bp = 2 USD.
    expect(finerBaseStep(bars(Array(30).fill(20), 100_000), 5, 0.1, 100_000)).toBe(2);
  });
  it("keeps the base when bars already span enough rows", () => {
    expect(finerBaseStep(bars(Array(30).fill(60), 100_000), 5, 0.1, 100_000)).toBeNull();
  });
  it("never goes below the tick or 0.2 bp", () => {
    expect(finerBaseStep(bars(Array(30).fill(0.001), 100), 0.01, 0.01, 100)).toBeNull();
    const s = finerBaseStep(bars(Array(30).fill(0.5), 3000), 0.2, 0.01, 3000)!;
    expect(s).toBeGreaterThanOrEqual(0.06);
    expect(s).toBeLessThan(0.2);
  });
});

describe("recent sample", async () => {
  const { sampleBars } = await import("./rowStep");
  it("uses about four hours of bars, 20 to 90", () => {
    expect(sampleBars(1)).toBe(90);
    expect(sampleBars(5)).toBe(48);
    expect(sampleBars(15)).toBe(20);
    expect(sampleBars(60)).toBe(20);
  });
  it("15m follows the recent session, not quiet hours earlier in the history", () => {
    // 28 quiet bars (range 1), then 20 active bars (range 3), newest last.
    const list = bars([...Array(28).fill(1), ...Array(20).fill(3)]);
    expect(medianBarRange(list, 1)).toBe(1);
    expect(medianBarRange(list, 15)).toBe(3);
    expect(autoRowMult(list, 0.05, TARGET_ROWS, 15)).toBe(5);
  });
});
