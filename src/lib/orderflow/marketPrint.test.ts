import {expect,it} from "vitest";
import {MarketPrintMonitor,offerPrint,PRINT_BATCH_LIMIT,qualifiedPrint,readPrintPolicy,printQuantile,printMinimum,PRINT_AUTO} from "./marketPrint";
import type {FlowAlert} from "./wire";

const base=Date.UTC(2026,0,1);
const auto={mode:"auto"} as const;
function fill(m:MarketPrintMonitor,i:number,usd:number,venue="bybit",diff=0,side:1|-1|null=1,granularity="individual_execution",lag=0) {
  const now=base+i*50+diff;
  return m.observe({symbol:"BTCUSDT",venue,quote:"USDT",ts:now-lag,recvAt:now,price:1,qty:usd,
    side,granularity,id:"trade-"+i,sequence:i});
}
it("leaves opt-in and legacy amounts unambiguous and limits precision",()=>{
  expect(readPrintPolicy(new URLSearchParams())).toBeNull();
  expect(readPrintPolicy(new URLSearchParams("print_mode=auto"))).toEqual(auto);
  expect(readPrintPolicy(new URLSearchParams("print_mode=manual&print_min_usd=12.5"))).toEqual({mode:"manual",minUsd:12.5});
  expect(readPrintPolicy(new URLSearchParams("print_mode=manual&print_p=99.9"))).toEqual({mode:"manual",percentile:99.9});
  for(const q of ["manual","manual&print_p=98&print_min_usd=5","auto&print_p=99","manual&print_p=99.99","manual&print_p=95&print_p=96","manual&print_p=95.999","manual&print_min_usd=0","manual&print_p=NaN"])
    expect(readPrintPolicy(new URLSearchParams("print_mode="+q))).toBe(false);
});
it("takes the empirical nearest rank with five expected upper-tail samples",()=>{
  expect([95,99,99.5,99.9,99.95].map(printMinimum)).toEqual([500,500,1000,5000,10000]);
  const v=Array.from({length:1000},(_,i)=>i+1);
  expect(printQuantile(v,PRINT_AUTO)).toBe(995);
  expect(printQuantile(v,99.9)).toBeNull();
  expect(printQuantile(v.slice(1),99.5)).toBeNull();
});
it("calibrates by venue from earlier individual executions, including unknown sides but excluding the current spike",()=>{
  const m=new MarketPrintMonitor();
  for(let i=1;i<=1000;i++){
    fill(m,i,i,"bybit",0,i%2===0?1:null);
    fill(m,i,i*10,"other");
  }
  const trade=fill(m,1100,995);
  expect(trade).not.toBeNull();
  expect(qualifiedPrint(trade!,auto,1)).toBeNull();
  const n=new MarketPrintMonitor();
  for(let i=1;i<=1000;i++){fill(n,i,i,"bybit",0,i%2===0?1:null);fill(n,i,i*10,"other");}
  const a=fill(n,1001,995,"bybit",5000)!,b=fill(n,1001,995,"other",5000)!;
  expect(qualifiedPrint(a,auto,1)?.marketPrint).toMatchObject({threshold:995,notional:995,sample:1000,percentile:99.5});
  expect(qualifiedPrint(b,auto,2)).toBeNull();
  expect(qualifiedPrint(a,{mode:"manual",percentile:99.9},3)).toBeNull();
  expect(qualifiedPrint(a,{mode:"manual",percentile:95},4)?.marketPrint?.threshold).toBe(950);
  expect(fill(n,1002,20000,"bybit",5000,null)).toBeNull();
  expect(fill(n,1003,100000,"bybit",5000)!.adaptiveThreshold).toBe(995);
});
it("resets on a missing sequence, aggregate, stale replay, disconnect and silence",()=>{
  for(const fault of ["gap","aggregate","unverified","stale","silence","reset"]){
    const m=new MarketPrintMonitor();
    for(let i=1;i<=1000;i++) fill(m,i,i);
    const now=base+55_000;
    expect(m.status(auto,now,true).state).toBe("listening");
    if(fault==="reset")m.reset();
    else if(fault==="silence")fill(m,1001,1200,"bybit",95000);
    else fill(m,fault==="gap"?1002:1001,1200,"bybit",5000,1,fault==="aggregate"?"aggregate_trade":fault==="unverified"?"unspecified":"individual_execution",fault==="stale"?20000:0);
    expect(m.status(auto,now+(fault==="silence"?95000:500),true).calibratedCohorts).toBe(0);
    expect(m.status(auto,now+110000,false).state).toBe("unavailable");
  }
});
it("caps delivery and pushes only the largest qualifying reports in a busy flush",()=>{
  const m=new MarketPrintMonitor(),queue:FlowAlert[]=[];
  for(let i=1;i<=20;i++)offerPrint(queue,qualifiedPrint(fill(m,i,i)!,{mode:"manual",minUsd:1},i)!);
  expect(queue).toHaveLength(PRINT_BATCH_LIMIT);
  expect(queue[0]?.marketPrint?.notional).toBe(20);
  expect(queue.at(-1)?.marketPrint?.notional).toBe(9);
});
