import { describe, expect, it } from "vitest";
import {
  barsPerYear,
  efficiencyRatio,
  halfLife,
  percentB,
  returnAutocorr,
  returnMoments,
  rollingMean,
  rvCloseToClose,
  rvGarmanKlass,
  rvParkinson,
  rvYangZhang,
  varianceRatio,
  zScore,
} from "./estimators";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
}
function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());
}

/** 5-minute GBM bars with 50 intrabar steps so high/low are realistic. */
function gbm(n: number, sigmaAnnual: number, seed = 7) {
  const r = rng(seed);
  const perYear = (365 * 24 * 60) / 5;
  const sub = 50;
  const sd = sigmaAnnual / Math.sqrt(perYear * sub);
  let p = 80_000;
  const o: number[] = [], h: number[] = [], l: number[] = [], c: number[] = [], t: number[] = [];
  for (let i = 0; i < n; i++) {
    const open = p;
    let hi = p, lo = p;
    for (let k = 0; k < sub; k++) {
      p *= Math.exp(sd * gauss(r) - 0.5 * sd * sd);
      hi = Math.max(hi, p);
      lo = Math.min(lo, p);
    }
    o.push(open); h.push(hi); l.push(lo); c.push(p); t.push(i * 300_000);
  }
  return { o, h, l, c, t };
}

describe("realized volatility estimators", () => {
  const { o, h, l, c, t } = gbm(6000, 0.6);
  const py = barsPerYear(t)!;
  const w = 2000;
  const last = (x: Array<number | null>) => x[x.length - 1]!;
  it("annualizes from bar spacing", () => expect(py).toBeCloseTo(105_120, 0));
  it("close-to-close recovers σ", () => expect(last(rvCloseToClose(c, w, py)) / 60).toBeCloseTo(1, 1));
  it("Parkinson / Garman–Klass / Yang–Zhang recover σ (discrete H/L bias < 10%)", () => {
    for (const v of [last(rvParkinson(h, l, w, py)), last(rvGarmanKlass(o, h, l, c, w, py)), last(rvYangZhang(o, h, l, c, w, py))]) {
      expect(v / 60).toBeGreaterThan(0.85);
      expect(v / 60).toBeLessThan(1.08);
    }
  });
  it("returns null inside a window that contains a gap", () => {
    const gapped = c.slice();
    gapped[5990] = NaN;
    const out = rvCloseToClose(gapped, 20, py);
    expect(out[5995]).toBeNull();
    expect(out[5999 - 30]).not.toBeNull();
  });
});

describe("dependence and mean reversion", () => {
  it("random walk: Hurst ≈ 0.5, autocorr ≈ 0, efficiency small", () => {
    const { c } = gbm(8000, 0.5, 11);
    const { hurst } = varianceRatio(c, 4000, 8);
    expect(Math.abs(hurst.at(-1)! - 0.5)).toBeLessThan(0.08);
    expect(Math.abs(returnAutocorr(c, 4000).at(-1)!)).toBeLessThan(0.06);
    expect(efficiencyRatio(c, 200).at(-1)!).toBeLessThan(0.5);
  });
  it("OU process: half-life near −ln2 / ln(1+β)", () => {
    const r = rng(3);
    const beta = -0.05;
    let x = 0;
    const c: number[] = [];
    for (let i = 0; i < 6000; i++) {
      x = x + beta * x + 0.002 * gauss(r);
      c.push(100 * Math.exp(x));
    }
    const expected = -Math.LN2 / Math.log(1 + beta);
    const est = halfLife(c, 5000).at(-1)!;
    expect(est / expected).toBeGreaterThan(0.75);
    expect(est / expected).toBeLessThan(1.3);
  });
});

describe("price-level statistics", () => {
  it("z-score, %B and mean are consistent", () => {
    const c = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => 80_000 + v);
    expect(rollingMean(c, 5).at(-1)).toBeCloseTo(80_008, 9);
    expect(zScore(c, 5).at(-1)).toBeCloseTo(2 / Math.sqrt(2.5), 9);
    expect(percentB(c, 5).at(-1)).toBeCloseTo(0.5 + (2 / Math.sqrt(2.5)) / 4, 9);
  });
  it("moments: symmetric returns have ~0 skew", () => {
    const { c } = gbm(5000, 0.4, 5);
    const { skew, kurt } = returnMoments(c, 4000);
    expect(Math.abs(skew.at(-1)!)).toBeLessThan(0.2);
    expect(Math.abs(kurt.at(-1)!)).toBeLessThan(0.4);
  });
});
