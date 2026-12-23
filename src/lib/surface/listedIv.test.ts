import {describe,expect,it} from "vitest";
import {decodeChain,type WireChainRow} from "@/lib/options/analytics";
import {buildListedIv,observedSmile,quotedStrikeAxis} from "./listedIv";
import {surfaceFamily,surfaceClock} from "./observedOptions";
const t=Date.UTC(2026,11,20);
const row=(k:number,kind:1|-1,iv:number|null,time=t,market="BTC"):WireChainRow=>[
 market+"-25DEC26-"+k+"-"+(kind===1?"C":"P"),k,kind,iv,null,null,null,null,null,null,1,100,null,time,null,null,null,2];
describe("listed IV field",()=>{
 it("retains observed wings over 100% and reports both supporting contracts",()=>{
  const rows=decodeChain([row(80,-1,146),row(90,-1,120),row(100,1,68),row(110,1,90)]);
  const s=buildListedIv(rows,t,60,.30,180,13)!;
  expect(s.iv[0][0]).toBeNull();expect(s.evidence[0][0].kind).toBe("outside");
  expect(s.max).toBe(146);expect(s.min).toBe(68);
  expect(s.iv[0][3]).toBeGreaterThan(120);expect(s.iv[0][3]).toBeLessThan(146);
  expect(s.evidence[0][3]).toMatchObject({kind:"interpolated",left:{strike:80,iv:146},right:{strike:90,iv:120}});
 });
 it("does not bridge absent, stale, future or wrong-side OTM inputs",()=>{
  for(const gap of [row(90,-1,null),row(90,-1,0),row(90,-1,50,t-60000),row(90,-1,55,t+1)]){
   const rows=decodeChain([row(80,-1,121),gap,row(90,1,51),row(100,1,62),row(110,1,68)]);
   const s=buildListedIv(rows,t,60,.20,180,9)!;
   expect(s.iv[0].slice(0,5)).toEqual([121,null,null,null,62]);
   expect(s.coverage[0].gaps).toBe(3);
  }
 });
 it("chooses the newest fresh listed OTM even if a linear and inverse contract share a strike",()=>{
  const rows=decodeChain([row(100,1,60,t-10),row(100,1,65,t,"BTC_USDC"),row(90,-1,70),row(110,1,80)]);
  expect(observedSmile(rows,t,60).anchors.get(100)?.sym).toBe("BTC_USDC-25DEC26-100-C");
  expect(buildListedIv(rows,t,60)).toEqual(buildListedIv(rows.reverse(),t,60));
 });
 it("separates settlements and reports precisely why an OTM anchor is unavailable",()=>{
  const forms=decodeChain([row(80,-1,125),row(90,-1,null),row(100,1,62),row(110,1,73),row(90,-1,90,t,"BTC_USDC")]);
  const inverse=surfaceFamily(forms,"BTC",undefined,t);expect(inverse.families).toEqual(["BTC","BTC_USDC"]);expect(inverse.rows).toHaveLength(4);
  const s=buildListedIv(inverse.rows,t,60,.20,180,9)!;expect(s.evidence[0][2]).toEqual({kind:"gap",blocked:{strike:90,reason:"mark"}});
  expect(observedSmile(decodeChain([row(90,1,10),row(95,-1,66,t-61000),row(110,1,71)]),t,60).missing).toEqual(new Map([[90,"side"],[95,"time"]]));
  expect(surfaceFamily(forms,"BTC","BTC_MISSING",t).rows).toEqual([]);
  expect(surfaceFamily(forms,"ETH",undefined,t).valid).toBe(false);
 });
 it("ages marks at their real TTL, not at a minute boundary, and expires at the UTC cutoff",()=>{
   const snapshot=t+15_000,rows=[{ts:t-10_000,expTs:t+57_000},{ts:t+52_000,expTs:t+90_000}];
   expect(surfaceClock(rows,snapshot,60,t+49_999)).toBe(snapshot);
   expect(surfaceClock(rows,snapshot,60,t+50_000)).toBe(t+50_000);
   expect(surfaceClock(rows,snapshot,60,t+56_000)).toBe(t+52_000);
   expect(surfaceClock(rows,snapshot,60,t+57_000)).toBe(t+57_000);
 });
 it("renders exact supported strikes as quotes without altering the existing interpolation",()=>{
   const r=decodeChain([row(76,-1,155),row(88,-1,132),row(92,-1,null),row(100,1,68),row(108,1,90)]);
   const a=buildListedIv(r,t,60,.30,180,13)!;
   const b=buildListedIv(r,t,60,.30,180,13,{includeListedStrikes:true})!;
   const column=b.strikes.indexOf(76);
   expect(b.strikes).toContain(92);
   expect(b.evidence[0][column]).toMatchObject({kind:"quote",left:{strike:76,iv:155}});
   expect(b.iv[0][column]).toBe(155);
   expect(b.iv[0][b.strikes.indexOf(92)]).toBeNull();
   a.strikes.forEach((value,i)=>{const index=b.strikes.indexOf(value);expect(b.iv[0][index]).toBe(a.iv[0][i]);});
 });
 it("does not bridge a narrow unreported strike even if the display lattice skips it",()=>{
   const rows=decodeChain([row(70,-1,80),row(145,-1,70),row(146,-1,null),row(147,-1,73),row(200,1,89)]
      .map(r=>{r[11]=200;return r;}));
   const b=buildListedIv(rows,t,60,.60,180,3)!;
   expect(b.strikes[0]).toBe(80);
   expect(b.iv[0].slice(0,2).every(v=>v!==null)).toBe(true);
   expect(b.joinX[0][0]).toBe(false);
   expect(quotedStrikeAxis([80,160,240],[80,81,91,92,96,238,240],5)).toEqual({strikes:[80,81,160,238,240],omitted:3});
 });
 it("never invents a reference forward or a z range",()=>{
   expect(buildListedIv([],t,60)).toBeNull();
   expect(buildListedIv(decodeChain([row(100,-1,50)]),t,60)).toBeNull();
 });
});
