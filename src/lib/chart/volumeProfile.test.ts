import {describe,expect,it} from "vitest";
import {anchoredVwap,pixelRows,profileFromCandles,valueAreaRows} from "./volumeProfile";

describe("volume by price for a selected range",()=>{
 const bars=[
  {at:0,open:100,high:110,low:100,close:110,volume:10},
  {at:60,open:110,high:110,low:100,close:100,volume:20},
  {at:120,open:100,high:101,low:100,close:101,volume:5},
  {at:180,open:200,high:210,low:190,close:205,volume:999},
 ];
 it("spreads each bar over the rows it traded and keeps every unit of volume",()=>{
  const p=profileFromCandles(bars,0,120,{step:5});
  expect(p.bars).toBe(3);
  expect(p.total).toBeCloseTo(35);
  const up=p.rows.reduce((s,r)=>s+r.up,0),down=p.rows.reduce((s,r)=>s+r.down,0);
  expect(up).toBeCloseTo(15);expect(down).toBeCloseTo(20);
  // [100,105) holds half of the first two bars plus the whole third one.
  expect(p.rows[0].lo).toBe(100);expect(p.rows[0].up+p.rows[0].down).toBeCloseTo(5+10+5);
  expect(p.poc).toBe(102.5);
 });
 it("ignores bars outside the range and broken bars",()=>{
  const p=profileFromCandles([...bars,{at:30,open:1,high:0,low:5,close:1,volume:50},{at:40,high:105,low:100,volume:-1}],0,120,{step:5});
  expect(p.total).toBeCloseTo(35);
  expect(profileFromCandles(bars,1000,2000).rows).toEqual([]);
 });
 it("grows the value area towards the heavier side",()=>{
  const rows=[1,2,10,3,1].map((v,i)=>({lo:i,hi:i+1,up:v,down:0}));
  expect(valueAreaRows(rows,2,.7)).toEqual([2,3]);
  expect(valueAreaRows(rows,2,1)).toEqual([0,4]);
 });
 it("caps the number of rows for a wide range",()=>{
  const p=profileFromCandles([{at:0,open:1,high:1_000_000,low:1,close:2,volume:1}],0,0,{step:.01});
  expect(p.rows.length).toBeLessThanOrEqual(4001);
  expect(p.total).toBeCloseTo(1);
 });
 it("merges rows into screen bands without losing volume",()=>{
  const p=profileFromCandles(bars,0,120,{step:1});
  const bands=pixelRows(p,v=>200-v,4,0,1000);
  expect(bands.reduce((s,b)=>s+b.up+b.down,0)).toBeCloseTo(35);
  expect(bands.some(b=>b.poc)).toBe(true);
 });
});

describe("anchored VWAP",()=>{
 it("starts at the anchor bar and weights by volume",()=>{
  const c=[{at:0,high:10,low:10,close:10,volume:1},{at:60,high:20,low:20,close:20,volume:1},{at:120,high:40,low:40,close:40,volume:2}];
  const v=anchoredVwap(c,60);
  expect(v.map(p=>p.at)).toEqual([60,120]);
  expect(v[0].vwap).toBe(20);
  expect(v[1].vwap).toBeCloseTo((20+80)/3);
  expect(v[1].upper).toBeGreaterThan(v[1].vwap);
  // An anchor inside a bar starts at that bar.
  expect(anchoredVwap(c,90)[0].at).toBe(60);
 });
});
