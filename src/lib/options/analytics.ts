/**
 * Options analytics over a Deribit chain snapshot.
 *
 * Exposure sign convention (the usual "street" read): dealers are long the
 * calls and short the puts customers hold. Calls add, puts subtract. Deribit
 * quotes every option on its own expiry forward, so Black-76 with r = 0 and
 * the row's `fwd` reproduces exchange Greeks.
 */

import { brentRoot, monotoneCubic, normCdf, normPdf } from "@/lib/quant/numerics";

import { finite, nonnegative, positive, wireObservation, strictSum, sumBucket, addTo, measuredTotal, type Observation } from "./observations";

export type OptKind = 1 | -1;

/** v2: 18 cells, null = unobserved, final cell format ID. Earlier numeric tuples remain readable. */
export type WireChainRow = [string, number, OptKind, Observation, Observation, Observation, Observation, Observation, Observation, Observation, Observation, Observation, Observation, number, Observation?, Observation?, Observation?, (2|3)?];

/** Legacy 11 cells; modern rows add a provenance version and optionally observed USD-equivalent unit price. */
export type WireTrade = [string, number, string, number, OptKind, 1 | -1 | null, number,
  Observation, Observation, Observation, 0 | 1, 2?, Observation?, (0 | 1)?];

export type ChainRow = {
  sym: string;
  exp: string;
  expTs: number;
  strike: number;
  kind: OptKind;
  iv: Observation;
  bidIv: Observation;
  askIv: Observation;
  delta: Observation;
  gamma: Observation;
  vega: Observation;
  theta: Observation;
  oi: Observation;
  fwd: Observation;
  mark: Observation;
  ts: number;
  legacyProvenance?:boolean;
  /** All otherwise-unusable mandatory fields in this old packed row can be explained by ambiguous zeros. */
  legacyZeroInputs?:boolean;
  /** Original ambiguous default by wire column; never inferred from an explicit null. */
  ambiguousInputMask?:number;
  bid?:number|null;
  ask?:number|null;
  volume?:number|null;
};

export type Expiry = { label: string; ts: number; dte: number };

export type StrikeExposure = {
  strike: number;
  callGex: number;
  putGex: number;
  netGex: number;
  dex: Observation;
  vex: Observation;
  charm: Observation;
  callOi: number;
  putOi: number;
};

export type ProfilePoint = { spot: number; gex: number };

export type ChainSummary = {
  spot: number;
  strikes: StrikeExposure[];
  profile: ProfilePoint[];
  zeroGamma: number | null;
  callWall: number | null;
  putWall: number | null;
  /** Totals are for the displayed selection only. They are null if any necessary input is missing. */
  totals: Record<ExposureMetric,Observation> & {pcr:Observation};
  coverage: {exposuresComputed:boolean; rows:number; measured:Record<ExposureMetric,number>; profile:number};
  atmIv: number | null;
  skew25: number | null;
  /** Standard 25Δ risk reversal: σ(25Δ call) − σ(25Δ put), vol points. */
  rr25: number | null;
  /** 25Δ butterfly: ½(σ25C + σ25P) − σATM, vol points (wing richness / kurtosis). */
  fly25: number | null;
  /** Front-expiry move implied by ATM IV: 1σ = F·σ·√T; straddle ≈ √(2/π)·1σ. */
  expectedMove: { sigma1: number; straddle: number; dte: number } | null;
  /** Front-expiry strike that minimises intrinsic value owed to option holders. */
  maxPain: number | null;
  front: Expiry | null;
  regime: "dampened" | "amplified" | null;
};

const MONTHS: Record<string, number> = {
  JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
};
const YEAR_MS = 365 * 86_400_000;
const DAY_MS = 86_400_000;
const MIN_T = 1 / (365 * 24);

/** Deribit expiry label ("28SEP26", "3OCT26") → 08:00 UTC settlement. */
export function parseExpiry(label: string): number | null {
  const m = /^(\d{1,2})([A-Z]{3})(\d{2})$/.exec(label);
  if (!m) return null;
  const month = MONTHS[m[2]];
  if (month == null) return null;
  const day=Number(m[1]);const ts=Date.UTC(2000+Number(m[3]),month,day,8);
  return new Date(ts).getUTCMonth()===month && day>=1 ? ts : null;
}

export function expiryOf(sym: string): string {
  return sym.split("-")[1] ?? "";
}

export function decodeChain(rows: WireChainRow[]): ChainRow[] {
  // A repeated symbol is not two contracts. At equal timestamps the order of
  // conflicting rows cannot establish the correct quote.
  const unique = new Map<string,number>(), result:ChainRow[] = [];
  let conflicts:Set<string>|null=null;
  for (const r of rows) {
    if (!Array.isArray(r) || typeof r[0] !== "string" || r.length<14 || r.length>18 || !positive(r[1]) ||
        (r[2]!==1&&r[2]!==-1) || !finite(r[13]) || (r.length===18&&r[17]!==2&&r[17]!==3)) continue;
    const legacy=r[17]==null;
    if (r.slice(3,13).some(v=>legacy?!finite(v):v!==null&&!finite(v)) || r.slice(14,17).some(v=>v!=null&&!nonnegative(v))) continue;
    const exp = expiryOf(r[0]);
    const expTs = parseExpiry(exp);
    if (expTs == null) continue;
    const row:ChainRow = {
      sym:r[0],exp,expTs,strike:r[1],kind:r[2],legacyProvenance:r[17]!==2,
      iv:wireObservation(r,3),bidIv:wireObservation(r,4),askIv:wireObservation(r,5),delta:wireObservation(r,6),
      gamma:wireObservation(r,7),vega:wireObservation(r,8),theta:wireObservation(r,9),oi:wireObservation(r,10),
      fwd:wireObservation(r,11),mark:wireObservation(r,12),ts:r[13],bid:r[14]??null,ask:r[15]??null,volume:r[16]??null,
    };
    if(legacy){
      // A new explicit null in a patched legacy row (format 3), or a malformed
      // negative OI in an old row, is not proof that the old zero encoding caused it.
      const fields=[3,6,7,8,9,10,11] as const;
      row.ambiguousInputMask=fields.reduce((mask,i)=>r[i]===0 ? mask | (1 << i) : mask,0);
      row.legacyZeroInputs=fields.some(i=>r[i]===0) && fields.every(i=>r[i]===0 || wireObservation(r,i)!==null);
    }
    const index = unique.get(row.sym);
    if (index === undefined) {unique.set(row.sym,result.length);result.push(row);continue;}
    const previous=result[index];
    if (row.ts > previous.ts) {result[index]=row;conflicts?.delete(row.sym);}
    else if (row.ts === previous.ts && !sameQuote(previous,row)) {
      (conflicts??=new Set()).add(row.sym);
    }
  }
  return conflicts?.size ? result.filter(r=>!conflicts!.has(r.sym)) : result;
}

function sameQuote(a:ChainRow,b:ChainRow):boolean {
  // Only reached for duplicate contract and timestamp. Optional wire fields were normalized above.
  return a.strike===b.strike && a.kind===b.kind && (a.ambiguousInputMask??0)===(b.ambiguousInputMask??0) && a.iv===b.iv && a.bidIv===b.bidIv && a.askIv===b.askIv &&
    a.delta===b.delta && a.gamma===b.gamma && a.vega===b.vega && a.theta===b.theta && a.oi===b.oi &&
    a.fwd===b.fwd && a.mark===b.mark && a.bid===b.bid && a.ask===b.ask && a.volume===b.volume;
}

export function listExpiries(rows: ChainRow[], now = Date.now()): Expiry[] {
  const seen = new Map<string, number>();
  for (const r of rows) if (r.expTs > now) seen.set(r.exp, r.expTs);
  return [...seen.entries()]
    .map(([label, ts]) => ({ label, ts, dte: (ts - now) / DAY_MS }))
    .sort((a, b) => a.ts - b.ts);
}

/** Nearest-expiry forward: the closest thing to spot the chain carries. */
export function spotOf(rows: ChainRow[], now = Date.now()): number {
  let best: ChainRow | null = null;
  for (const r of rows) {
    if (!positive(r.fwd) || r.expTs <= now) continue;
    if (!best || r.expTs < best.expTs) best = r;
  }
  return best?.fwd ?? 0;
}

// ─── Black-76, r = 0 ─────────────────────────────────────────────────────────

// Cody erfc keeps Φ accurate to ~1e-15 in both tails (A&S 7.1.26 was 1.5e-7).
export { normCdf, normPdf } from "@/lib/quant/numerics";

export type Greeks = { delta: number; gamma: number; vanna: number; charm: number };

/** vanna: Δ change per 1 vol point. charm: Δ change per calendar day passing. */
export function black76(F: number, K: number, T: number, sigma: number, kind: OptKind): Greeks | null {
  if (!(F > 0) || !(K > 0) || !(sigma > 0)) return null;
  const t = Math.max(T, MIN_T);
  const sq = sigma * Math.sqrt(t);
  const d1 = (Math.log(F / K) + 0.5 * sigma * sigma * t) / sq;
  const d2 = d1 - sq;
  const pdf = normPdf(d1);
  return {
    delta: kind === 1 ? normCdf(d1) : normCdf(d1) - 1,
    gamma: pdf / (F * sq),
    vanna: (-pdf * d2 / sigma) * 0.01,
    charm: (pdf * d2) / (2 * t) / 365,
  };
}

// ─── Chain summary ───────────────────────────────────────────────────────────

export type ChainFilter = { expiries?: ReadonlySet<string> | null; maxDte?: number | null };

export function selectRows(rows: ChainRow[], filter: ChainFilter, now = Date.now()): ChainRow[] {
  return rows.filter((r) => {
    if (r.expTs <= now) return false;
    if (filter.expiries && filter.expiries.size > 0 && !filter.expiries.has(r.exp)) return false;
    if (filter.maxDte != null && (r.expTs - now) / DAY_MS > filter.maxDte) return false;
    return true;
  });
}

function yearsTo(expTs: number, now: number): number {
  return Math.max((expTs - now) / YEAR_MS, MIN_T);
}

/** Dealer gamma exposure ($ per 1% move) of the given rows if spot were `S`. */
function gexAt(rows: ChainRow[], spot: number, S: number, now: number): number {
  let total = 0;
  const ratio = S / spot;
  for (const r of rows) {
    if (!positive(r.oi) || !positive(r.iv) || !positive(r.fwd)) continue;
    const g = black76(r.fwd * ratio, r.strike, yearsTo(r.expTs, now), r.iv / 100, r.kind);
    if (!g) continue;
    total += r.kind * g.gamma * r.oi * S * S * 0.01;
  }
  return total;
}

/** Where the dealer gamma profile crosses zero, searching outward from spot. */
export function findZeroGamma(profile: ProfilePoint[], spot: number): number | null {
  let best: number | null = null;
  if (!profile.some(p=>Number.isFinite(p.gex)&&p.gex!==0)) return null;
  for (const p of profile) if(p.gex===0 && (best==null||Math.abs(p.spot-spot)<Math.abs(best-spot))) best=p.spot;
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1];
    const b = profile[i];
    if (!Number.isFinite(a.gex)||!Number.isFinite(b.gex)||a.gex===0||b.gex===0) continue;
    if (Math.sign(a.gex) === Math.sign(b.gex)) continue;
    const x = a.spot + ((b.spot - a.spot) * -a.gex) / (b.gex - a.gex);
    if (best == null || Math.abs(x - spot) < Math.abs(best - spot)) best = x;
  }
  return best;
}

function closestBy<T>(items: T[], score: (x: T) => number): T | null {
  let best: T | null = null;
  let bestScore = Infinity;
  for (const it of items) {
    const s = score(it);
    if (s < bestScore) {
      bestScore = s;
      best = it;
    }
  }
  return best;
}

/** ATM IV and 25Δ risk reversal (put − call) for one expiry's rows. */
export function expiryVol(rows: ChainRow[]): { atmIv: number | null; skew25: number | null; rr25: number | null; fly25: number | null; fwd: number } {
  const live = rows.filter((r):r is ChainRow & {iv:number} => positive(r.iv));
  const fwd = live.find(r=>positive(r.fwd))?.fwd ?? 0;
  if (!live.length || !(fwd > 0)) return { atmIv: null, skew25: null, rr25: null, fly25: null, fwd };
  const atmIv = interpSmile(smilePoints(live), fwd);
  const calls = live.filter((r) => r.kind === 1);
  const puts = live.filter((r) => r.kind === -1);
  const atDelta=(chain:ChainRow[],target:number):number|null=>{
    const sorted=chain.filter((r):r is ChainRow & {delta:number;iv:number}=>finite(r.delta)&&positive(r.iv)).sort((a,b)=>a.delta-b.delta);
    const exact=sorted.find(r=>Math.abs(r.delta-target)<1e-10);if(exact)return exact.iv;
    for(let i=1;i<sorted.length;i++){const a=sorted[i-1],b=sorted[i];if(a.delta<target&&target<b.delta)return a.iv+(b.iv-a.iv)*(target-a.delta)/(b.delta-a.delta);}
    return null;
  };
  const c25=atDelta(calls,.25),p25=atDelta(puts,-.25);
  const skew25=c25!=null&&p25!=null?p25-c25:null;
  const rr25=c25!=null&&p25!=null?c25-p25:null;
  const fly25=c25!=null&&p25!=null&&atmIv!=null?(c25+p25)/2-atmIv:null;
  return { atmIv, skew25, rr25, fly25, fwd };
}

const EXPOSURES=["gex","dex","vex","charm","theta","vega","callOi","putOi","notional"] as const;
export type ExposureMetric=typeof EXPOSURES[number];
type Vec=Record<ExposureMetric,Observation>;
const buckets=()=>({gex:sumBucket(),dex:sumBucket(),vex:sumBucket(),charm:sumBucket(),theta:sumBucket(),vega:sumBucket(),callOi:sumBucket(),putOi:sumBucket(),notional:sumBucket()});
/** A genuinely measured zero position contributes zero even if its Greek was not reported. */
function weighted(oi:Observation,factor:Observation):Observation{
 return oi===0?0:positive(oi)&&finite(factor)?oi*factor:null;
}
function contributions(r:ChainRow,spot:number,now:number):Vec{
 const bs=positive(r.fwd)&&positive(r.iv)?black76(r.fwd,r.strike,yearsTo(r.expTs,now),r.iv/100,r.kind):null;
 const gamma=bs?.gamma??r.gamma;
 return {
  gex:weighted(r.oi,positive(spot)&&nonnegative(gamma)?r.kind*gamma*spot*spot*.01:null),
  dex:weighted(r.oi,positive(spot)&&finite(r.delta)?r.delta*spot:null),
  vex:weighted(r.oi,positive(spot)&&bs?r.kind*bs.vanna*spot:null),charm:weighted(r.oi,positive(spot)&&bs?r.kind*bs.charm*spot:null),
  theta:weighted(r.oi,r.theta),vega:weighted(r.oi,r.vega),notional:weighted(r.oi,positive(spot)?spot:null),
  callOi:r.kind===1?r.oi:0,putOi:r.kind===-1?r.oi:0,
 };
}
type Headline=Pick<ChainSummary,"spot"|"front"|"atmIv"|"skew25"|"rr25"|"fly25"|"expectedMove"|"maxPain">;
function headline(rows:ChainRow[],spot:number,now:number):Headline{
  const expiries = listExpiries(rows, now);
  const front = expiries.find((e) => e.dte >= 1) ?? expiries[0] ?? null;
  const frontRows = front ? rows.filter((r) => r.exp === front.label) : [];
  const vol = front ? expiryVol(frontRows) : { atmIv: null, skew25: null, rr25: null, fly25: null, fwd: 0 };
  const T = front ? yearsTo(front.ts, now) : 0;
  const fwdFront = vol.fwd > 0 ? vol.fwd : spot;
  const expectedMove =
    front && vol.atmIv != null && fwdFront > 0
      ? { sigma1: fwdFront * (vol.atmIv / 100) * Math.sqrt(T), straddle: fwdFront * (vol.atmIv / 100) * Math.sqrt(T) * Math.sqrt(2 / Math.PI), dte: front.dte }
      : null;

  return {spot,front,atmIv:vol.atmIv,skew25:vol.skew25,rr25:vol.rr25,fly25:vol.fly25,expectedMove,maxPain:maxPain(frontRows)};
}
export type SummaryDetail="headline"|"strikes"|"full";
export function summarize(all:ChainRow[],filter:ChainFilter,now=Date.now(),options:{detail?:SummaryDetail}={}):ChainSummary{
  const rows=selectRows(all,filter,now),spot=spotOf(all,now),head=headline(rows,spot,now),detail=options.detail??"full";
  if(detail==="headline"){
   // The contract table needs only the headline. Do not compute 61 dealer-gamma scenarios
   // for an invisible chart; "not computed" is never advertised as measured zero.
   const totals={gex:null,dex:null,vex:null,charm:null,theta:null,vega:null,notional:null,callOi:null,putOi:null,pcr:null};
   const measured={gex:0,dex:0,vex:0,charm:0,theta:0,vega:0,notional:0,callOi:0,putOi:0};
   return {...head,totals,coverage:{exposuresComputed:false,rows:rows.length,measured,profile:0},strikes:[],profile:[],zeroGamma:null,callWall:null,putWall:null,regime:null};
  }
  const tot=buckets();
  const byStrike=new Map<number,{sum:ReturnType<typeof buckets>;callGex:ReturnType<typeof sumBucket>;putGex:ReturnType<typeof sumBucket>}>();
  const measured=Object.fromEntries(EXPOSURES.map(k=>[k,0])) as Record<ExposureMetric,number>;
  let profileKnown=0;
  for(const r of rows){
   let st=byStrike.get(r.strike);if(!st){st={sum:buckets(),callGex:sumBucket(),putGex:sumBucket()};byStrike.set(r.strike,st);}
   const v=contributions(r,spot,now);for(const key of EXPOSURES){addTo(tot[key],v[key]);addTo(st.sum[key],v[key]);}
   addTo(st.callGex,r.kind===1?v.gex:0);addTo(st.putGex,r.kind===-1?v.gex:0);
   if(r.oi===0||(positive(r.oi)&&positive(r.iv)&&positive(r.fwd)))profileKnown++;
  }
  const result={} as Vec;for(const key of EXPOSURES){result[key]=measuredTotal(tot[key]);measured[key]=tot[key].known;}
  const totals={...result,pcr:positive(result.callOi)&&nonnegative(result.putOi)?result.putOi/result.callOi:null};
  const strikes:StrikeExposure[]=[];
  for(const [strike,st] of byStrike){
   const callGex=measuredTotal(st.callGex),putGex=measuredTotal(st.putGex),netGex=measuredTotal(st.sum.gex);
   const callOi=measuredTotal(st.sum.callOi),putOi=measuredTotal(st.sum.putOi);
   if(!finite(callGex)||!finite(putGex)||!finite(netGex)||!finite(callOi)||!finite(putOi))continue;
   strikes.push({strike,callGex,putGex,netGex,callOi,putOi,dex:measuredTotal(st.sum.dex),vex:measuredTotal(st.sum.vex),charm:measuredTotal(st.sum.charm)});
  }
  strikes.sort((a,b)=>a.strike-b.strike);
  const profile: ProfilePoint[] = [];
  if (detail==="full" && spot>0 && rows.length>0 && profileKnown===rows.length) {
    for (let i = -30; i <= 30; i++) {
      const S = spot * (1 + i * 0.01);
      profile.push({ spot: S, gex: gexAt(rows, spot, S, now) });
    }
  }
  let zeroGamma = spot > 0 ? findZeroGamma(profile, spot) : null;
  // Polish the interpolated crossing on the exact profile (Brent within its 1% bracket).
  if (zeroGamma != null && spot > 0) {
    const lo = Math.max(spot * 0.69, zeroGamma - spot * 0.01);
    const hi = Math.min(spot * 1.31, zeroGamma + spot * 0.01);
    const refined = brentRoot((S) => gexAt(rows, spot, S, now), lo, hi, spot * 1e-7, 40);
    if (refined != null && Number.isFinite(refined)) zeroGamma = refined;
  }

  const callWall = finite(totals.gex)?closestBy(strikes.filter((s) => s.callGex > 0), (s) => -s.callGex)?.strike ?? null:null;
  const putWall = finite(totals.gex)?closestBy(strikes.filter((s) => s.putGex < 0), (s) => s.putGex)?.strike ?? null:null;

  // Sign of exposure at the current forward, not the side of a potentially multiple crossing.
  const regime = finite(totals.gex)&&totals.gex !== 0 ? (totals.gex > 0 ? "dampened" : "amplified") : null;
  return {
    ...head,strikes,profile,zeroGamma,callWall,putWall,totals,coverage:{exposuresComputed:true,rows:rows.length,measured,profile:profileKnown},regime,
  };
}

// ─── Smile, term structure, surface ──────────────────────────────────────────

export type SmilePoint = { strike: number; iv: number; call: number | null; put: number | null };

/** One IV per strike: out-of-the-money side, which is the liquid one. */
export function smilePoints(rows: ChainRow[]): SmilePoint[] {
  const fwd = rows.find((r) => positive(r.fwd))?.fwd ?? 0;
  const by = new Map<number, SmilePoint>();
  for (const r of rows) {
    if (!positive(r.iv)) continue;
    const p = by.get(r.strike) ?? { strike: r.strike, iv: 0, call: null, put: null };
    if (r.kind === 1) p.call = r.iv;
    else p.put = r.iv;
    by.set(r.strike, p);
  }
  const out = [...by.values()].sort((a, b) => a.strike - b.strike);
  for (const p of out) {
    const otm = p.strike >= fwd ? p.call : p.put;
    p.iv = otm ?? p.call ?? p.put ?? 0;
  }
  return out.filter((p) => p.iv > 0);
}

const SMILE_CACHE = new WeakMap<SmilePoint[], (k: number) => number | null>();

/**
 * Monotone cubic (Fritsch–Carlson) in log-strike: smooth between quotes,
 * never overshoots them, and null outside the quoted range.
 */
export function interpSmile(points: SmilePoint[], K: number): number | null {
  if (!points.length || !(K > 0)) return null;
  if (K < points[0].strike || K > points[points.length - 1].strike) return null;
  let f = SMILE_CACHE.get(points);
  if (!f) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const p of points) {
      const x = Math.log(p.strike);
      if (xs.length && x <= xs[xs.length - 1]) continue;
      xs.push(x);
      ys.push(p.iv);
    }
    f = monotoneCubic(xs, ys);
    SMILE_CACHE.set(points, f);
  }
  return f(Math.log(K));
}

/** Strike at which option holders' total intrinsic payoff (calls + puts, by OI) is smallest. */
export function maxPain(rows: ChainRow[]): number | null {
  // The intrinsic payout is convex and piecewise linear in settlement S.
  // Its right derivative at K_i is Σ calls at or below K_i − Σ puts above K_i.
  // The first nonnegative derivative therefore selects the same (leftmost on a tie)
  // minimizer as enumerating every positive-OI strike, in O(n + k log k), not O(nk).
  const by=new Map<number,{call:number;put:number}>();
  for(const r of rows){
   if(!nonnegative(r.oi)||!positive(r.strike))return null;if(r.oi===0)continue;
   const x=by.get(r.strike)??{call:0,put:0};if(r.kind===1)x.call+=r.oi;else x.put+=r.oi;by.set(r.strike,x);
  }
  const strikes=[...by.keys()].sort((a,b)=>a-b);if(strikes.length<2)return null;
  const putsAbove=new Float64Array(strikes.length);let right=0,rightComp=0;
  for(let i=strikes.length-1;i>=0;i--){putsAbove[i]=right;const y=by.get(strikes[i])!.put-rightComp,z=right+y;rightComp=(z-right)-y;right=z;}
  let left=0,leftComp=0;
  for(let i=0;i<strikes.length;i++){const y=by.get(strikes[i])!.call-leftComp,z=left+y;leftComp=(z-left)-y;left=z;if(left>=putsAbove[i])return strikes[i];}
  return null;
}

export type TermPoint = Expiry & { atmIv: number | null; skew25: number | null; fwd: number; oi: Observation };

export function termStructure(all: ChainRow[], now = Date.now()): TermPoint[] {
  const rows = selectRows(all, {}, now);
  return listExpiries(rows, now).map((e) => {
    const slice = rows.filter((r) => r.exp === e.label);
    const v = expiryVol(slice);
    return { ...e, ...v, oi: strictSum(slice.map(r=>r.oi)) };
  });
}

export type Surface = { expiries: Expiry[]; strikes: number[]; iv: (number | null)[][]; min: number; max: number };

/** Uniform strike grid × listed expiries; each expiry's OTM smile interpolated onto it. */
export function buildSurface(all: ChainRow[], spot: number, range: number, maxDte: number, cols = 44, now = Date.now()): Surface {
  const rows = selectRows(all, { maxDte }, now);
  const expiries = listExpiries(rows, now);
  const lo = spot * (1 - range);
  const hi = spot * (1 + range);
  const strikes = Array.from({ length: cols }, (_, i) => lo + ((hi - lo) * i) / (cols - 1));
  let min = Infinity;
  let max = -Infinity;
  const iv = expiries.map((e) => {
    const pts = smilePoints(rows.filter((r) => r.exp === e.label));
    return strikes.map((K) => {
      const v = interpSmile(pts, K);
      if (v != null) {
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
      return v;
    });
  });
  const keep = iv.map((r) => r.filter((v) => v != null).length >= 3);
  return {
    expiries: expiries.filter((_, i) => keep[i]),
    strikes,
    iv: iv.filter((_, i) => keep[i]),
    min: Number.isFinite(min) ? min : 0,
    max: Number.isFinite(max) ? max : 1,
  };
}

// ─── Flow ────────────────────────────────────────────────────────────────────

export type OptTrade = {
  id: string;
  ts: number;
  sym: string;
  exp: string;
  expTs: number;
  strike: number;
  kind: OptKind;
  side: 1 | -1 | null;
  size: number;
  price: Observation;
  iv: Observation;
  index: Observation;
  block: boolean;
  timeSource: "exchange" | "receipt" | "unspecified";
  unitUsd: Observation;
  premium: Observation;
  /** Call buys and put sells are positive. A missing aggressor has no inferred sign. */
  signed: Observation;
  legacy: boolean;
};

export function decodeTrades(rows: WireTrade[]): OptTrade[] {
  const out: OptTrade[] = [];
  for (const r of rows) {
    if (!Array.isArray(r) || !(r.length === 11 || (r[11] === 2 && (r.length === 12 || r.length === 13 || (r.length === 14 && (r[13] === 0 || r[13] === 1))))) ||
        typeof r[0] !== "string" || !r[0] || typeof r[2] !== "string" || !positive(r[1]) || !positive(r[3]) ||
        !positive(r[6]) || (r[4] !== 1 && r[4] !== -1)) continue;
    const exp = expiryOf(r[2]), expTs = parseExpiry(exp);
    if (expTs === null) continue;
    const legacy = r.length === 11;
    // Old writers defaulted unknown aggressors to +1, and absent price/IV to zero.
    const side = r[5] === -1 ? -1 : r[5] === 1 && !legacy ? 1 : null;
    const price = nonnegative(r[7]) && !(legacy && r[7] === 0) ? r[7] : null;
    const iv = nonnegative(r[8]) && !(legacy && r[8] === 0) ? r[8] : null;
    const index = positive(r[9]) ? r[9] : null;
    const observedUsd = r.length >= 13 ? r[12] : price !== null && index !== null ? price * index : null;
    const unitUsd = nonnegative(observedUsd) ? observedUsd : null;
    const paid = unitUsd === null ? null : unitUsd * r[6];
    const premium = nonnegative(paid) ? paid : null;
    const signed = premium !== null && side !== null ? (premium === 0 ? 0 : premium * r[4] * side) : null;
    out.push({ id: r[0], ts: r[1], sym: r[2], strike: r[3], kind: r[4], side, size: r[6],
      exp, expTs, price, iv, index, block: r[10] === 1, unitUsd, premium, signed, legacy,
      timeSource: r[13] === 1 ? "exchange" : r[13] === 0 ? "receipt" : "unspecified" });
  }
  return out;
}

const tapeEpochRank = { unspecified:0, receipt:1, exchange:2 } as const;
const tapeIdentity = (t: OptTrade) => JSON.stringify([t.sym,t.id]);
const lexical = (a:string,b:string) => a<b?-1:a>b?1:0;

/** An inclusive cursor/reconnect can redeliver the same execution with better
 * evidence. Only replace it with a single strictly richer, non-conflicting
 * observation. Do not mix prices, timestamps or sides across contradictory
 * records; the feed has no correction sequence. */
function richerPrint(prior: OptTrade, next: OptTrade): boolean {
  if (prior.strike!==next.strike || prior.size!==next.size || prior.kind!==next.kind ||
      (prior.block&&!next.block) || (!prior.legacy&&next.legacy)) return false;
  const a=tapeEpochRank[prior.timeSource], b=tapeEpochRank[next.timeSource];
  if (b<a || (prior.ts!==next.ts && !(next.timeSource==="exchange" && prior.timeSource!=="exchange"))) return false;
  let richer=b>a || (prior.legacy&&!next.legacy) || (!prior.block&&next.block);
  for(const field of ["side","price","unitUsd","premium","iv","index"] as const){
    const was=prior[field], observed=next[field];
    if(was!==null && was!==observed) return false; // no downgrades or silent corrections
    if(was===null && observed!==null) richer=true;
  }
  return richer;
}

export function mergeTrades(prev: OptTrade[], incoming: OptTrade[], cap = 6000): OptTrade[] {
  if (!incoming.length) return prev;
  const byId = new Map(prev.map(t=>[tapeIdentity(t),t]));
  let changed=false;
  for(const t of incoming){
    const key=tapeIdentity(t), prior=byId.get(key);
    if(!prior || richerPrint(prior,t)){byId.set(key,t);changed=true;}
  }
  if(!changed) return prev;
  // Lexical ties are for repeatable presentation only, not inferred exchange ordering.
  const sorted=[...byId.values()].sort((a,b)=>b.ts-a.ts || lexical(a.sym,b.sym) || lexical(a.id,b.id)).slice(0,cap);
  return sorted.length===prev.length && sorted.every((t,i)=>t===prev[i]) ? prev : sorted;
}

// These are consumed by the Options Tape only; the old import path remains valid.
export { topContracts, hedgeFlow } from "./tapeMetrics";
