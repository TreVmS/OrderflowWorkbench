import {describe,expect,it} from "vitest";
import {resolveStudyParameters} from "./parameters";
import {analyze,type Job} from "./engine";
import {localStudy,type Sample} from "./calculate";
import {chartCatalog} from "./definitions";

const start=Date.UTC(2026,0,1),step=300000,stamp=(i:number)=>new Date(start+i*step).toISOString();
const src=Array.from({length:132},(_,i):Sample=>{
 const c=100+.2*i+1.5*Math.sin(i/5)+2.4*Math.cos(i/6)+.017*(i%11)**2;
 return {t:start+i*step,open:c,high:c+1+(i%7)*.07,low:c-1-.11*(i%4),close:c,
  volume:100+i%7,turnover:c*(100+i%7),funding:.001,basis:NaN,oi:NaN,notional:NaN,buy:NaN,sell:NaN,delta:NaN};
});
const sampleParams=(id:string):Record<string,number>|undefined=>id.startsWith("macd")?{fast:26,slow:26,signal:9}:["hurst_exponent","fractal_dimension"].includes(id)?{length:17}:
 id.startsWith("vol_")?{length:19}:["roll_std","zscore"].includes(id)?{length:1}:undefined;
const keys=["hurst_exponent","fractal_dimension","roll_std","zscore","vol_expansion","vol_percentile","macd","macd_signal","macd_histogram","funding_shock"];
const job=():Job=>({
 symbol:"BTCUSDT",venue:"bybit",tf:"5m",library:[],failed:[],
 instances:keys.map(metricId=>({id:metricId,metricId,visible:true,layout:"stacked",pipelineTimeframe:"5m",params:sampleParams(metricId)})),
 bars:src.map((r,i)=>({...r,symbol:"BTCUSDT",timeframe:"5m",ts_open:stamp(i)})),
 raw:{funding_pred:src.map((r,i)=>({symbol:"BTCUSDT",timeframe:"5m",ts:stamp(i),n_base_bars:1,funding_rate:r.funding}))},
});
describe("built-in study parameters and local worker status",()=>{
 it("takes its minimums from the actual formula domains",()=>{
   for(const [id,n] of [["hurst_exponent",20],["fractal_dimension",20],["vol_expansion",20],["vol_percentile",20],
     ["roll_std",2],["zscore",2],["volume_zscore_20",2],["volatility_20",2],["funding_zscore",2],["funding_regime",2],
     ["funding_shock",2],["cvd_zscore",2],["cvd_divergence",2],["kyle_lambda_approx",2],["choppiness_index",2],["autocorr",2],["pacf",3],
     ["dfa_2",32],["dfa2_alpha",32],["dfa2_r2",32]] as const){
     expect(resolveStudyParameters(id,{length:n-1}).issue).toMatchObject({kind:"range",field:{name:"length",min:n}});
     expect(resolveStudyParameters(id,{length:n}).issue).toBeNull();
   }
   for(const id of ["returns_1","funding_percentile","median","position_in_range","rsi","atr"]){
     expect(resolveStudyParameters(id,{length:1}).issue).toBeNull();
   }
   for(const id of ["macd","macd_signal","macd_histogram","macd_12_26_9"]){
     expect(resolveStudyParameters(id,{fast:26,slow:26}).issue?.kind).toBe("macd_order");
     expect(resolveStudyParameters(id,{fast:29}).issue?.kind).toBe("macd_order");
     expect(resolveStudyParameters(id,{fast:1,slow:1}).issue?.kind).toBe("range");
     expect(resolveStudyParameters(id,{fast:1,slow:2,signal:1}).issue).toBeNull();
   }
   expect(resolveStudyParameters("rsi",{length:120,smooth:1}).issue).toBeNull();
   expect(resolveStudyParameters("roll_std",{length:120}).issue?.kind).toBe("range");
   expect(resolveStudyParameters("roll_std",{length:2.5}).issue?.kind).toBe("range");
   expect(chartCatalog([]).every(s=>!resolveStudyParameters(s.id,undefined).issue)).toBe(true);
 });

 it("distinguishes invalid saved parameters, legitimate warm-up and quiet funding without changing the saved values",()=>{
   const q=job(),original=JSON.stringify(q.instances),result=analyze(q);
   expect(result.issues.map(x=>x.cause)).toEqual([...Array(9).fill("invalid_parameters"),"quiet"]);
   expect(result.series.slice(0,9).every(x=>!x.points.some(p=>p.value!=null))).toBe(true);
   expect(JSON.stringify(q.instances)).toBe(original);
   q.instances[0].params={length:20};
   q.bars=q.bars.slice(0,17);
   expect(analyze(q).issues[0]?.cause).toBe("warmup");
   q.instances[9].params={length:2}; // mathematically defined window; no shock is not bad configuration
   expect(analyze(q).issues.at(-1)?.cause).toBe("quiet");
 });

 it("keeps legitimate short periods, variable scales, and older recursive lengths",()=>{
   for(const [id,n] of [["hurst_exponent",20],["hurst_exponent",37],["hurst_exponent",60],["hurst_exponent",100],
     ["fractal_dimension",119],["vol_expansion",20],["vol_percentile",20],["zscore",2],["roll_std",2],
     ["atr",120],["rsi",17],["roc",17]] as const){
     const x=localStudy(id,{length:n},src,step).at(-1)?.value;
     expect(Number.isFinite(x),`${id} n=${n}`).toBe(true);
   }
   expect(localStudy("vol_expansion",{length:20},src,step).at(-1)?.value).toBe(1);
   const returns=[Math.log(src[130].close/src[129].close),Math.log(src[131].close/src[130].close)];
   expect(localStudy("roll_std",{length:2},src,step).at(-1)?.value).toBeCloseTo(Math.abs(returns[1]-returns[0])/Math.SQRT2,12);
   expect(localStudy("zscore",{length:2},src,step).at(-1)?.value).toBeCloseTo(Math.sign(returns[1]-returns[0])/Math.SQRT2,12);
 });
});
