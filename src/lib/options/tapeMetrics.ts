import type { OptTrade } from "./analytics";
import { addTo, finite, positive, sumBucket, type CoverageSum } from "./observations";

export type TapeFilter = { kind: "all" | "calls" | "puts"; minPremium: number; blocksOnly: boolean };
export function matchesPrint(t: OptTrade, f: TapeFilter) {
  return (f.kind === "all" || t.kind === (f.kind === "calls" ? 1 : -1)) &&
    (!f.blocksOnly || t.block) && (f.minPremium <= 0 || (t.premium !== null && t.premium >= f.minPremium));
}

function buckets() {
  return { gross: sumBucket(), directional: sumBucket(), calls: sumBucket(), puts: sumBucket(), side: 0, legacy: 0 };
}
export type FlowCoverage = ReturnType<typeof buckets>;
function record(c: FlowCoverage, t: OptTrade) {
  addTo(c.gross, t.premium); addTo(c.directional, t.signed); addTo(t.kind === 1 ? c.calls : c.puts, t.premium);
  if (t.side !== null) c.side++;
  if (t.legacy) c.legacy++;
}
export function tapeCoverage(rows: readonly OptTrade[]) {
  const c = buckets(); for (const t of rows) record(c, t); return c;
}
export function knownAmount(b: CoverageSum) { return b.known > 0 && finite(b.amount) ? b.amount : null; }
export function completeAmount(b: CoverageSum) { return b.known === b.rows ? knownAmount(b) : null; }
type Group = { trade: OptTrade; coverage: FlowCoverage };
function group<K>(rows: readonly OptTrade[], key: (t: OptTrade) => K) {
  const m = new Map<K, Group>();
  for (const t of rows) {
    const k = key(t); let g = m.get(k);
    if (!g) { g = { trade: t, coverage: buckets() }; m.set(k, g); }
    record(g.coverage, t);
  }
  return m;
}
const byKnown = (a: Group, b: Group) => (knownAmount(b.coverage.gross) ?? -1) - (knownAmount(a.coverage.gross) ?? -1);
export function topContracts(trades: OptTrade[], limit = 10) {
  return [...group(trades, t => t.sym).values()].sort((a,b) => byKnown(a,b) || a.trade.sym.localeCompare(b.trade.sym)).slice(0, limit);
}
const strikePageSize=16, defaultMaturities=8;
/** Limit maturities first, rank strikes inside those maturities, then compute
 * the colour scale and ranking from the cells that can actually be seen. */
export function landingMap(trades: OptTrade[],selection:{expiry?:string|null;page?:number}={}) {
  const availableExpiries=[...new Map(trades.map(t=>[t.exp,t.expTs])).entries()]
    .sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0])).map(([e])=>e);
  const exps=selection.expiry==null?availableExpiries.slice(0,defaultMaturities)
    :availableExpiries.filter(e=>e===selection.expiry); // an evicted selection is empty, not another expiry
  const allowed=new Set(exps), scoped=trades.filter(t=>allowed.has(t.exp));
  const ranked=[...group(scoped,t=>t.strike).values()].sort((a,b)=>byKnown(a,b)||a.trade.strike-b.trade.strike);
  const pages=Math.ceil(ranked.length/strikePageSize);
  const ask=selection.page??0;
  const page=Number.isFinite(ask)?Math.max(0,Math.min(Math.max(0,pages-1),Math.floor(ask))):0;
  const first=page*strikePageSize;
  const ladder=ranked.slice(first,first+strikePageSize).sort((a,b)=>a.trade.strike-b.trade.strike);
  const strikes=new Set(ladder.map(g=>g.trade.strike));
  const visible=scoped.filter(t=>strikes.has(t.strike)), cells=group(visible,t=>`${t.exp}|${t.strike}`);
  const observed=[...cells.values()];
  const maxAbs=observed.reduce((n,g)=>Math.max(n,Math.abs(completeAmount(g.coverage.directional)??0)),0);
  const top=observed.filter(g=>g.coverage.gross.known).sort((a,b)=>byKnown(a,b)||a.trade.expTs-b.trade.expTs||a.trade.strike-b.trade.strike).slice(0,3);
  return {cells,exps,ladder,maxAbs,top,availableExpiries,totalPrints:trades.length,expiryPrints:scoped.length,visiblePrints:visible.length,
    totalStrikes:ranked.length,firstRank:ranked.length?first+1:0,lastRank:first+ladder.length,page,pages};
}
/** Observed gross only: a group of fills at the same timestamp has a single
 * cumulative close. The source does not establish an order within that instant. */
export function premiumWalk(trades: OptTrade[]) {
  const calls: [number, number][] = [], puts: [number, number][] = [];
  let callSum = 0, putSum = 0;
  for (const t of [...trades].sort((a,b) => a.ts-b.ts)) {
    if (t.premium === null) continue;
    const series = t.kind === 1 ? calls : puts;
    const total = t.kind === 1 ? (callSum += t.premium) : (putSum += t.premium);
    if (series.length && series[series.length-1][0] === t.ts) series[series.length-1][1] = total;
    else series.push([t.ts,total]);
  }
  return {calls, puts};
}
/** Indicative scenario only: current chain delta; no identity or historical dealer position inferred. */
export function hedgeFlow(trades: OptTrade[], deltaOf: (sym: string) => number | undefined) {
  const units=sumBucket(), usd=sumBucket();
  for (const t of trades) {
    const d=deltaOf(t.sym);
    const u=t.side!==null && finite(d) && Math.abs(d)<=1 && positive(t.size) ? t.side*d*t.size : null;
    addTo(units,finite(u)?u:null); addTo(usd,finite(u) && positive(t.index) && finite(u*t.index) ? u*t.index : null);
  }
  return { units:completeAmount(units), usd:completeAmount(usd), observations:units.known, usdObservations:usd.known, total:trades.length };
}
