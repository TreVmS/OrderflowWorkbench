import {describe,it,expect} from "vitest";
import {candlePaintWindow} from "./candlePaint";
import type {NativeCandle} from "./nativeMath";
const candle=(at:number,n:number,volume?:number)=>({at,open:n,high:n+2,low:n-1,close:n+1,volume});
describe("native Chart rendering large observed histories",()=>{
 it("does not thin or rewrite individual candles when pixels are available",()=>{
  const src=[candle(0,20,7),candle(1,21,NaN),candle(2,22,12)];
  const p=candlePaintWindow(src,[0,1,2],.1,1.9,1000,1);
  expect(p.compressed).toBe(false);expect(p.bars).toEqual(src);expect(p.bars[0]).toBe(src[0]);
  expect(p.tail).toBe(src[1]);expect(p.maxVolume).toBe(12);
 });
 it("only groups observed consecutive points in one pixel, keeps extrema, peak volume and the raw cursor source intact",()=>{
  const src:NativeCandle[]=[candle(1,31,44),candle(2,30,2),{at:3},candle(4,40,9),candle(5,42,19),candle(12,48,1),candle(13,40,2)];
  const before=structuredClone(src);
  const p=candlePaintWindow(src,src.map(x=>x.at),0,100,1,1);
  expect(p.bars).toEqual([ {at:2,open:31,high:33,low:29,close:31,volume:44},{at:5,open:40,high:44,low:39,close:43,volume:19},{at:13,open:48,high:50,low:39,close:41,volume:2}]);
  expect(src).toEqual(before);expect(p.tail).toBe(src.at(-1));expect(p.compressed).toBe(true);
 });
 it("fits 180,000 hours without spreading bars into the JS call stack, while retaining actual price/volume extrema",()=>{
  const src=Array.from({length:180_000},(_,i)=>candle(i*36e5,100+i%31,i===81333?871000:i%13));
  const result=candlePaintWindow(src,src.map(c=>c.at),0,180_000*36e5,900,36e5);
  expect(result.bars.length).toBe(900);expect(result.maxVolume).toBe(871000);
  expect(Math.min(...result.bars.map(c=>c.low))).toBe(99);expect(Math.max(...result.bars.map(c=>c.high))).toBe(132);
 });
});
