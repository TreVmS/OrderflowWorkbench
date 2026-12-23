import {describe,it,expect} from "vitest";
import {decodeChain, maxPain, summarize,type ChainRow,type WireChainRow} from "./analytics";

const now=Date.UTC(2026,8,1),exp="30OCT26";
function row(k:number,kind:1|-1,oi:number|null,maturity=exp):ChainRow{
 const raw:WireChainRow=[`BTC-${maturity}-${k}-${kind===1?"C":"P"}`,k,kind,50,49,51,kind*.45,.001,3,-2,oi,100,.01,now,.009,.011,0,2];
 return decodeChain([raw])[0];
}
function brute(r:ChainRow[]):number|null {
 if(r.some(x=>x.oi===null||!Number.isFinite(x.oi)||x.oi<0||!Number.isFinite(x.strike)||x.strike<=0))return null;
 const ks=[...new Set(r.filter(x=>x.oi!>0).map(x=>x.strike))].sort((a,b)=>a-b);
 if(ks.length<2)return null;
 const values=ks.map(s=>r.reduce((v,x)=>v+x.oi!*Math.max(0,x.kind*(s-x.strike)),0));
 return ks[values.indexOf(Math.min(...values))];
}
describe("maturity payout minimizer independently checked by brute force",()=>{
 it("chooses the leftmost minimum, including one-sided calls and puts",()=>{
  for(const r of [[row(99,1,10),row(101,-1,10)],[row(99,1,1),row(101,1,2)],[row(99,-1,5),row(101,-1,2)],[row(99,1,.125),row(100,1,.25),row(101,-1,.375)]])expect(maxPain(r)).toBe(brute(r));
  expect(maxPain([row(99,1,1),row(101,-1,1)])).toBe(99);
  expect(maxPain([row(99,-1,5),row(101,-1,2)])).toBe(101);
 });
 it("doesn't compute a made-up strike from missing OI or a one-level book",()=>{
  for(const r of [[],[row(99,1,1)],[row(99,1,0),row(101,1,0)],[row(99,1,1),row(101,-1,null)],[row(99,1,1),{...row(101,-1,1),strike:0}]])expect(maxPain(r)).toBeNull();
 });
 it("agrees with every brute-force payoff in 600 seeded heterogeneous books, independently of order",()=>{
  let seed=1729;const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const templ=row(1,1,1);
  for(let n=0;n<600;n++){const rs:ChainRow[]=Array.from({length:2+Math.floor(rand()*50)},()=>({...templ,strike:10+2*Math.floor(rand()*19),kind:rand()<.5?1:-1,oi:Math.floor(rand()*17)/8}));const v=brute(rs);expect(maxPain(rs)).toBe(v);expect(maxPain([...rs].reverse())).toBe(v);}
 });
});
describe("partial calculation is explicit and doesn't change any published headline",()=>{
 const complete=[row(90,-1,90),row(100,-1,10),row(100,1,10),row(110,1,100),row(95,-1,2,"27NOV26"),row(105,1,5,"27NOV26")];
 for(const [label,rs] of [["complete",complete],["missing",complete.map((r,i)=>i===1?{...r,delta:null,oi:null}:r)],["empty",[]]] as const){
  it(label+" rows; work scales with the active tab",()=>{
   for(const filter of [{},{expiry:"27NOV26"},{maxDte:20}]){
    const f=summarize([...rs],filter,now),s=summarize([...rs],filter,now,{detail:"strikes"}),h=summarize([...rs],filter,now,{detail:"headline"});
    for(const k of ["spot","front","atmIv","skew25","rr25","fly25","expectedMove","maxPain"] as const){expect(h[k]).toEqual(f[k]);expect(s[k]).toEqual(f[k]);}
    expect(h.coverage.exposuresComputed).toBe(false);expect(Object.values(h.totals).every(v=>v===null)).toBe(true);
    expect(s.totals).toEqual(f.totals);expect(s.coverage).toEqual(f.coverage);expect(s.strikes).toEqual(f.strikes);
    expect(s.profile).toEqual([]);expect(s.zeroGamma).toBeNull();expect(h.strikes).toEqual([]);expect(h.profile).toEqual([]);
   }
  });
 }
 it("full mode retains the independently requested 61 gamma scenarios",()=>expect(summarize(complete,{},now).profile).toHaveLength(61));
});
