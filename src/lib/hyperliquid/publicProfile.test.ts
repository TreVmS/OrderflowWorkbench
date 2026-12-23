import {expect,it} from "vitest";
import {readPublicProfile} from "./publicProfile";
const a="0x"+"1".repeat(40),b="0x"+"2".repeat(40),t="2026-12-20T12:15:00Z",f={address:a,coin:"ETH",from:"2026-12-20",to:"2026-12-21",page:1};
const base=()=>({address:a,read_at:t,polled_at:t,state:"empty",positions:[],history:{type:"liquidation_fills_only",complete:false,page:1,per_page:25,count:1,coverage:[{coin:"ETH",first:t,last:t,n:1}],items:[{id:"15",coin:"ETH",side:"long",ts:t,px:1,size:null,notional:null}]}});
it("keeps NULL execution fields, a genuine empty open-position snapshot and filtered liquidation history separate",()=>{
 const data=base(),v=readPublicProfile(data,f);expect(v.history.items[0].size).toBeNull();expect(v.state).toBe("empty");
 const empty={...data,state:"untracked",history:{...data.history,count:0,items:[],coverage:[]}};
 expect(readPublicProfile(empty,f).history.items).toEqual([]);
});
it("rejects another account, coin, page, UTC window, mixed row or corrupt coverage",()=>{
 const x=base(),item=x.history.items[0];
 for(const row of [{...item,address:b},{...item,coin:"BTC"},{...item,ts:"2026-12-21T00:00:00Z"},{...item,ts:"2026-12-19T23:59:59Z"}])expect(()=>readPublicProfile({...x,history:{...x.history,items:[row]}},f)).toThrow();
 for(const something of [{...x,address:b},{...x,history:{...x.history,page:2}},{...x,history:{...x.history,type:"all_trades"}},{...x,history:{...x.history,coverage:[{coin:"ETH",first:"bad",last:t,n:1}]}}])expect(()=>readPublicProfile(something,f)).toThrow();
});

it("requires the number of rows implied by the same snapshot's count and page",()=>{
 const x=base(),row=x.history.items[0];
 const all=Array.from({length:26},(_,i)=>({...row,id:String(26-i)}));
 const common={...x.history,count:26,coverage:[{...x.history.coverage[0],n:26}]};
 expect(readPublicProfile({...x,history:{...common,items:all.slice(0,25)}},f).history.items).toHaveLength(25);
 for (const items of [[],all.slice(0,24)]) {
  expect(()=>readPublicProfile({...x,history:{...common,items}},f)).toThrow();
 }
 const second={...f,page:2};
 expect(readPublicProfile({...x,history:{...common,page:2,items:all.slice(25)}},second).history.items).toHaveLength(1);
 for (const items of [[],all.slice(23,25)]) {
  expect(()=>readPublicProfile({...x,history:{...common,page:2,items}},second)).toThrow();
 }
});

it("accepts a genuinely empty out-of-range page after the source count shrinks",()=>{
 const x=base();
 const pastEnd={...x,history:{...x.history,page:2,items:[]}};
 expect(readPublicProfile(pastEnd,{...f,page:2}).history.count).toBe(1);
 expect(()=>readPublicProfile({...pastEnd,history:{...pastEnd.history,items:x.history.items}},{...f,page:2})).toThrow();
});

it("checks each fill against its own observed per-asset fill coverage, not just the requested UTC window",()=>{
 const x=base(),row=x.history.items[0];
 const timestamps=["2026-12-20T12:13:59Z","2026-12-20T12:15:00Z"];
 const coverage=[{coin:"ETH",first:"2026-12-20T12:14:00Z",last:"2026-12-20T12:14:59Z",n:1}];
 for(const invalid of timestamps){
  expect(()=>readPublicProfile({...x,history:{...x.history,coverage,items:[{...row,ts:invalid}]}},f)).toThrow();
 }
 const inScope={...x,history:{...x.history,coverage,items:[{...row,ts:coverage[0].last}]}};
 expect(readPublicProfile(inScope,f).history.items[0].ts).toBe(coverage[0].last);
});
