import {finite, positive, nonnegative, strictSum, type Observation} from "./observations";
import { normCdf, type ChainRow, type OptKind } from "./analytics";

/** One leg of a strategy: a chain contract, long (+1) or short (−1), in contracts of the underlying. */
export type Leg = { sym: string; side: 1 | -1; qty: number };

const DAY_MS = 86_400_000;
const MIN_T = 1 / (365 * 24);

/** Black-76 price in the underlying's quote currency (USD per 1 unit), r = 0. */
export function black76Price(F: number, K: number, T: number, sigma: number, kind: OptKind): number {
  const t = Math.max(T, MIN_T);
  if (!(F > 0) || !(K > 0) || !(sigma > 0)) return Math.max(kind === 1 ? F - K : K - F, 0);
  const sq = sigma * Math.sqrt(t);
  const d1 = (Math.log(F / K) + 0.5 * sq * sq) / sq;
  const d2 = d1 - sq;
  return kind === 1 ? F * normCdf(d1) - K * normCdf(d2) : K * normCdf(-d2) - F * normCdf(-d1);
}

export type ResolvedLeg = Leg & { row: ChainRow; premium: Observation };

/** Legs matched to chain rows; premium is the mark in USD (the chain quotes it in coin units of the underlying). */
export function resolveLegs(legs: Leg[], rows: ChainRow[]): ResolvedLeg[] {
  const by = new Map(rows.map((r) => [r.sym, r]));
  const out: ResolvedLeg[] = [];
  for (const l of legs) {
    const row = by.get(l.sym);
    if (!row || !(l.qty > 0)) continue;
    out.push({ ...l, row, premium: nonnegative(row.mark)&&positive(row.fwd)?row.mark*row.fwd:null });
  }
  return out;
}

/** Every decoded row carries percentage points, including values below 3. */
const ivFrac=(iv:number)=>iv/100;
const intrinsic = (kind: OptKind, K: number, S: number) => Math.max(kind === 1 ? S - K : K - S, 0);

/** Profit and loss at expiry for underlying price S, in USD. */
export function payoffAtExpiry(legs: ResolvedLeg[], S: number): Observation {
  if(!legs.length||!nonnegative(S))return null;
  let v = 0;
  for(const l of legs){if(!finite(l.premium))return null;v+=l.side*l.qty*(intrinsic(l.row.kind,l.row.strike,S)-l.premium);}
  return v;
}

/** Profit and loss today if the underlying moved to S now (forward scaled by S / spot), at the legs' current implied volatility. */
export function payoffNow(legs: ResolvedLeg[], S: number, spot: number, now = Date.now()): Observation {
  if(!legs.length||!positive(spot)||!nonnegative(S))return null;
  let v = 0;
  for (const l of legs) {
    if(!finite(l.premium)||!positive(l.row.fwd)||!nonnegative(l.row.iv))return null;
    const T = (l.row.expTs - now) / DAY_MS / 365;
    const F = l.row.fwd * (S / spot);
    v += l.side * l.qty * (black76Price(F, l.row.strike, T, ivFrac(l.row.iv), l.row.kind) - l.premium);
  }
  return v;
}

export type StrategySummary = {
  validPayoff:boolean;
  netPremium: Observation; // > 0 = you pay
  maxProfit: number | null; // null = unlimited
  maxLoss: number | null; // null = unlimited
  breakevens: number[];
  delta: Observation;
  popPct: number | null;
};

/** Expiry payoff metrics. The payoff is piecewise linear, so extremes sit at strikes or in the tails. */
export function summarizeStrategy(legs:ResolvedLeg[],spot:number,requestedLegs=legs.length,now=Date.now()):StrategySummary{
  const complete=legs.length>0&&legs.length===requestedLegs;
  const netPremium=complete?strictSum(legs.map(l=>finite(l.premium)?l.side*l.qty*l.premium:null)):null;
  const delta=complete?strictSum(legs.map(l=>finite(l.row.delta)?l.side*l.qty*l.row.delta:null)):null;
  if(!complete||!finite(netPremium)||!positive(spot)||new Set(legs.map(l=>l.row.expTs)).size!==1){
   return {validPayoff:false,netPremium,maxProfit:null,maxLoss:null,breakevens:[],delta,popPct:null};
  }
  // Complete marks and nonnegative grid have been established above.
  const env=(S:number):number=>payoffAtExpiry(legs,S)!;
  const strikes = [...new Set(legs.map((l) => l.row.strike))].sort((a, b) => a - b);
  const far = Math.max(spot * 5, strikes[strikes.length - 1] * 2);
  const xs = [0, ...strikes, far];
  const ys = xs.map(env);
  // Slope beyond the last strike decides whether the upside is unbounded.
  const slopeUp = env(far+1)-env(far);
  const maxProfit = slopeUp > 1e-9 ? null : Math.max(...ys);
  const maxLoss = slopeUp < -1e-9 ? null : -Math.min(...ys);
  const breakevens: number[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = ys[i], b = ys[i + 1];
    if (a === 0) breakevens.push(xs[i]);
    else if (a * b < 0) breakevens.push(xs[i] + ((0 - a) / (b - a)) * (xs[i + 1] - xs[i]));
  }
  // Probability of profit at expiry under a lognormal move with the legs' average implied volatility.
  const ivs=legs.map(l=>l.row.iv).filter(positive).map(ivFrac);
  const T = (Math.min(...legs.map((l) => l.row.expTs)) - now) / DAY_MS / 365;
  let pop: number | null = null;
  if (ivs.length===legs.length && positive(legs[0].row.fwd) && T > 0) {
    const sigma = ivs.reduce((s, v) => s + v, 0) / ivs.length, sd = sigma * Math.sqrt(T);
    const F = legs[0].row.fwd;
    let p = 0;
    const n = 600;
    for (let i = 0; i < n; i++) {
      const z = -4 + ((i + 0.5) / n) * 8;
      const S = F * Math.exp(-0.5 * sd * sd + sd * z);
      if (env(S)>0) p += Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI) * (8 / n);
    }
    pop = Math.min(100, p * 100);
  }
  return {validPayoff:true,netPremium,maxProfit,maxLoss,breakevens,delta,popPct:pop};
}

/** Strike of the chain row of one expiry and kind closest to a target delta magnitude. */
function byDelta(rows: ChainRow[], exp: string, kind: OptKind, target: number): ChainRow | null {
  let best: ChainRow | null = null;
  for (const r of rows) {
    if(r.exp!==exp||r.kind!==kind||!nonnegative(r.mark)||!positive(r.fwd)||!finite(r.delta))continue;
    if (!best || Math.abs(Math.abs(r.delta) - target) < Math.abs(Math.abs(best.delta!) - target)) best = r;
  }
  return best;
}

export const PRESETS = ["Long call", "Long put", "Straddle", "Strangle", "Bull call spread", "Bear put spread", "Iron condor"] as const;
export type Preset = (typeof PRESETS)[number];

/** A standard structure on one expiry, built from deltas: ~50 ATM, ~25 for wings, ~10 for far wings. */
export function presetLegs(preset: Preset, rows: ChainRow[], exp: string): Leg[] {
  const pick = (kind: OptKind, d: number) => byDelta(rows, exp, kind, d)?.sym;
  // A partial iron condor or a spread using the same contract twice is not the requested preset.
  const mk=(list:[string|undefined,1|-1][]):Leg[]=>{
    if(list.some(([sym])=>!sym)||new Set(list.map(([sym])=>sym)).size!==list.length)return [];
    return list.map(([sym,side])=>({sym:sym!,side,qty:1}));
  };
  switch (preset) {
    case "Long call": return mk([[pick(1, 0.5), 1]]);
    case "Long put": return mk([[pick(-1, 0.5), 1]]);
    case "Straddle": return mk([[pick(1, 0.5), 1], [pick(-1, 0.5), 1]]);
    case "Strangle": return mk([[pick(1, 0.25), 1], [pick(-1, 0.25), 1]]);
    case "Bull call spread": return mk([[pick(1, 0.5), 1], [pick(1, 0.25), -1]]);
    case "Bear put spread": return mk([[pick(-1, 0.5), 1], [pick(-1, 0.25), -1]]);
    case "Iron condor": return mk([[pick(-1, 0.1), 1], [pick(-1, 0.25), -1], [pick(1, 0.25), -1], [pick(1, 0.1), 1]]);
  }
}
