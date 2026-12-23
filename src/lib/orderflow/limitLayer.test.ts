import {describe,it,expect} from "vitest";
import {LimitBaseline,density,limitLabels,limitRows} from "./limitLayer";
import type {WireBook,WireLevel} from "./wire";
const base=1800000000000;
function book(second:number,epoch=1):WireBook{
 const side=(direction:number,typical:number):WireLevel[]=>Array.from({length:80},(_,i)=>{
   const price=1000+(i+1)*direction;
   const qty=i===78?25:i===55?10:i===35?5:i===18?3:1;
   return [price,typical*qty/price];
 });
 return {epoch,ts:base+second*1000,venue:0,bids:side(-1,200),asks:side(1,20)};
}
describe("observed book overlays",()=>{
 it("learns by side, projects every received level and controls emphasis only by zoom and interval",()=>{
   const baseline=new LimitBaseline();
   for(let i=0;i<3;i++)expect(baseline.accept("bybit/BTCUSDT",book(i),book(i).ts).status).toBe("learning");
   const now=book(3).ts,s=baseline.accept("bybit/BTCUSDT",book(3),now);
   expect(s.counts).toEqual([80,80]);
   expect(s.levels[0].price).toBe(921);
   expect(s.levels[1].price).toBe(1079);
   const plot=(step:number,sensitivity=50,bars=90)=>limitRows(s,now,a=>2000-a,0,1600,density(step,bars,sensitivity));
   expect([plot(60000).length,plot(14400000).length,plot(86400000).length]).toEqual([160,160,160]);
   const accents=(step:number,s=50,b=90)=>plot(step,s,b).filter(r=>r.prominent).length;
   expect([accents(60000),accents(14400000),accents(86400000)]).toEqual([6,4,2]);
   expect(accents(60000,90)).toBeGreaterThan(accents(60000));
   expect(accents(60000,15)).toBeLessThan(accents(60000));
   expect(accents(60000,50,1800)).toBeLessThan(accents(60000));
   expect(limitRows(s,now+5100,x=>x,0,2000,density(60000,90,50))).toEqual([]);
 });
 it("preserves strictly aligned full depth even when hundreds of price levels collide on a screen pixel",()=>{
   const baseLine=new LimitBaseline(),bookNow=book(3);const raw=baseLine.accept("bybit/BTCUSDT",bookNow,bookNow.ts);
   for(const atPrice of [(p:number)=>350-(p-1000)*.05,(p:number)=>800-65*Math.log(p)]){
     const rows=limitRows(raw,bookNow.ts,atPrice,0,800,density(86400000,400,1));
     expect(rows).toHaveLength(160);
     expect(rows.every(r=>r.py===atPrice(r.row.price))).toBe(true);
     const selected=limitLabels(rows,0,800,atPrice(923));expect(selected[0]?.row.price).toBe(923);
     expect(selected.length).toBeLessThan(160);
     expect(limitRows(raw,bookNow.ts,atPrice,0,1,density(86400000,400,1))).toHaveLength(0);
   }
 });
 it("handles a removal, contract switch, reconnect and a stale or sampled frame",()=>{
   const m=new LimitBaseline();
   for(let i=0;i<4;i++)m.accept("BTC",book(i),book(i).ts);
   const changed=book(4);changed.bids.splice(78,1);
   expect(m.accept("BTC",changed,changed.ts).levels.some(r=>r.price===921)).toBe(false);
   const switched=m.accept("ETH",changed,changed.ts);
   expect(switched.status).toBe("learning");expect(switched.levels).toHaveLength(159);
   expect(switched.levels.every(r=>r.multiple===null)).toBe(true);
   expect(m.accept("ETH",book(5,2),book(5).ts).status).toBe("learning");
   expect(m.accept("ETH",book(6,2),book(12).ts).status).toBe("stale");
   expect(m.accept("ETH",{...changed,observedIssue:"sample"},changed.ts).status).toBe("waiting");
 });
});
