import type { SourceCoverage, VenueCoverage } from "./map";

export const defaults={
  range:"24h",exchange:"",mode:"levels" as "levels"|"heatmap",zones:true,prints:true,
  side:"both" as "both"|"long"|"short",radius:.03,contrast:1,
};
export const exchanges=["binance","bybit","okx","gate","bitget"];
export const ranges=["6h","24h","72h","7d"];
export function preferences(raw:unknown):typeof defaults{
  if(!raw||typeof raw!=="object")return defaults;
  const v=raw as Partial<typeof defaults>;
  const prints=v.prints!==false;
  return {
    range:v.range&&ranges.includes(v.range)?v.range:defaults.range,
    exchange:v.exchange&&exchanges.includes(v.exchange)?v.exchange:"",
    mode:v.mode==="heatmap"?"heatmap":"levels",
    side:v.side==="long"||v.side==="short"?v.side:"both",
    zones:!prints||v.zones!==false,prints,
    radius:typeof v.radius==="number"&&[0,.03,.05,.1].includes(v.radius)?v.radius:.03,
    contrast:typeof v.contrast==="number"&&v.contrast>=.2&&v.contrast<=3?v.contrast:1,
  };
}

export const reportCount=(v:VenueCoverage)=>v.reported.long+v.reported.short+v.reported.unknown;
const OI_FRESHNESS_MS=15*60_000;
const coverageInteger=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
export const coverageOiStale=(v:VenueCoverage,end:number)=>
  v.stale||(coverageInteger(v.last_oi_at)&&end-v.last_oi_at>OI_FRESHNESS_MS);

/** The graph cannot certify a time-supported pair from counts alone. An OI
 * sample may precede the window (the source may carry it to the first close),
 * but cannot have occurred after that venue's last observed close. */
function hasConsistentTimes(v:VenueCoverage,c:SourceCoverage){
  const price=v.last_price_at,oi=v.last_oi_at;
  const priceValid=coverageInteger(price)&&price>c.start_exclusive&&price<=c.end_inclusive&&price%c.interval_ms===0;
  if(v.bars===0?price!==null:!priceValid)return false;
  const timed=v.paired-v.unknown_oi_time;
  return timed===0?oi===null:coverageInteger(oi)&&priceValid&&oi<=price;
}
/** Old payloads with undated samples don't say which of their zeros were timed. */
export function timedZeroCount(v:VenueCoverage):number|null{
  return v.timed_zero_oi ?? (v.unknown_oi_time===0||v.zero_oi===0?v.zero_oi:null);
}
export function coverageStats(c:SourceCoverage){
  const expected=Math.floor(c.end_inclusive/300000)-Math.floor(c.start_exclusive/300000);
  const integer=coverageInteger;
  if(!integer(c.start_exclusive)||!integer(c.end_inclusive)||c.end_inclusive<=c.start_exclusive||typeof c.truncated!=="boolean"||!Array.isArray(c.sources)||c.interval_ms!==300000||expected<=0||c.expected_per_venue!==expected||
    c.sources.some(v=>!v||typeof v.exchange!=="string"||!v.exchange||typeof v.stale!=="boolean"||typeof v.in_model!=="boolean")||
    new Set(c.sources.map(s=>s.exchange)).size!==c.sources.length||c.sources.some(v=>
      !v.reported||![v.paired,v.bars,v.zero_oi,v.unknown_oi_time,v.missing_bars,v.missing_oi,v.stale_rows,v.plotted,
        v.reported.long,v.reported.short,v.reported.unknown].every(integer)||
        v.paired+v.stale_rows+v.missing_oi!==v.bars||v.bars+v.missing_bars!==expected||
        v.zero_oi>v.paired||v.unknown_oi_time>v.paired||v.plotted>reportCount(v)||!hasConsistentTimes(v,c)||
        (v.timed_zero_oi!==undefined&&(!integer(v.timed_zero_oi)||v.timed_zero_oi>v.zero_oi||
          v.timed_zero_oi>v.paired-v.unknown_oi_time||v.zero_oi-v.timed_zero_oi>v.unknown_oi_time))))return null;
  const priced=c.sources.filter(v=>v.bars>0||v.in_model||v.contract);
  return {
    expected,priced:priced.length,paired:priced.filter(v=>v.paired===expected&&!v.unknown_oi_time&&!coverageOiStale(v,c.end_inclusive)).length,
    reporting:c.sources.filter(v=>reportCount(v)>0).length,
    events:c.sources.reduce((total,v)=>total+reportCount(v),0),
    plotted:c.sources.reduce((total,v)=>total+v.plotted,0),
  };
}

export function viewRange(map:{current_price:number;price_edges:number[]},radius:number):[number,number]{
  const floor=map.price_edges[0],ceiling=map.price_edges.at(-1)!;
  return radius?[Math.max(floor,map.current_price*(1-radius)),Math.min(ceiling,map.current_price*(1+radius))]:[floor,ceiling];
}
