import {describe,it,expect} from "vitest";
import {decodeTrades,type OptTrade,type WireTrade} from "./analytics";
import {landingMap,completeAmount} from "./tapeMetrics";
const now=Date.UTC(2026,11,18,12);
function trade(d:number,strike:number,amount:number|null,side:1|-1|null=1,id=""):OptTrade {
 const e=d+"JAN27",symbol="BTC-"+e+"-"+strike+"-C";
 const row:WireTrade=[id||symbol,now,symbol,strike,1,side,1,null,22,100,0,2,amount,1];
 return decodeTrades([row])[0];
}
const near=Array.from({length:8},(_,i)=>trade(i+1,51+i,i+1)),far=Array.from({length:20},(_,i)=>trade(9,100+i,1000+i,i%2?1:-1));
const rows=[...far,...near];
describe("bounded strike heatmap uses one visible population",()=>{
 it("shows actual nearest-expiry cells even if every top global strike belongs to an omitted maturity",()=>{
   const m=landingMap(rows),visible=m.exps.flatMap(e=>m.ladder.map(({trade:t})=>m.cells.get(e+"|"+t.strike))).filter(Boolean);
   expect(visible).toHaveLength(8);expect(m.maxAbs).toBe(8);expect(m.top.every(g=>m.exps.includes(g.trade.exp))).toBe(true);
   expect(m).toMatchObject({totalPrints:28,visiblePrints:8,expiryPrints:8,totalStrikes:8,page:0,pages:1});
   expect(m.availableExpiries).toEqual(near.map(t=>t.exp).concat(["9JAN27"]));expect(m.ladder.map(g=>g.trade.strike)).toEqual([51,52,53,54,55,56,57,58]);
 });
 it("makes distant maturities and lower-ranked strikes accessible, with correct page-specific extrema and no duplicated cells",()=>{
   const first=landingMap(rows,{expiry:"9JAN27",page:0}),last=landingMap(rows,{expiry:"9JAN27",page:99});
   expect(first).toMatchObject({exps:["9JAN27"],visiblePrints:16,expiryPrints:20,totalStrikes:20,page:0,pages:2,maxAbs:1019});
   expect(last).toMatchObject({exps:["9JAN27"],visiblePrints:4,expiryPrints:20,page:1,pages:2,maxAbs:1003});
   const ids=[...first.cells.keys(),...last.cells.keys()];expect(new Set(ids).size).toBe(ids.length);expect(ids.length).toBe(20);
   expect(first.top[0].trade.strike).toBe(119);expect(last.top[0].trade.strike).toBe(103);
   expect(landingMap(rows,{expiry:"9JAN27",page:NaN}).page).toBe(0);
 });
 it("returns no rows on an evicted selected expiry; preserves true zero, unobserved signed totals and partial gross",()=>{
   const silent=landingMap(near,{expiry:"9JAN27",page:1});expect(silent.exps).toEqual([]);expect(silent.visiblePrints).toBe(0);expect(silent.cells.size).toBe(0);
   const zero=trade(1,51,0),unknown=trade(1,52,100,null),partial=trade(1,52,null,1,"u");
   const m=landingMap([zero,unknown,partial],{expiry:"1JAN27",page:0});
   expect(m.visiblePrints).toBe(3);expect(m.maxAbs).toBe(0);
   expect(completeAmount(m.cells.get("1JAN27|51")!.coverage.directional)).toBe(0);
   expect(completeAmount(m.cells.get("1JAN27|52")!.coverage.directional)).toBeNull();
   expect(m.cells.get("1JAN27|52")!.coverage.gross).toEqual({rows:2,known:1,amount:100});
 });
});
