import {describe,it,expect} from "vitest";
import {contractPage, ContractViewCache,freshContractView} from "./contractView";
describe("contract workspace state never crosses asset/workspace boundaries",()=>{
 it("snapshots are copies; navigation is local to this mounted workspace and underlying",()=>{
  const cache=new ContractViewCache();const v={...freshContractView(),kind:"put",sort:"oi",anchor:"test-contract",gridTop:123,allFields:true,pageIndex:2,pageSize:100};
  cache.set("BTC",v);v.gridTop=0;expect(cache.get("BTC").gridTop).toBe(123);const t=cache.get("BTC");t.anchor="";
  expect(cache.get("BTC").anchor).toBe("test-contract");expect(cache.get("ETH")).toEqual(freshContractView());expect(new ContractViewCache().get("BTC")).toEqual(freshContractView());
 });
 it("bounds the cache at 16, retaining an updated asset",()=>{
  const c=new ContractViewCache(),set=(s:string)=>c.set(s,{...freshContractView(),q:s});for(let i=0;i<16;i++)set(String(i));set("0");set("16");
  expect(c.get("1").q).toBe("");expect(c.get("0").q).toBe("0");expect(c.get("16").q).toBe("16");
 });
});
describe("bounded DOM, complete coverage",()=>{
 it("all 1,221 filtered rows can be reached exactly once at each supported size",()=>{
  for(const n of [25,50,100,200]){const seen:number[]=[];const total=1221,ps=contractPage(total,0,n).pages;for(let i=0;i<ps;i++){const p=contractPage(total,i,n);expect(p.end-p.start).toBeLessThanOrEqual(n);for(let j=p.start;j<p.end;j++)seen.push(j);}expect(seen).toEqual(Array.from({length:total},(_,i)=>i));}
 });
 it("clamps reduced totals, incorrect page requests and unsupported row counts",()=>{
  expect(contractPage(0,4,50)).toEqual({size:50,index:0,pages:1,start:0,end:0});expect(contractPage(65,9,25)).toEqual({size:25,index:2,pages:3,start:50,end:65});expect(contractPage(51,NaN,1)).toEqual({size:50,index:0,pages:2,start:0,end:50});
  expect(contractPage(10,-7,50).index).toBe(0);
 });
});
