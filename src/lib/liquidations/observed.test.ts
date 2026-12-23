import {describe,it,expect} from "vitest";
import {position,event,report,basket,buckets,HOUR,compactUsd,readScope,reportedUsd,validSummary,readCoverage,readRequest,tapeEvents,LiquidationReadError,type EventReport,type ReportRead,type WindowHours} from "./observed";
const end=Date.UTC(2026,8,1),iso=(h:number)=>new Date(end-h*HOUR).toISOString();
const sample=(h:number,exchange="bybit",side="buy")=>({ts:iso(h),price:7,quantity:2,exchange,side});
const window={meta:{since:iso(24),until:iso(0),complete:true,pages:1},data:[sample(.2),sample(1),sample(4,"okx"),sample(11,"other"),sample(12),sample(24)]};
const asRead=(report:EventReport):ReportRead=>({symbol:report.symbol,report,request:"ready"});
describe("observed liquidation ledger",()=>{
 it("honors Feed position side before venue semantics and preserves unknown",()=>{
   expect(position("bybit","buy")).toBe("long");expect(position("binance","buy")).toBe("short");
   expect(position("okx","sell")).toBe("long");expect(position("bybit","buy","unknown")).toBe("unknown");
   expect(position("okx","buy","long")).toBe("long");expect(position("other","buy")).toBe("unknown");
   expect(event(sample(0,"constructor"))).toBeNull();
 });
 it("keeps all events in range including prints with the same timestamp",()=>{
   const {summary:s,events}=report("BTCUSDT",window);
   expect(s.windows[1].long).toBe(14);expect(s.windows[4].count).toBe(2);
   expect(s.windows[12]).toMatchObject({long:28,short:14,unknown:14,sum:56});
   expect(s.windows[24].count).toBe(5);expect(s.windows[24].venues.bybit.count).toBe(3);
   const chart=buckets(events,end-24*HOUR,end,HOUR,new Map([[end-HOUR,55]]));
   expect(chart.at(-1)?.price).toBe(55);expect(chart.at(-1)?.count).toBe(2);
   expect(chart[0].price).toBeNull();expect(chart[0].count).toBe(0);expect(compactUsd(0)).toBe("—");
 });
 it("does not pass truncated, late or invalid answers off as a complete time window",()=>{
   const a=report("A",window).summary;
   const b=report("B",{...window,data:[sample(1),{...sample(1),price:NaN}]}).summary;
   expect(b.rejected).toBe(1);
   const v=basket([a,b,{...a,symbol:"C",complete:false},{...a,symbol:"D",end:end-HOUR}].map(asRead),24,"bybit",end);
   expect([v.full,v.late,v.total.sum]).toEqual([1,1,42]);expect(v.byVenue.get("okx")?.sum).toBe(14);
   expect(basket([asRead(a)],1,"okx",end).total.count).toBe(0);
 });
 it("excludes a retained successful snapshot after a failed/refused refetch and keeps ranked rows visible",()=>{
   const value=report("A",window).summary,zero=report("ZERO",{...window,data:[]}).summary;
   for(const fail of [403,503]){
     const request=readRequest({isError:true,isPending:false,error:new LiquidationReadError(fail)});
     const r=basket([{symbol:"A",report:value,request},{symbol:"ABSENT",request:"failed"},asRead(zero)],24,"all",end+10);
     expect(r.full).toBe(1);expect(r.failed).toBe(2);expect(r.byVenue.size).toBe(0);
     expect(r.rows.map(x=>[x.symbol,x.status,x.value.sum])).toEqual([["ZERO","checked",0],["A",fail===403?"refused":"unavailable",0],["ABSENT","unavailable",0]]);
     expect(reportedUsd(r.total.sum,readScope(r.full,3,false).known)).toBe("$0");
   }
   expect(readCoverage({...value,start:end-2*HOUR},4,end,"ready")).toBe("partial");
   expect(readCoverage({...value,complete:false},1,end,"ready")).toBe("partial");
   expect(readCoverage(value,1,end+3*60_000+1,"ready")).toBe("stale");
   expect(() => report("A",{...window,meta:{...window.meta,since:"2026-03-03T00:00:00"}})).toThrow();
   expect(event({...sample(.5),ts:"2026-07-12T12:06:00"})).toBeNull(); // no local-zone reinterpretation
 });
 it("reconciles all four windows and venue filters with the same tape, including distinct same-millisecond reports",()=>{
   const {summary,events}=report("X",{...window,data:[...window.data,sample(.2,"bybit","buy"),
     {...sample(0,"okx","sell"),price:5,quantity:8},{...sample(.1,"binance","BUY"),price:22,quantity:20}]});
   for(const h of [1,4,12,24] as WindowHours[])for(const venue of ["all","bybit","okx","binance","other"]){
     const result=basket([asRead(summary)],h,venue,end).rows[0];
     const tape=tapeEvents(events,end-h*HOUR,end,venue,"all",0,false);
     expect(result.value.count).toBe(tape.length);
     expect(result.value.sum).toBe(tape.reduce((s,p)=>s+p.usd,0));
     expect(result.value.long).toBe(tape.filter(x=>x.side==="long").reduce((s,p)=>s+p.usd,0));
     expect(result.value.short).toBe(tape.filter(x=>x.side==="short").reduce((s,p)=>s+p.usd,0));
     expect(result.value.unknown).toBe(tape.filter(x=>x.side==="unknown").reduce((s,p)=>s+p.usd,0));
     const short=tapeEvents(events,end-h*HOUR,end,venue,"short",20,true);
     expect(short.every(x=>x.side==="short"&&x.usd>=20)).toBe(true);
     expect(short.map(x=>x.time)).toEqual(short.map(x=>x.time).sort((a,b)=>b-a));
   }
   expect(tapeEvents(events,end-HOUR,end,"bybit","long",0,false)).toHaveLength(2);
 });
 it("distinguishes no read, a pending read, a subtotal and a true reported zero",()=>{
   expect(readScope(0,0,false).kind).toBe("unavailable");expect(readScope(0,4,true).kind).toBe("loading");
   expect(readScope(1,4,false)).toEqual({kind:"partial",label:"Subtotal · 1/4 checked",known:true});
   const ok=readScope(4,4,false);expect(ok.kind).toBe("complete");expect(reportedUsd(0,ok.known)).toBe("$0");
   expect(reportedUsd(0,readScope(0,4,false).known)).toBe("—");
 });
 it("rejects mismatched, conflicting or missing contract summaries, not legitimate zero windows",()=>{
   const r=report("BTCUSDT",{...window,data:[]}).summary;expect(validSummary(r,"BTCUSDT")).toBe(true);
   expect(validSummary(r,"ETHUSDT")).toBe(false);expect(validSummary({...r,rejected:1},"BTCUSDT")).toBe(false);
   expect(validSummary({...r,windows:{...r.windows,24:{sum:0}}},"BTCUSDT")).toBe(false);
   expect(validSummary({...r,windows:{...r.windows,1:{...r.windows[1],sum:200}}},"BTCUSDT")).toBe(false);
   expect(validSummary({...r,windows:{...r.windows,4:{...r.windows[4],venues:{okx:{}}}}},"BTCUSDT")).toBe(false);
 });
});
