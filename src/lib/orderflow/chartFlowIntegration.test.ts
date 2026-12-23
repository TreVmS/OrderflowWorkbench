import {describe,expect,it,vi} from "vitest";
import {FootprintEngine,MINUTE_MS as M} from "./footprint";
import {ChartFlow,cellDetailLabel,visibleClusters} from "./chartFlow";
import {LimitBaseline} from "./limitLayer";
import type {FootprintPrefs} from "@/components/footprint/prefs";
const DEFAULT_PREFS: FootprintPrefs = {
  tfMinutes: 1,
  rowMult: 2,
  rowAuto: true,
  cellMode: "bidask",
  overlays: {
    imbalances: true,
    stacked: true,
    poc: true,
    valueArea: true,
    nakedPoc: true,
    absorption: true,
    unfinished: true,
    bigTrades: true,
    liquidations: true,
    stats: true,
    cvd: true,
  },
  imbalanceRatio: 3,
  stackedMin: 3,
  imbalanceMinQty: 0,
  bigTradeQty: 0,
  valueAreaPct: 0.7,
  absorptionMult: 1.8,
  unfinishedMinShare: 0.08,
};
import type {FootprintHistory,VenueInfo} from "./wire";
const t=Date.UTC(2026,11,21,10), venues:VenueInfo[]=[{exchange:"bybit",native:"BTCUSDT",sizeMultiplier:1,tickSize:1},{exchange:"okx",native:"BTC-USDT-SWAP",sizeMultiplier:1,tickSize:1}];
const history:FootprintHistory={symbol:"BTCUSDT",code:"BTCUSD-PERP",from:t-5*M,to:t-1,step:1,venues,rows:[],ohlc:[],bars:[[t-5*M,0,100,101,99,100,10,9,10]],cellsFrom:t,liquidations:[],retentionMinutes:0};
function engine(){const e=new FootprintEngine(venues,1,{tfMinutes:5,venueMask:[true,false]});e.loadHistory(history);e.addTrades([[t+10,100,2,1,0],[t+15,101,1,-1,0],[t+20,205,20,1,1]]);return e;}
function pen(){const text:string[]=[],lines:number[][]=[];let x0=0,y0=0;
 return {text,lines,ctx:new Proxy({} as CanvasRenderingContext2D,{get(_,k){if(k==="fillText")return (s:string)=>text.push(s);if(k==="moveTo")return (x:number,y:number)=>{x0=x;y0=y;};if(k==="lineTo")return (x:number,y:number)=>lines.push([x0,y0,x,y]);if(k==="measureText")return (s:string)=>({width:s.length*6});return ()=>{};},set(){return true;}})};}
describe("chart execution cells alongside independent current liquidity",()=>{
 it("compares only closed minute totals on the selected venue, never claims 100% for live-only fills",()=>{
  const e=engine();const observed=()=>e.bars().at(-1)!;
  expect(visibleClusters(e.bars(),t-10*M,t+M)).toHaveLength(1);
  expect(observed().cells.map(c=>[c.price,c.sell,c.buy])).toEqual([[101,1,0],[100,0,2]]);
  expect(cellDetailLabel(observed(),false)).toBe("observed cells");
  e.applyClosedMinutes([[t,0,100,101,100,101,4,2,6]],t+5*M);
  expect(cellDetailLabel(observed(),false)).toContain("1/5");
  for(let i=1;i<5;i++)e.applyClosedMinutes([[t+i*M,0,100,101,100,100,0,0,0]],t+5*M);
  expect(cellDetailLabel(observed(),false)).toBe("50% of closed-minute volume");
  e.applyClosedMinutes([[t,0,100,101,100,101,1,0,1]],t+5*M);
  expect(cellDetailLabel(observed(),false)).toBe("reported totals disagree");
 });
 it("paints actual executions only at their TF. 4H/1D never paint stale 5m cells and keep the priced book; disabling clears both",()=>{
  const e=engine(),flow=new ChartFlow(),now=Date.now();const set=(step:number)=>flow.set({step,engine:e,prefs:DEFAULT_PREFS,sensitivity:50,venue:0,ru:false,depth:new LimitBaseline().accept("BTC/bybit",{venue:0,ts:now,asks:[[103,2]],bids:[[98,1]]},now)});
  for(const tf of [5,240,1440]){set(tf*M);for(const y of [(v:number)=>500-(v-96)*30,(v:number)=>14600-3100*Math.log(v)]){
   const {ctx,text,lines}=pen();flow.paint(ctx,{from:t-5*M,to:t+10*M,w:900,h:650,top:0,x:ts=>(ts-t+5*M)*900/(15*M),y});
   if(tf===5)expect(text.filter(s=>s.includes(" × ")).sort().map(s=>s.split(" × ").map(Number))).toEqual([[0,2],[1,0]]);else expect(text.some(s=>s.includes(" × "))).toBe(false);
   for(const px of [98,103])expect(lines).toContainEqual([0,y(px),900,y(px)]);
  }}
  const notify=vi.fn(),stop=flow.subscribe(notify);flow.set(null);const {ctx,text,lines}=pen();flow.paint(ctx,{from:t,to:t+M,w:900,h:650,top:0,x:()=>0,y:()=>50});expect([text,lines]).toEqual([[],[]]);stop();flow.set(null);expect(notify).toHaveBeenCalledTimes(1);
 });
});
