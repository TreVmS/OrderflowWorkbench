import {describe,it,expect} from "vitest";
import {reserveDetail,supplySnapshots,utcStamp,type SupplySeries} from "./context";
import type {OnchainReserve,OnchainStable} from "../onchain";
const row=(coin:SupplySeries,usd:number,change_7d:number|null,other={})=>({coin,chain:"all",usd,change_7d,as_of:"2026-12-20",stale:false,...other} as OnchainStable);
describe("on-chain context: publications are snapshots, not inferred portfolio values",()=>{
 it("keeps independent dollar universe and token units; never adds the 2 coins, covers unreported chains",()=>{
  const rows=[row("all",230,-2),row("USDT",141,0),row("USDC",50,null),row("USDT",0,-4,{chain:"tron",stale:true})];
  expect(supplySnapshots(rows,"all")[0]).toMatchObject({amount:230,unit:"USD",change:-2});
  const usdt=supplySnapshots(rows,"USDT");expect(usdt[0]).toMatchObject({amount:141,unit:"USDT",change:0});
  expect(usdt.find(r=>r.chain==="tron")).toMatchObject({amount:0,stale:true,change:-4});
  expect(usdt.find(r=>r.chain==="base")).toMatchObject({amount:null,asOf:null,change:null});
  expect(supplySnapshots(rows,"USDC")[0]).toMatchObject({unit:"USDC",amount:50,change:null});
 });
 it("does not pick an arbitrary duplicate source or malformed date or treat NaN as a source zero",()=>{
  for(const rows of [[row("all",7,4),row("all",8,4)],[row("all",7,4,{as_of:"2026-02-31"})],[row("all",NaN,NaN)]]){
   expect(supplySnapshots(rows,"all")[0]).toMatchObject({amount:null,change:null});
  }
  expect(utcStamp(Infinity)).toBe("—");
 });
 it("counts only named valid observations; does not manufacture missing detail or recompute Feed’s total",()=>{
  const a=Date.UTC(2026,11,20),r={asset:"BTC",balance:100,exchanges:[{exchange:"A",balance:7,as_of:a},
   {exchange:"B",balance:0,as_of:a-7},{exchange:"repeat",balance:5,as_of:a},{exchange:"REPEAT",balance:5,as_of:a},
   {exchange:"X",balance:null,as_of:a}]} as OnchainReserve;
  expect(reserveDetail(r)).toEqual([{exchange:"A",balance:7,asOf:a},{exchange:"B",balance:0,asOf:a-7}]);expect(r.balance).toBe(100);
 });
});
