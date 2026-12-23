import {it,expect,describe} from "vitest";
import {dailyFlows,HOUR,DAY} from "./daily";
import type {OnchainSeries} from "../onchain";
const start=Date.parse("2026-12-01T00:00Z");
const series=(to:boolean):OnchainSeries=>({
  source:"eth_rpc",interval:"1h",metric:to?"transfers_to_cex":"transfers_from_cex",
  asset:"USDC",chain:"ethereum",points:Array.from({length:50},(_,i)=>[start+i*HOUR,i<24?0:to?1:2]),
});
const run=(a=series(true),b=series(false))=>dailyFlows("USDC",a,b,2,start+2*DAY+5*HOUR);
describe("closed UTC exchange-wallet flows",()=>{
 it("preserves explicit zeros and directions, excludes the current day and ignores identical repeats",()=>{
   const a=series(true);a.points.push([...a.points[28]]);
   expect(run(a)).toEqual([{day:start,hours:24,inbound:0,outbound:0,net:0},{day:start+DAY,hours:24,inbound:24,outbound:48,net:-24}]);
 });
 it("never sums partial hours or contradictory duplicate observations",()=>{
   const a=series(true);a.points[1]=[start+10,5];a.points.push([start+DAY,42],[start+DAY,1]);
   expect(run(a).map(v=>[v.hours,v.net])).toEqual([[23,null],[23,null]]);
 });
 it("rejects a different source, token, series, interval or chain",()=>{
   for(const patch of [{source:"mixed"},{chain:"base"},{asset:"USDT"},{interval:"1d"},{metric:"transfers_net"}])
     expect(()=>run({...series(true),...patch} as OnchainSeries)).toThrow();
 });
});

import {readTransfers,reportedDailyNet} from "./daily";
import {vi} from "vitest";
it("plots signed observed net only, without deriving inflow/outflow from net or replacing absent hours with 0",async()=>{
 const x={...series(true),metric:"transfers_net" as const};
 x.points[24][1]=-7; x.points=x.points.filter((_,i)=>i!==3);
 const d=reportedDailyNet("USDC",x,2,start+2*DAY+HOUR);
 expect(d[0]).toMatchObject({hours:23,net:null});expect(d[1]).toMatchObject({hours:24,inbound:null,outbound:null,net:16});
 const get=vi.fn(async(u:string)=>u.includes("transfers_net")?Response.json(x):Response.json({error:"unknown metric"},{status:400}));
 const response=await readTransfers("USDC",new AbortController().signal,get,start+2*DAY+HOUR);
 expect(response.mode).toBe("reported-net");expect(response.days.at(-1)).toEqual(d[1]);expect(get).toHaveBeenCalledTimes(3);
 await readTransfers("USDC",new AbortController().signal,get,start+2*DAY+HOUR+60000);expect(get).toHaveBeenCalledTimes(4);
});
it("never opens another data read after mixed authorization/failure and unsupported responses",async()=>{
 const get=vi.fn(async(u:string)=>u.includes("transfers_to_cex")?new Response(null,{status:403}):Response.json({error:"unknown metric"},{status:400}));
 await expect(readTransfers("USDC",new AbortController().signal,get)).rejects.toThrow();expect(get).toHaveBeenCalledTimes(2);
});
