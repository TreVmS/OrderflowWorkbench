import {describe,expect,it} from "vitest";
import type {Bar} from "@/lib/api/types";
import {varianceRatio} from "@/lib/quant/estimators";
import {analyze,type Job} from "./engine";

const symbol="FIXTUREUSDT", tf="5m",step=300_000, base=Date.UTC(2024,0,1);
const prices=Array.from({length:132},(_,i)=>85+.37*i+7*Math.sin(i/9)+.035*(i%13)**2+2*Math.cos(i/17));
const rows=prices.map((c,i):Bar=>({symbol,timeframe:tf,ts_open:new Date(base+i*step).toISOString(),open:c,high:c+1,low:c-1,close:c,volume:2,turnover:null}));
const run=(window:number,q:number,bars=rows,metricId="custom.hurst")=>analyze({bars,tf,symbol,venue:"bybit",raw:{},failed:[],library:[],
 instances:[{id:"fixture-vr",metricId,visible:true,layout:"stacked",pipelineTimeframe:"chart",params:{window,[metricId==="custom.autocorr"?"lag":"q"]:q}}]} satisfies Job);

function manualVariance(values:number[]){
 const mean=values.reduce((sum,v)=>sum+v,0)/values.length;
 return values.reduce((sum,v)=>sum+(v-mean)**2,0)/(values.length-1);
}
function reference(close:number[],w:number,q:number){
 const window=close.slice(-w-1);
 const deltas=(stride:number)=>window.slice(stride).map((right,i)=>Math.log(right/window[i]));
 const one=deltas(1),lagged=deltas(q);
 if(lagged.length<2)return null;
 const vr=manualVariance(lagged)/(q*manualVariance(one));
 return {vr,n:lagged.length,hurst:.5+Math.log(vr)/(2*Math.log(q))};
}

describe("chart custom Hurst — sample sizes belong to the same rolling window",()=>{
 it.each([50,51,60])("w=50, q=%s has fewer than two observations; must not extend backwards",q=>{
   expect(reference(prices,50,q)).toBeNull();
   const input={window:50,q},current=run(input.window,input.q);
   expect(current.issues).toEqual([{name:"Hurst · variance ratio",cause:"invalid_parameters"}]);
   expect(current.series[0].points).toEqual([]);
   expect(varianceRatio(prices,50,q).vr).toEqual(Array(prices.length).fill(null));
   expect(varianceRatio(prices,50,q).hurst).toEqual(Array(prices.length).fill(null));
   expect(input).toEqual({window:50,q});
 });
 it.each([[50,2],[50,8],[50,49],[70,64],[100,50]])("keeps valid w=%s, q=%s against an independent rolling oracle",(w,q)=>{
   const result=run(w,q);expect(result.issues).toEqual([]);
   const math=varianceRatio(prices,w,q);
   for(let i=0;i<prices.length;i++){
     const output=result.series[0].points[i].value;
     if(i<w){expect(output).toBeNull();continue;}
     const own=reference(prices.slice(0,i+1),w,q)!;
     expect(own.n).toBe(w-q+1);
     expect(output).toBeCloseTo(own.hurst,7); // log magnifies roundoff for the two-return edge
     expect(math.vr[i]).toBeCloseTo(own.vr,11);
   }
 });
 it("requires a fresh full window after a real gap and does not apply the rule to lagged autocorrelation",()=>{
   const gap=57,series=run(50,49,rows.filter((_,i)=>i!==gap)).series[0];
   expect(series.points[gap].value).toBeNull();
   const at=(i:number)=>series.points.find(p=>p.ts_open===rows[i].ts_open)?.value;
   expect(at(107)).toBeNull(); // only 49 one-bar return observations after the gap
   expect(at(108)).toBeCloseTo(reference(prices.slice(58,109),50,49)!.hurst,9);
   const auto=run(20,50,rows,"custom.autocorr");
   expect(auto.issues).toEqual([]);
   expect(auto.series[0].points.at(-1)?.value).not.toBeNull();
 });
});
