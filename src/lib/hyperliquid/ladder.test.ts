import {describe,it,expect} from "vitest";
import {positionLadder} from "./ladder";
import type {HlPositioning} from "./types";
const ts=Date.UTC(2026,11,21),bin=(px:number,long=0,short=0,n=1)=>({px,long_notional:long,short_notional:short,positions:n});
const source=(levels:HlPositioning['levels'])=>({coin:"BTC",as_of:new Date(ts).toISOString(),latest:{coin:"BTC",mark_px:100},source:{coverage:"tracked_addresses",round_seconds:300},levels} as HlPositioning);
describe("Hyperliquid rounded bucket book",()=>{
 it("keeps both sides when near-mark long and short prices round to the same bucket, no 2% painter floor",()=>{
  const d=positionLadder(source([bin(79,20),bin(100,16,24,2),bin(110,0,.001)]),"BTC",ts);
  expect(d).toMatchObject({state:"ready",mark:100,positions:4,max:40});expect(d.rows.map(r=>[r.price,r.long,r.short,r.gross])).toEqual([[110,0,.001,.001],[100,16,24,40],[79,20,0,20]]);
 });
 it("distinguishes no reported buckets from no mark, stale and wrong coin",()=>{
  const d=source([]);expect(positionLadder(d,"BTC",ts)).toMatchObject({state:"ready",rows:[],positions:0});
  expect(positionLadder(d,"ETH",ts).state).toBe("missing");expect(positionLadder(d,"BTC",ts+901000).state).toBe("stale");
  expect(positionLadder(d,"BTC",ts-31000).state).toBe("stale");expect(positionLadder({...d,latest:null},"BTC",ts).state).toBe("missing");
 });
 it("does not collapse duplicate, out-of-band, off-grid or invalid levels into known amounts",()=>{
  for(const rows of [[bin(100,5),bin(100,7)],[bin(125.25,8)],[bin(100.01,400)],[bin(99,0,NaN)],[bin(98,0,1,.4)],[bin(98,0,0)]])expect(positionLadder(source(rows),"BTC",ts).state).toBe("invalid");
  const d=source([bin(75,1),bin(125,0,5)]);expect(positionLadder(d,"BTC",ts).rows.map(r=>r.distance)).toEqual([.25,-.25]);
 });
});
