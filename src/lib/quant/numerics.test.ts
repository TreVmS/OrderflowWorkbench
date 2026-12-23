import { describe, expect, it } from "vitest";
import { brentRoot, erfc, median, monotoneCubic, normCdf, normInv, symmetricEigen, wilsonInterval } from "./numerics";

describe("erfc / normCdf", () => {
  it("matches reference values to ~1e-14 relative", () => {
    const ref: [number, number][] = [
      [0, 1],
      [0.3, 0.6713732405408726],
      [0.5, 0.4795001221869535],
      [1, 0.15729920705028513],
      [2, 0.004677734981047266],
      [3, 2.209049699858544e-5],
      [5, 1.5374597944280349e-12],
      [-1, 1.8427007929497148],
    ];
    for (const [x, v] of ref) expect(Math.abs(erfc(x) - v) / v).toBeLessThan(5e-14);
  });
  it("keeps tail precision where 1 − Φ would cancel", () => {
    expect(normCdf(-8) / 6.22096057427178e-16).toBeCloseTo(1, 10);
    expect(normCdf(1.959963984540054)).toBeCloseTo(0.975, 14);
  });
});

describe("normInv", () => {
  it("inverts normCdf to full precision", () => {
    for (const p of [1e-12, 0.001, 0.025, 0.3, 0.5, 0.7, 0.975, 0.999999]) expect(normCdf(normInv(p))).toBeCloseTo(p, 13);
  });
});

describe("symmetricEigen", () => {
  it("diagonalises a covariance matrix", () => {
    const m = [
      [4, 1, 0.5],
      [1, 3, 0.25],
      [0.5, 0.25, 1],
    ];
    const { values, vectors } = symmetricEigen(m);
    for (let k = 0; k < 3; k++) {
      const v = vectors[k];
      const mv = m.map((row) => row.reduce((s, x, j) => s + x * v[j], 0));
      mv.forEach((x, i) => expect(x).toBeCloseTo(values[k] * v[i], 10));
    }
    expect(values[0]).toBeGreaterThan(values[1]);
    expect(values.reduce((a, b) => a + b, 0)).toBeCloseTo(8, 10);
  });
});

describe("monotoneCubic", () => {
  it("interpolates without overshoot and is null outside the range", () => {
    const f = monotoneCubic([0, 1, 2, 3], [0, 0, 1, 1]);
    for (let x = 0; x <= 3; x += 0.05) {
      const y = f(x)!;
      expect(y).toBeGreaterThanOrEqual(-1e-12);
      expect(y).toBeLessThanOrEqual(1 + 1e-12);
    }
    expect(f(-0.1)).toBeNull();
    expect(f(1)).toBe(0);
  });
});

describe("brentRoot / wilson / median", () => {
  it("finds a bracketed root", () => {
    expect(brentRoot((x) => x * x - 2, 0, 2, 1e-12)).toBeCloseTo(Math.SQRT2, 10);
    expect(brentRoot((x) => x * x + 1, 0, 2)).toBeNull();
  });
  it("wilson interval contains p and stays in [0, 1]", () => {
    const w = wilsonInterval(0, 10)!;
    expect(w.lo).toBe(0);
    expect(w.hi).toBeGreaterThan(0.2);
    const m = wilsonInterval(60, 100)!;
    expect(m.lo).toBeLessThan(0.6);
    expect(m.hi).toBeGreaterThan(0.6);
  });
  it("median averages the middle pair", () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});
