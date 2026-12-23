import {describe,it,expect} from "vitest";
import {historyPlot} from "./historyPlot";
import {buckets,HOUR,type Event} from "./observed";
describe("reported liquidations timeline",()=>{
 it("ties every price marker to its displayed axis, including a flat close and narrow view",()=>{
  for(const w of [288,375,790]){const p=historyPlot(w,[99,100,101],96);
   expect(p.y(99)).toBe(p.bottom);expect(p.y(100)).toBe(p.mid);expect(p.y(101)).toBe(p.top);
   expect(p.x(0)).toBeGreaterThan(p.left);expect(p.x(95)).toBeLessThan(p.right);expect(p.dx*p.timeStride).toBeGreaterThanOrEqual(54);
   const c=historyPlot(w,[55,55],5);expect(c.y(55)).toBe(c.mid);}
 });
 it("keeps (start,end] source membership without assigning the exact UTC edge to an earlier bar or showing a future close",()=>{
  const step=HOUR/12,minute=60000,t=Date.UTC(2026,1,1,12),e=(time:number)=>({time,venue:"bybit",side:"long",price:10,qty:2,usd:20} as Event);
  const c=new Map([[t,80],[t+step,91],[t+2*step,95]]),ev=[e(t+minute),e(t+step-1),e(t+step),e(t+2*step)];
  const result=buckets(ev,t+minute,t+2*step,step,c);
  expect(result.map(r=>[r.at-t,r.count,r.price,r.partial])).toEqual([[0,1,80,true],[step,1,91,false],[2*step,1,null,true]]);
  expect(result[0].observedFrom).toBe(t+minute);expect(result.at(-1)?.observedTo).toBe(t+2*step);
  const cut=buckets(ev,t+minute,t+step+minute,step,c);expect(cut.map(v=>v.price)).toEqual([80,null]);
 });
});
