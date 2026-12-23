import {describe,expect,it} from "vitest";
import {LiveCandles,timeframeMs} from "./liveCandles";

const M=60_000;
describe("live newest candle",()=>{
 it("moves the newest bar with each print and counts only volume after the refresh",()=>{
  const live=new LiveCandles(M);
  live.setServer([{at:0,open:10,high:11,low:9,close:10,volume:5},{at:M,open:10,high:12,low:10,close:11,volume:3}],M+30_000);
  expect(live.add([[M+10_000,13,1],[M+40_000,9.5,2]])).toBe(true);
  const last=live.candles().at(-1)!;
  expect(last).toMatchObject({at:M,high:13,low:9.5,close:9.5,volume:5});
  // Older prints never touch closed bars.
  live.add([[10,99,1]]);
  expect(live.candles()[0].high).toBe(11);
 });
 it("opens the next bar from the previous close when its minute starts",()=>{
  const live=new LiveCandles(M);
  live.setServer([{at:0,open:10,high:11,low:9,close:10,volume:5}],30_000);
  live.add([[M+1000,10.5,2],[M+2000,10.2,1]]);
  const c=live.candles();
  expect(c).toHaveLength(2);
  expect(c[1]).toMatchObject({at:M,open:10,high:10.5,low:10,close:10.2,volume:3});
 });
 it("lets the next history refresh replace the live bar",()=>{
  const live=new LiveCandles(M);
  live.setServer([{at:0,open:10,high:11,low:9,close:10,volume:5}],1);
  live.add([[M+1000,10.5,2]]);
  live.setServer([{at:0,open:10,high:11,low:9,close:10,volume:5},{at:M,open:10,high:10.6,low:10,close:10.4,volume:4}],M+5000);
  const tail=live.candles().at(-1)!;
  expect(tail.close).toBe(10.5);
  expect(tail.volume).toBe(4);
 });
 it("parses fixed-length timeframes only",()=>{
  expect(timeframeMs("5m")).toBe(5*M);
  expect(timeframeMs("1w")).toBe(7*24*60*M);
  expect(timeframeMs("1M")).toBeNull();
 });
});

describe('history is authoritative through the last closed bucket',()=>{
 it('does not paint a closed partial tail with a few late prints',()=>{
   const live=new LiveCandles(M);live.setServer([{at:0,open:12,high:12,low:12,close:12},{at:M}],2*M);
   expect(live.add([[M+49000,85,2]])).toBe(false);expect(live.candles()[1]).toEqual({at:M});
   expect(live.add([[2*M+1000,13,1]])).toBe(true);expect(live.candles().at(-1)).toMatchObject({at:2*M,close:13});
 });
 it('discards an old provisional price when the next history snapshot declares a hole',()=>{
   const live=new LiveCandles(M);live.setServer([],M+5000);live.add([[M+10000,25,2]]);
   live.setServer([{at:M}],2*M+10);expect(live.candles()).toEqual([{at:M}]);
 });
 it('does not fill an empty closed historical page from an SSE reconnect tail',()=>{
   const live=new LiveCandles(M);live.setServer([],4*M);
   expect(live.add([[2*M+100,10,1],[3*M+100,12,1]])).toBe(false);expect(live.candles()).toEqual([]);
 });
});

it("reuses the time index for live price changes only, invalidating it for new slots or a replaced archive",()=>{
 const l=new LiveCandles(M);l.setServer([{at:0,open:10,high:11,low:9,close:10}],0);
 l.add([[M+1,11,1]]);const calendar=l.calendarVersion,version=l.version;
 l.add([[M+4,12,2],[M+6,10,1]]);expect(l.calendarVersion).toBe(calendar);expect(l.version).toBeGreaterThan(version);
 expect(l.candles().at(-1)?.close).toBe(10);l.add([[2*M+1,13,1]]);expect(l.calendarVersion).toBeGreaterThan(calendar);
 const next=l.calendarVersion;l.setServer([{at:0,open:20,high:20,low:20,close:20}],0);expect(l.calendarVersion).toBeGreaterThan(next);
});
