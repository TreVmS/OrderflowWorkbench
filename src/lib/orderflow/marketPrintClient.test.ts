import {describe,it,expect} from "vitest";
import {MarketPrintMonitor,qualifiedPrint,PRINT_CAP,printMinimum,type PrintPolicy} from "./marketPrint";
import {readPrintStatus,readPrintRows,expirePrintStatus,PRINT_STATUS_MAX_AGE} from "./marketPrintClient";
const base=Date.UTC(2026,0,1),policy={mode:"manual",percentile:99.9} as const;
function train(){
 const m=new MarketPrintMonitor();
 // All prefilter executions go in, deliberately including those without a
 // known side. Same venue with different assets; different venue/aggregated channel.
 for(let i=1;i<=5000;i++){
   for(const [symbol,venue,multiple] of [["BTCUSDT","bybit",10],["AEROUSDC","bybit",.1],["BTCUSDT","binance",10]] as const){
    const t=base+i*10;m.observe({symbol,venue,quote:symbol==="AEROUSDC"?"USDC":"USDT",ts:t,recvAt:t,price:multiple,qty:i,side:i%3===0?null:1,
     granularity:venue==="binance"?"aggregate_trade":"individual_execution",sequence:i,id:"observed-"+i});
   }
 }
 return m;
}
const ts=base+55000;
function incoming(m:MarketPrintMonitor,s:string,qty:number){
 const p=s==="BTCUSDT"?10:.1;
 return m.observe({symbol:s,venue:"bybit",quote:s==="BTCUSDT"?"USDT":"USDC",ts,recvAt:ts,price:p,qty,side:1,granularity:"individual_execution",sequence:5001,id:"next-"+s})!;
}
describe("verified market print percentiles",()=>{
 it("calibrates independent BTC/low-notional windows under a single broker; ignores aggregate-only input and the current spike",()=>{
  const m=train(),s=readPrintStatus(m.status(policy,ts,true),policy,ts)!;
  expect(s.calibratedCohorts).toBe(2);expect(s.readings.map(r=>[r.symbol,r.venue,r.sample,r.thresholdUsd,r.reason])).toEqual([
   ["BTCUSDT","bybit",5000,49950,"ready"],["AEROUSDC","bybit",5000,499.5,"ready"],["BTCUSDT","binance",0,null,"aggregate"]]);
  expect(s.readings[0].sampleFrom).toBe(base+10);
  const a=qualifiedPrint(incoming(m,"BTCUSDT",4995),policy,1),b=qualifiedPrint(incoming(m,"AEROUSDC",4995),policy,2);
  expect(readPrintRows([a,b],policy)).toEqual([a,b]);
  expect(readPrintRows([{...a,side:0},{...a,qty:1},{...a,price:-3},{...a,marketPrint:{...a!.marketPrint,sample:PRINT_CAP+1}}],policy)).toEqual([]);
  const auto={mode:"auto"} as const;expect(readPrintStatus(m.status(auto,ts,true),auto,ts)?.minimum).toBe(printMinimum(99.5));
 });
 it("does not promote duplicate cohorts, an unknown currency, wrong totals or a legacy fixed amount to a live adaptive reading",()=>{
  const ok=train().status(policy,ts,true),a=ok.readings[0];
  const changed=(replace:unknown)=>({...ok,readings:[replace,...ok.readings.slice(1)]});
  for(const x of [{...ok,calibratedCohorts:0},{...ok,state:"unavailable"},{...ok,thresholdUsd:1000},
   {...ok,readings:[a,a,ok.readings[2]]},changed({...a,quote:"BTC"}),changed({...a,asOf:ts+11000}),changed({...a,sampleFrom:a.asOf-610000})])
   expect(readPrintStatus(x,policy,ts)).toBeNull();
  expect(readPrintStatus({mode:"manual",thresholdUsd:275000},{mode:"manual",minUsd:275000} as PrintPolicy,ts)).toBeNull();
 });
 it("does not claim an aggregate-only source is warming and expires a stalled incomplete sample",()=>{
  const ok=train().status(policy,ts,true),agg=ok.readings[2];
  const a={...ok,state:"warming" as const,observedCohorts:1,calibratedCohorts:0,readings:[agg]};
  expect(readPrintStatus(a,policy,ts)?.state).toBe("unavailable");
  const pending={...a,readings:[{...agg,reason:"warming" as const,sample:10}]};expect(readPrintStatus(pending,policy,ts)?.state).toBe("warming");
  expect(expirePrintStatus(pending,ts+PRINT_STATUS_MAX_AGE+1).readings[0].reason).toBe("stale");
 });
 it("expires a silent threshold without converting it into a zero or losing an independently refreshed venue",()=>{
  const ok=train().status(policy,ts,true);
  expect(expirePrintStatus(ok,ts+PRINT_STATUS_MAX_AGE)).toBe(ok);
  const old=readPrintStatus(ok,policy,ts+PRINT_STATUS_MAX_AGE+1)!;
  expect(old.state).toBe("unavailable");expect(old.calibratedCohorts).toBe(0);
  expect(old.readings[0]).toMatchObject({reason:"stale",thresholdUsd:null});
  const mixed={...ok,readings:ok.readings.map((r,i)=>i===1?{...r,asOf:ts+PRINT_STATUS_MAX_AGE}:r)};
  const still=expirePrintStatus(mixed,ts+PRINT_STATUS_MAX_AGE+1);expect(still.state).toBe("listening");expect(still.calibratedCohorts).toBe(1);
 });
});
