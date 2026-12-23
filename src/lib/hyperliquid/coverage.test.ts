import {describe,it,expect} from "vitest";
import {confirmed,historyForChart,positionDelta,publicAddress,risk,visibleBalance} from "./coverage";
import type {HlLiquidation,HlPositioning,HlTopPosition} from "./types";

const A="0x"+"a".repeat(40), B="0x"+"b".repeat(40), now=Date.parse("2026-12-20T12:00:00Z");
const row=(side:"long"|"short",px:number|null,address=side==="long"?A:B)=>({side,address,size:2,notional:200,liquidation_px:px} as HlTopPosition);
function data(){
 return {as_of:new Date(now).toISOString(),source:{accounts_polled:2,accounts_tracked:2,coverage:"tracked_addresses",round_seconds:300},
   coin:"BTC",range:"24h",latest:{coin:"BTC",mark_px:100,long_accounts:1,short_accounts:1},
   history_columns:["ts","mark_px","net_change","at_risk_long_3","at_risk_short_3"],
   history:Array.from({length:12},(_,i)=>[now/1000-3300+i*300,100,i,0,0]),
   top_positions:[row("long",97),row("short",103)]} as HlPositioning;
}
describe("tracked public addresses",()=>{
 it("includes the exact directional threshold once per position",()=>{
   const r=data();r.top_positions.push(row("short",103));
   for(const s of ["long","short"] as const)expect(risk(r,"BTC",now,s)).toMatchObject({issue:"covered",value:200,covered:1});
   r.top_positions=[row("long",96.9999),row("short",104)];
   for(const s of ["long","short"] as const)expect(risk(r,"BTC",now,s)).toMatchObject({value:0,wide:200});
 });
 it("hides unknown, missing, mismatched mark and wrong-side prices",()=>{
   for(const p of [null,0,101]){
     const r=data();r.top_positions[0].liquidation_px=p;
     expect(risk(r,"BTC",now,"long").value).toBeNull();
   }
   const r=data();
   expect(risk(undefined,"BTC",now,"long").value).toBeNull();
   expect(risk(r,"ETH",now,"long").value).toBeNull();
   expect(risk(r,"BTC",now+901000,"long").issue).toBe("stale");
   r.latest!.mark_px=null;
   expect(risk(r,"BTC",now,"long").issue).toBe("mark");
   r.latest!.mark_px=100;r.top_positions[0].notional=20;
   expect(risk(r,"BTC",now,"long").value).toBeNull();
 });
 it("flags partial poll coverage and contradictory repeated rows",()=>{
   const r=data();r.source.accounts_polled=1;
   expect(risk(r,"BTC",now,"long")).toMatchObject({issue:"partial",value:200});
   r.top_positions.push(row("long",96));
   expect(risk(r,"BTC",now,"long").value).toBeNull();
 });
 it("keeps the 24h left boundary exclusive and never assumes a complete stream",()=>{
   const fill={coin:"BTC",ts:now/1000-1,address:A,hash:"h",size:1,px:50,notional:50,position_side:"short"} as HlLiquidation;
   expect(confirmed([fill,fill,{...fill,ts:now/1000-86400},{...fill,coin:"ETH"},{...fill,ts:now/1000+1}],"BTC",now).total).toBe(50);
   expect(confirmed([],"BTC",now)).toMatchObject({available:true,total:null});
   expect(confirmed(undefined,"BTC",now).available).toBe(false);
 });
 it("keeps missing rounds separate from true flat positions and breaks history",()=>{
   const r=data();
   r.history.push([...r.history[11]]);
   expect(positionDelta(r,"BTC",now,1)).toMatchObject({value:66,observed:12,partial:false});
   r.history.pop();r.history.forEach(x=>x[2]=0);
   expect(positionDelta(r,"BTC",now,1).value).toBe(0);
   r.history.splice(5,1);
   expect(positionDelta(r,"BTC",now,1)).toMatchObject({value:null,observed:11,partial:true});
   expect(historyForChart(r)[5].slice(1)).toEqual([null,null,null,null]);
   expect(historyForChart(r)[0][3]).toBeNull();
 });
 it("sums signed marked sizes across contracts and distinguishes an empty profile",()=>{
   const time=new Date(now).toISOString();
   const common={coin:"BTC",saved_at:time,mark_at:time,mark:100,entry_px:97,liquidation_px:null};
   const p={state:"visible" as const,read_at:time,polled_at:time,positions:[{...common,size:80000},{...common,coin:"ETH",size:-20000}]};
   expect(visibleBalance(p).balance).toMatchObject({long:8000000,short:2000000,net:6000000,longShare:.8,shortShare:.2});
   expect(visibleBalance({...p,positions:[],state:"empty"}).balance?.net).toBe(0);
   expect(visibleBalance({...p,positions:[],state:"missing"}).balance).toBeNull();
   expect(visibleBalance({...p,read_at:new Date(now+1800001).toISOString()}).balance).toBeNull();
   expect(publicAddress(A)).toBe(A);expect(publicAddress(A+"a")).toBeNull();expect(publicAddress("a".repeat(64))).toBeNull();
 });
 it("never calls a newly marked stale position or an old empty snapshot current; labels a priced subset",()=>{
   const time=new Date(now).toISOString(),old=new Date(now-1801000).toISOString(),date2=new Date(now-300000).toISOString();
   const row={coin:"BTC",saved_at:time,mark_at:time,entry_px:null,mark:100,liquidation_px:null,size:40};
   const base={state:"visible" as const,read_at:time,polled_at:time,positions:[row,{...row,coin:"ETH",size:-10}]};
   expect(visibleBalance(base).balance).toMatchObject({long:4000,short:1000,net:3000,complete:true});
   for(const p of [{...base,state:"stale" as const},{...base,polled_at:old},{...base,polled_at:null},{...base,positions:[{...row,saved_at:old}]}]){
     const v=visibleBalance(p);expect(v.balance).toBeNull();expect(v.rows.every(r=>r.usd===null)).toBe(true);
   }
   const partial=visibleBalance({...base,state:"partial",positions:[row,{...row,coin:"XYZ",size:-10,mark_at:old}]});
   expect(partial.balance).toMatchObject({long:4000,short:0,net:4000,covered:1,complete:false});expect(partial.rows[1].usd).toBeNull();
   expect(visibleBalance({...base,positions:[row,{...row,coin:"XYZ",size:-10,mark_at:date2}]}).balance?.complete).toBe(false);
   expect(visibleBalance({...base,state:"empty",positions:[],polled_at:old}).balance).toBeNull();
   expect(visibleBalance({...base,state:"empty",positions:[]}).balance).toMatchObject({long:0,short:0,net:0,complete:true});
 });
});
