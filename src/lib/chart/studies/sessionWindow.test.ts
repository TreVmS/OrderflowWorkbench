import {describe,expect,it} from "vitest";
import type {Bar} from "@/lib/api/types";
import {analyze,type Job} from "./engine";
import {chartCatalog} from "./definitions";

const DAY=86_400_000, STEP=300_000, rawStart=Date.UTC(2025,2,12);
const t=(i:number)=>new Date(rawStart+i*STEP).toISOString();
const bars=Array.from({length:576},(_,i):Bar=>{
 const c=110+.013*i+3*Math.sin(i/19)+.6*Math.cos(i/9)+.09*(i%13);
 return {symbol:"BTCUSDT",timeframe:"5m",ts_open:t(i),open:c+.1*Math.sin(i),high:c+1+(i%11)*.03,low:c-1-.03*(i%7),close:c,
   volume:2.3+(i%21)**2/40,turnover:c*(2.3+(i%21)**2/40)};
});
const run=(input:Bar[],ids:string[],n=120)=>analyze({bars:input,instances:ids.map(metricId=>({id:metricId,metricId,layout:"stacked",
 visible:true,pipelineTimeframe:"5m",params:{length:n}})),symbol:"BTCUSDT",venue:"bybit",tf:"5m",raw:{},failed:[],library:[]} satisfies Job);
const sum=(values:number[])=>values.reduce((a,b)=>a+b,0);
const weighted=(xs:Bar[])=>sum(xs.map(r=>((r.high!+r.low!+r.close!)/3)*r.volume!))/sum(xs.map(r=>r.volume!));
const at=(s:{points:{ts_open:string;value:number|null}[]},i:number)=>s.points.find(row=>row.ts_open===t(i))?.value;

// Independent reference: explicitly solve 3×3 normal equations per segment,
// rather than the live estimator's cached orthonormal projections.
function referenceDfa(close:number[]){
 const log=close.map(Math.log),rs=log.slice(1).map((u,i)=>u-log[i]),mean=sum(rs)/rs.length;
 let v=0;const path=rs.map(r=>v+=r-mean),xs:number[]=[],ys:number[]=[];
 for(const n of [4,6,8,12,16,24,32,48,64,80,96]){
   if(n*2>rs.length)break;
   let count=0,sq=0;
   for(let j=0;j+n<=rs.length;j+=n)for(const a of [j,rs.length-n-j]){
     const z=path.slice(a,a+n),w=z.map((_,k)=>(k+.5)/n-.5),features=w.map(k=>[1,k,k*k]);
     const m=[0,1,2].map(i=>[0,1,2].map(l=>sum(features.map(u=>u[i]*u[l]))).concat(sum(z.map((q,k)=>q*features[k][i]))));
     for(let k=0;k<3;k++){
       const pivot=m[k][k];for(let l=k;l<4;l++)m[k][l]/=pivot;
       for(let i=0;i<3;i++){if(i===k)continue;const a=m[i][k];for(let l=k;l<4;l++)m[i][l]-=a*m[k][l];}
     }
     for(let k=0;k<n;k++){sq+=(z[k]-sum(features[k].map((x,i)=>x*m[i][3])))**2;count++;}
   }
   if(sq>0){xs.push(Math.log(n));ys.push(Math.log(Math.sqrt(sq/count)));}
 }
 const mx=sum(xs)/xs.length,my=sum(ys)/ys.length,ssx=sum(xs.map(x=>(x-mx)**2)),ssy=sum(ys.map(y=>(y-my)**2));
 const cov=sum(xs.map((x,i)=>(x-mx)*(ys[i]-my)));
 return [cov/ssx,cov*cov/(ssx*ssy)];
}

describe("exact DFA return windows and UTC volume weights",()=>{
 it.each([119,120])("uses exactly %i returns for both DFA results; every gap restarts the full window",n=>{
   const ids=["dfa_2","dfa_2_fit_r2"],gap=190,q=run(bars.filter((_,i)=>i!==gap),ids,n);
   for(const i of [n-1,gap+1,gap+n])for(const field of q.series)expect(at(field,i)).toBeNull();
   for(const i of [n,n+3,gap-1,gap+1+n,430,575]){
     const expected=referenceDfa(bars.slice(i-n,i+1).map(x=>x.close!));
     q.series.forEach((s,j)=>expect(at(s,i)).toBeCloseTo(expected[j],9));
   }
   expect(q.issues).toEqual([]);
   expect(run(bars.slice(0,n),ids,n).issues.map(x=>x.cause)).toEqual(["dfa_window","dfa_window"]);
   const blocked=run(bars.slice(0,250).filter((_,i)=>i!==gap),ids,n);
   expect(blocked.issues.map(x=>x.cause)).toEqual(["dfa_window","dfa_window"]); // even if earlier values exist
 });
 it("weights every completed candle since midnight; preserves the 120-bar legacy save under its original id",()=>{
   const ids=["utc_session_vwap","utc_session_vwap_distance","avwap_session","dist_from_vwap"],r=run(bars,ids);
   for(const i of [0,119,120,250,287,288,420,575]){
     const from=Math.floor(i*STEP/DAY)*288,v=weighted(bars.slice(from,i+1)),legacy=weighted(bars.slice(Math.max(from,i-119),i+1));
     [v,1e4*(bars[i].close!/v-1),legacy,1e4*(bars[i].close!/legacy-1)].forEach((a,j)=>expect(at(r.series[j],i)).toBeCloseTo(a,8));
   }
   expect(at(r.series[0],287)).toBeCloseTo(112.79245758476202,9);
   expect(at(r.series[2],287)).toBeCloseTo(113.4789332568056,9);
   expect(chartCatalog([]).find(r=>r.id==="avwap_session")?.label).toMatch(/120.*legacy/);
 });
 it("withholds this UTC session after a missing/invalid bucket or mid-session load, recovers at midnight/backfill",()=>{
   const ids=["utc_session_vwap","utc_session_vwap_distance"],gap=140;
   for(const xs of [bars.filter((_,i)=>i!==gap),bars.map((r,i)=>i===gap?{...r,volume:null}:r)]){
     const result=run(xs,ids);
     for(const i of [gap,gap+1,287])result.series.forEach(s=>expect(at(s,i)).toBeNull());
     expect(at(result.series[0],gap-1)).toBeCloseTo(weighted(bars.slice(0,gap)),9);
     expect(at(result.series[0],288)).toBeCloseTo(weighted([bars[288]]),9);
   }
   const late=run(bars.slice(28,220),ids);
   expect(late.series.every(s=>s.points.every(p=>p.value===null))).toBe(true);
   expect(late.issues.map(x=>x.cause)).toEqual(["session_anchor","session_anchor"]);
   const early=run([{...bars[0],volume:0},bars[1],{...bars[2],volume:0}],ids);
   expect(at(early.series[0],0)).toBeNull();expect(at(early.series[0],1)).toBeCloseTo(weighted([bars[1]]),9);
   expect(at(early.series[0],2)).toBeCloseTo(weighted([bars[1]]),9);
   expect(at(run(bars,ids).series[0],287)).toBeCloseTo(weighted(bars.slice(0,288)),9);
 });
});
