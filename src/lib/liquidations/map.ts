export type MapMode = "estimated" | "long" | "short" | "real" | "both";
export type VenueCoverage = {
  exchange:string; contract:string|null; in_model:boolean; bars:number; paired:number;
  missing_bars:number; missing_oi:number; stale_rows:number; zero_oi:number; timed_zero_oi?:number; unknown_oi_time:number;
  last_oi_at:number|null; last_price_at:number|null; stale:boolean;
  feed:"unsupported"|"full_feed"|"sampled_per_symbol_second"|"unknown";
  plotted:number; reported:Record<"long"|"short"|"unknown",number>;
};
export type SourceCoverage = {
  symbol:string; start_exclusive:number; end_inclusive:number; interval_ms:number; expected_per_venue:number;
  truncated:boolean; sources:VenueCoverage[];
};
export type WireMap = {
  stale?:boolean; stale_reason?:string;
  source_coverage?:SourceCoverage;
  params?:{half_life_h:number;leverages:number[];leverage_weights:number[];maintenance_margin?:number;closing_fee?:number};
  source_meta?:{price_source_id?:string;price_source?:string;volume_unit?:string;bar_timestamp?:string;entry_price?:string};
  release?: string;
  validity?: import("@/lib/labs/types").ModelValidity;
  data_quality?: { oi_coverage: number; identified_long_fraction: number; identified_short_fraction: number; stale_venues: string[] };
  symbol: string; model: string; version: string; range: string;
  computeBackend: string; computed_ms: number; as_of: number; generated_at: number;
  current_price: number; interval_ms: number; timestamps: number[]; price_edges: number[];
  shape: [number, number]; encoding: string; tiles: Record<string, string>;
  zones: { price: number; long: number; short: number; confidence: number }[];
  candles: { timestamp: number; open: number; high: number; low: number; close: number; volume: number }[];
  venues: { exchange: string; rows: number; oi_rows: number; mark_rows: number; gap_rows: number; last_price_at: number; last_oi_at: number; history_hours: number }[];
  exposure: { exchange: string; oi_base: number; modelled_long_base: number; modelled_short_base: number; unlocated_long_base: number; unlocated_short_base: number }[];
  diagnostics: { calibrated: boolean; walk_forward_prints: number; zone_capture_notional_fraction: number | null; validation_state: string };
  targets?: {price:number;low:number;high:number;side:"long"|"short";quote_notional:number;quality:number;prominence:number;active_hours:number;price_reach_probability:number|null;price_reach_interval:number[]|null;
    /** Liq Map 2.0: notional-weighted age, change of the same price bins over 4h, calibrated closes if crossed, FHS touch odds. */
    age_hours?:number;change_4h?:number|null;trend?:"building"|"fading"|"stable"|"new";
    expected_close_usd?:number;expected_close_interval?:[number,number];touch_probability?:{"1h":number;"4h":number;"24h":number}|null}[];
  /** Monte Carlo 1.1: which side's nearest level price reaches first. */
  pressure?: {long_level:number;short_level:number;"1h":{short_first:number;long_first:number;neither:number};"4h":{short_first:number;long_first:number;neither:number}}|null;
  /** Nearest levels on each side and the result of the pre-registered first-touch check (stage 4Б). */
  side_first?: {long_level:number;short_level:number;verified:Record<string,boolean>;check:SideFirstCheck}|null;
  calibration?: {realisation:{ratio:number|null;low:number|null;high:number|null;basis:string};touch:string|null;half_life_hours:number;profit_tilt:number};
  price_reach_scenarios?: {horizon_minutes:number;paths:number;method:string;calibrated:boolean}|null;
  events?: {timestamp:number;price:number;reported_price:number;price_kind:string;reference_kind:string;exchange:string;position_side:string;quantity:number}[];
  warnings: string[];
};
export type LiquidationMap = Omit<WireMap, "tiles"> & { tiles: Record<string, Float32Array> };
const NATIVE_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

export function decodeMap(w: WireMap): LiquidationMap {
  if (w.encoding !== "base64-float32-le-time-major") throw new Error("Unsupported map encoding");
  const [rows, bins] = w.shape;
  if (rows < 1 || rows > 721 || bins < 64 || bins > 384 || w.timestamps.length !== rows || w.price_edges.length !== bins + 1) {
    throw new Error("Invalid map dimensions");
  }
  if (
    w.timestamps.some((t, i) => !Number.isFinite(t) || (i > 0 && t <= w.timestamps[i - 1])) ||
    w.price_edges.some((p, i) => !Number.isFinite(p) || p <= 0 || (i > 0 && p <= w.price_edges[i - 1]))
  ) {
    throw new Error("Invalid map coordinates");
  }
  const tileLength = rows * bins;
  const tiles: Record<string, Float32Array> = {};
  const keys = ["long", "short", "confidence", "real_long", "real_short", "real_unknown", ...(["prior_long", "prior_short"].filter((key) => w.tiles[key] != null))];
  for (const key of keys) {
    const bytes = Uint8Array.from(atob(w.tiles[key]), (c) => c.charCodeAt(0));
    if (bytes.byteLength !== tileLength * Float32Array.BYTES_PER_ELEMENT) throw new Error("Incomplete map tile");
    let values: Float32Array;
    if (NATIVE_LITTLE_ENDIAN) {
      // Each tile owns this decoded byte buffer; view it directly instead of copying every float.
      values = new Float32Array(bytes.buffer, bytes.byteOffset, tileLength);
    } else {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      values = new Float32Array(tileLength);
      for (let i = 0; i < tileLength; i++) values[i] = view.getFloat32(i * Float32Array.BYTES_PER_ELEMENT, true);
    }
    for (let i = 0; i < values.length; i++) {
      if (!Number.isFinite(values[i]) || values[i] < 0 || (key === "confidence" && values[i] > 1)) throw new Error("Invalid map value");
    }
    tiles[key] = values;
  }
  return { ...w, tiles };
}
export function lowerBound(values: number[],t:number):number { let l=0,r=values.length;while(l<r){const m=(l+r)>>>1;if(values[m]<t)l=m+1;else r=m;}return l; }
export function mapCell(map:LiquidationMap,t:number,p:number){
  if (!Number.isFinite(t) || !Number.isFinite(p) || t > map.as_of + map.interval_ms) return null;
  const upper=(values:number[],target:number)=>{let lo=0,hi=values.length;while(lo<hi){const mid=(lo+hi)>>>1;if(values[mid]<=target)lo=mid+1;else hi=mid;}return lo;};
  const col=upper(map.timestamps,t)-1,bin=upper(map.price_edges,p)-1;
  if(col<0||col>=map.shape[0]||bin<0||bin>=map.shape[1]||t>=map.timestamps[col]+map.interval_ms)return null;
  const i=col*map.shape[1]+bin;
  return {long:map.tiles.long[i],short:map.tiles.short[i],confidence:map.tiles.confidence[i],real:map.tiles.real_long[i]+map.tiles.real_short[i]+map.tiles.real_unknown[i],asOf:map.timestamps[col]};
}

export type SideFirstCheck = {
  checked: string;
  verified: Record<string, boolean>;
  holdout: string;
  next_check: string;
  result: Record<string, { skill_vs_simple: number; skill_ci90: [number, number]; neither_predicted: number; neither_realised: number }>;
};

/** Never infer a passed calibration from the mere presence of odds on an older server. */
export function sideFirstHorizons(map:Pick<LiquidationMap,"pressure"|"side_first">):("1h"|"4h")[]{
  const {pressure:p,side_first:s}=map;
  if(!p||!s||p.short_level!==s.short_level||p.long_level!==s.long_level||!(s.long_level<s.short_level))return [];
  return (["1h","4h"] as const).filter(h=>{
    if(s.verified?.[h]!==true||!p[h]||s.check?.verified?.[h]!==true||!s.check.result?.[h])return false;
    const values=[p[h].short_first,p[h].long_first,p[h].neither];
    const r=s.check.result[h],ci=r.skill_ci90;
    if(typeof s.check.holdout!=="string"||!s.check.holdout.trim()||!Number.isFinite(r.skill_vs_simple)||r.skill_vs_simple<=0||
       !Array.isArray(ci)||ci.length!==2||!ci.every(Number.isFinite)||ci[0]<=0||ci[1]<ci[0]||
       ![r.neither_predicted,r.neither_realised].every(x=>Number.isFinite(x)&&x>=0&&x<=1))return false;
    return values.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&Math.abs(values.reduce((a,b)=>a+b,0)-1)<.001;
  });
}
