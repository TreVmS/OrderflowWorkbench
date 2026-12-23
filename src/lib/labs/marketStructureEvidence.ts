import type { MarketStructureResult } from "./types";

const BTC = "BTCUSDT";
const count = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
const coefficient = (n: unknown) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1 ? n : null;

export type MarketSupport = { observed: number | null; zeroFilled: number | null; variable: boolean | null };
export type MarketCoefficient = { kind: "defined"; value: number } | { kind: "constant" | "unavailable" };
const absentSupport: MarketSupport = { observed: null, zeroFilled: null, variable: null };

/** Present the model as supplied, not a new pairwise deletion estimator. */
export function marketStructureEvidence(result?: MarketStructureResult) {
  const evidence = result?.evidence?.version === 1 ? result.evidence : undefined;
  const grid = count(evidence?.grid_intervals) ?? count(result?.observations);
  const symbols = result?.symbols ?? [];
  const indices = new Map(symbols.map((s, i) => [s, i]));
  const input = new Map((evidence?.series ?? []).map((r) => [r.symbol, r]));
  const stats = new Map((result?.betas ?? []).map((r) => [r.symbol, r]));
  const supports = new Map(symbols.map((s): [string, MarketSupport] => {
    const row = input.get(s), prior = stats.get(s);
    const varianceKnown = typeof prior?.vol_ann_pct === "number" && Number.isFinite(prior.vol_ann_pct) && prior.vol_ann_pct >= 0;
    const variable = typeof row?.correlation_defined === "boolean" ? row.correlation_defined : varianceKnown ? prior!.vol_ann_pct > 0 : null;
    const observed = count(row?.observed_returns), gaps = count(row?.zero_filled_returns);
    if (grid !== null && observed !== null && gaps !== null && observed + gaps === grid) return [s, { observed, zeroFilled: gaps, variable }];
    const cover = prior?.coverage;
    if (grid !== null && typeof cover === "number" && Number.isFinite(cover) && cover >= 0 && cover <= 1) {
      const observed = Math.round(cover * grid);
      return [s, { observed, zeroFilled: grid - observed, variable }];
    }
    return [s, { ...absentSupport, variable }];
  }));
  const support = (symbol: string) => supports.get(symbol) ?? absentSupport;
  const at = (a: string, b: string): MarketCoefficient => {
    const ia = indices.get(a), ib = indices.get(b);
    if (ia === undefined || ib === undefined) return { kind: "unavailable" };
    if (support(a).variable === false || support(b).variable === false) return { kind: "constant" };
    const value = coefficient(result?.matrix?.[ia]?.[ib]);
    return value === null ? { kind: "unavailable" } : { kind: "defined", value };
  };
  const perAsset = [...supports.values()];
  const observed = perAsset.flatMap((s) => s.observed === null ? [] : [s.observed]);
  const fills = perAsset.flatMap((s) => s.zeroFilled === null ? [] : [s.zeroFilled]);
  const finiteRange = (v: number[]) => v.length ? [Math.min(...v), Math.max(...v)] as const : null;
  const allVariable = perAsset.every((s) => s.variable === true);
  const known = perAsset.every((s) => s.variable !== null);
  const n = perAsset.filter((s) => s.variable === true).length;
  // An old numeric summary can contain compatibility zeroes. Do not recover
  // an exact aggregate from its display-rounded matrix or call those zeroes data.
  const legacyPairs = known ? n * (n - 1) / 2 : null;
  return {
    grid, support, at, observedRange: finiteRange(observed), fillRange: finiteRange(fills), supportedCount: observed.length,
    pairwise: { n: evidence ? count(evidence.pairwise_pairs) : legacyPairs,
      mean: coefficient(evidence ? evidence.mean_pairwise_corr : allVariable && n > 1 ? result?.mean_pairwise_corr : null) },
    againstBtc: { n: evidence ? count(evidence.btc_pairs) : known ? (support(BTC).variable ? n - 1 : 0) : null,
      mean: coefficient(evidence ? evidence.mean_corr_to_btc : allVariable && n > 1 ? result?.mean_corr_to_btc : null) },
  };
}

export type MarketStructureEvidence = ReturnType<typeof marketStructureEvidence>;

export function marketCoefficientLabel(coef: MarketCoefficient, ru = false) {
  if (coef.kind === "defined") return (Math.abs(coef.value) < .005 ? 0 : coef.value).toFixed(2);
  if (coef.kind === "constant") return ru ? "Не определена: нулевая волатильность" : "Undefined: zero variation";
  return ru ? "Нет коэффициента" : "Coefficient not available";
}
