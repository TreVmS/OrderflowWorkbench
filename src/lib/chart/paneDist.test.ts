import { describe, expect, it } from "vitest";
import { PANE_DIST_N, paneDistModel, regimeText } from "./paneDist";

describe("indicator pane distribution", () => {
  it("needs at least five values", () => {
    expect(paneDistModel([1, 2, 3, NaN, 4])).toBeNull();
  });

  it("uses only the last 240 finite values and marks the newest one", () => {
    const values = Array.from({ length: 400 }, (_, i) => i);
    const m = paneDistModel(values)!;
    expect(m.n).toBe(PANE_DIST_N);
    expect(m.min).toBe(160);
    expect(m.current).toBe(399);
    expect(m.percentile).toBeGreaterThan(0.99);
    expect(m.regime).toBe("extreme_high");
    expect(m.bins.reduce((a, b) => a + b.count, 0)).toBe(PANE_DIST_N);
  });

  it("keeps one outlier from squeezing the shape but still shows the current value", () => {
    const values = [...Array.from({ length: 239 }, (_, i) => Math.sin(i) * 0.01), 5];
    const m = paneDistModel(values)!;
    expect(m.xMax).toBeGreaterThan(5);
    const flat = paneDistModel([...Array.from({ length: 239 }, (_, i) => Math.sin(i) * 0.01), 0.005])!;
    expect(flat.xMax).toBeLessThan(0.02);
  });

  it("draws a constant series without a zero-width range", () => {
    const m = paneDistModel(Array(50).fill(3))!;
    expect(m.xMax).toBeGreaterThan(m.xMin);
    expect(m.regime).toBe("typical");
  });

  it("speaks Russian and English", () => {
    expect(regimeText("elevated", true)).toBe("выше обычного");
    expect(regimeText("elevated", false)).toBe("above typical");
  });
});
