import {describe,it,expect} from "vitest";
import {livePriceRows,nearestDepthPage,pageCount,observedAnchor,venueObservation} from "./observedDepth";
import type {VenueInfo,WireBook} from "./wire";
const v=(exchange:string):VenueInfo=>({exchange,native:"ETHUSDT",tickSize:.01,sizeMultiplier:1});
describe("navigating absolute observed prices",()=>{
  const now=10000;
  const b:WireBook={venue:0,ts:9990,bids:[[99.8,3],[99.79,5],[99.71,1]],asks:[[100.1,3],[100.12,4]]};
  it("keeps known counts distinct from missing, receipt/sample, stale, one-sided and disabled venues",()=>{
    expect(venueObservation(v("a"),undefined,true,now)).toMatchObject({age:null,bids:null,status:"waiting"});
    expect(venueObservation(v("a"),b,true,now)).toMatchObject({age:10,status:"current",bids:{min:99.71,max:99.8,count:3,qty:9}});
    for(const [ts,state] of [[4999,"stale"],[11001,"clock"],[5000,"current"]] as const)
      expect(venueObservation(v("a"),{...b,ts},true,now).status).toBe(state);
    expect(venueObservation(v("a"),{...b,bids:[],asks:[]},true,now).status).toBe("empty");
    expect(venueObservation(v("a"),{...b,asks:[]},true,now)).toMatchObject({status:"current",asks:{count:0,min:null,qty:null}});
    expect(venueObservation(v("a"),b,false,now).status).toBe("off");
  });
  it("groups only fresh enabled venues: passive round-down bids and round-up asks, exact at decimal boundaries",()=>{
    const other={...b,venue:1,bids:[[99.8,2] as [number,number]],asks:[[100.1,6] as [number,number]]};
    const obs=[venueObservation(v("a"),b,true,now),venueObservation(v("b"),other,true,now),venueObservation(v("c"),b,false,now),venueObservation(v("d"),{...b,ts:1},true,now)];
    const raw=livePriceRows(obs,0);expect(raw.bids.map(r=>[r.price,r.qty,r.levels,r.venues])).toEqual([[99.8,5,2,2],[99.79,5,1,1],[99.71,1,1,1]]);
    const q=livePriceRows(obs,.1);
    expect(q.bids.map(r=>[r.price,r.qty])).toEqual([[99.8,5],[99.7,6]]);
    expect(q.asks.map(r=>[r.price,r.qty])).toEqual([[100.1,9],[100.2,4]]);
  });
  it("makes unequal sides fully reachable without generating fictitious intermediate levels or clamping to 100",()=>{
    const mk=(n:number,ask:boolean)=>Array.from({length:n},(_,i)=>[ask?1001+i:1000-i,1] as [number,number]);
    const r=livePriceRows([venueObservation(v("a"),{...b,bids:mk(273,false),asks:mk(317,true)},true,now)],0);
    expect(pageCount(r.bids.length,r.asks.length)).toBe(16);
    expect(nearestDepthPage(r.bids,r.asks,728)).toBe(13);expect(nearestDepthPage(r.bids,r.asks,1317)).toBe(15);
    expect(nearestDepthPage([],[],123)).toBeNull();expect(nearestDepthPage(r.bids,r.asks,NaN)).toBeNull();
    expect(observedAnchor(100,102)).toBe(101);expect(observedAnchor(null,102)).toBe(102);expect(observedAnchor(null,null)).toBeNull();
  });
});
it("aggregates actual quote notional before rounding the price; cumulative does not reset at a new display page",()=>{
  const v={exchange:"bybit",native:"X",tickSize:.1,sizeMultiplier:1};
  const observed=venueObservation(v,{venue:0,ts:100,bids:[[99,1],[98,2],[94,3]],asks:[[101,2],[102,3]]},true,100);
  const {bids,asks}=livePriceRows([observed],5);
  expect(bids).toEqual([{price:95,qty:3,notional:295,cumulativeQty:3,cumulativeNotional:295,levels:2,venues:1},{price:90,qty:3,notional:282,cumulativeQty:6,cumulativeNotional:577,levels:1,venues:1}]);
  expect(asks[0]).toMatchObject({price:105,qty:5,notional:508,cumulativeNotional:508});
  const deep=livePriceRows([venueObservation(v,{venue:0,ts:100,bids:Array.from({length:51},(_,i)=>[100-i,2]),asks:[]},true,100)],0);
  expect(deep.bids[20].cumulativeQty).toBe(42);expect(deep.bids.at(-1)?.cumulativeQty).toBe(102);
});
