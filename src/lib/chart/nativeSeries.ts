import {alignBandToBars,alignReadingToBars} from "@/lib/alignSeries";
import {resolveSeriesColor} from "@/lib/chartColors";
import {prepareChartBars,isCandleBody} from "@/lib/chart/chartBars";
import {latestFsaeZones,fsaeZoneNearPrice,detectFsaeTouchesAgainstZones} from "@/lib/chart/fsaeZones";
import type {Bar,ReadingSeries,ReadingSpec} from "@/lib/api/types";
import type {NativeCandle,NativePoint} from "./nativeMath";
import type {NativeTrace,NativeBand,NativePriceLine} from "@/components/chart/NativeChart";
export type InstanceStyle={color?:string;opacity?:number;width?:number;dash?:number[]};
const READING_COLORS: Record<string, string> = {
  "hmm.state_probabilities.bull": "#2677fe",
  "hmm.state_probabilities.range": "#8b949e",
  "hmm.state_probabilities.bear": "#ef5350",
  "hmm.entropy": "#d29922",
  "hmm.confidence": "#2f81f7",
  "hmm.expected_remaining_duration": "#d2a8ff",
  "hmm.p_transition": "#ffa657",
  "hsmm.state_probabilities.bull": "#2677fe",
  "hsmm.state_probabilities.range": "#8b949e",
  "hsmm.state_probabilities.bear": "#ef5350",
  "hsmm.entropy": "#d29922",
  "hsmm.confidence": "#2f81f7",
  "hsmm.state_certainty": "#58a6ff",
  "hsmm.p_stay_next_bar": "#3fb950",
  "hsmm.p_transition": "#ffa657",
  "hsmm.remaining_duration_bars": "#d2a8ff",
  "hsmm.expected_duration_bars": "#a371f7",
  "hsmm.state_age_bars": "#79c0ff",
  "hmm.hsmm.run_so_far": "#79c0ff",
  "hmm.hsmm.survival": "#3fb950",
  "hmm.hsmm.hazard": "#f85149",
  "prob.expected_volatility": "#a371f7",
  "prob.event_intensity": "#f778ba",
  "prob.cascade_probability": "#ef5350",
  "prob.regime_entropy": "#d29922",
  "prob.market_instability": "#ff7b72",
  "fsae.confidence": "#2f81f7",
  "forecast.ensemble.confidence": "#58a6ff",
  "forecast.ensemble.model_agreement": "#a371f7",
  "forecast.return_quantiles.p50": "#d29922",
  "forecast.ensemble.p50": "#58a6ff",
  "forecast.kalman.fair_value": "#3fb950",
  "forecast.price_bands": "rgba(88, 166, 255, 0.18)",
  "forecast.price_bands.lower": "#ef535088",
  "forecast.price_bands.upper": "#2677fe88",
  "nsde.strength": "#7fb0ff",
  "nsde.direction_confidence": "#3fb950",
};


export function nativeCandles(bars:Bar[],timeframe?:string):NativeCandle[]{
 const prepared=prepareChartBars(bars,timeframe),volumes=new Map(prepared.ordered.map(b=>[Date.parse(b.ts_open),b.volume]));
 return prepared.candles.map(p=>isCandleBody(p)?{at:Number(p.time)*1000,open:p.open,high:p.high,low:p.low,close:p.close,...(volumes.get(Number(p.time)*1000)!=null?{volume:volumes.get(Number(p.time)*1000)!}:{})}:{at:Number(p.time)*1000});
}
export function nativeReadingPoints(bars:Bar[],points:{ts_open:string;value:number|null}[],options?:Parameters<typeof alignReadingToBars>[2]):NativePoint[]{
 if(!bars.length)return points.map(p=>({at:Date.parse(p.ts_open),value:p.value}));
 return alignReadingToBars(bars,points,{padToBars:true,...options}).map(p=>({at:Number(p.time)*1000,value:p.value??null}));
}
export function nativeReadings(bars:Bar[],readings:ReadingSeries[],catalog:ReadingSpec[],styles:Record<string,InstanceStyle>={}){
 const overlays:NativeTrace[]=[],panes:NativeTrace[]=[],bands:NativeBand[]=[],priceLines:NativePriceLine[]=[],markers:number[]=[];
 const specs=new Map(catalog.map(s=>[s.id,s]));const close=[...bars].reverse().find(b=>b.close!=null)?.close;
 for(const r of readings){const spec=specs.get(r.reading_id);if(!spec)continue;const style=styles[r.reading_id]??styles[spec.id];const color=resolveSeriesColor(style?.color??READING_COLORS[spec.id]??"#58a6ff",style?.opacity??1);
  if(spec.default_render==="band"){
   const points=alignBandToBars(bars,r.points,{timeframe:bars[0]?.timeframe}).map(p=>({at:Number(p.time)*1000,lower:"lower" in p?p.lower:NaN,upper:"upper" in p?p.upper:NaN}));
   bands.push({id:r.reading_id,color:resolveSeriesColor(style?.color??"#58a6ff",(style?.opacity??1)*.16),points});continue;
  }
  const overlay=spec.default_render==="overlay"||spec.default_render==="heatmap";
  if(overlay){const zones=latestFsaeZones(r.points);if(zones.length){for(const z of zones)for(const value of [z.zone_low,z.zone_high])if(fsaeZoneNearPrice(value,close??value))priceLines.push({value,color,label:`FSAE ${(z.anomaly_score??z.confidence??.5).toFixed(2)}`});markers.push(...detectFsaeTouchesAgainstZones({bars,zones}).map(t=>Date.parse(t.ts_open)));continue;}}
  const trace:NativeTrace={id:r.reading_id,name:spec.label,color,width:style?.width,dash:style?.dash,autoscale:!overlay,type:spec.default_render==="area"?"area":"line",points:nativeReadingPoints(bars,r.points,{asPriceOverlay:overlay,holdThroughTf:r.model_timeframe??undefined,timeframe:bars[0]?.timeframe})};
  (overlay?overlays:panes).push(trace);
 }
 return {overlays,panes,bands,priceLines,markers};
}
