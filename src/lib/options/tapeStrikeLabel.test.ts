import {describe,it,expect} from "vitest";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import Flow from "@/components/options/FlowPanel";
import {decodeTrades,type WireTrade} from "./analytics";
import {formatTapeStrike} from "./tapeStrikeLabel";
const strikes=[0.000125,0.0001255,0.0025,0.0040,1250.25,1250.5],expected=["0.000125","0.0001255","0.0025","0.004","1,250.25","1,250.5"];
describe("strike is an exact contract label, not a rounded metric",()=>{
 it("keeps all sample contracts distinguishable and the displayed numbers round-trip",()=>{
  expect(strikes.map(formatTapeStrike)).toEqual(expected);
  for(const n of [...strikes,0,-0,1e-8,1e-18,1e21,50_000,12.300000000000002]){
   expect(Number(formatTapeStrike(n).replaceAll(",",""))).toBe(n===0?0:n);
  }
  expect([0,-0,NaN,Infinity,-1].map(formatTapeStrike)).toEqual(["0","0","—","—","—"]);
 });
 it("exposes the actual observed strike in every execution's visible label and ARIA",()=>{
  const now=Date.now()-3500;
  const wires:WireTrade[]=strikes.map((strike,i)=>[String(i),now,"BTC-30DEC27-"+strike+"-C",strike,1,1,1,.02,55,50_000,0,2,1000,1]);
  const html=renderToStaticMarkup(createElement(Flow,{underlying:"BTC",trades:decodeTrades(wires),spot:50_000,deltaOf:()=>.5}));
  expected.forEach(label=>expect(html).toContain('aria-label="Call strike '+label+', expires 30DEC27"'));
 });
});
