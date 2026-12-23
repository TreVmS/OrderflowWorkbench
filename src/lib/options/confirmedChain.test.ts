import {describe,expect,it} from "vitest";
import {activeContracts,confirmGamma} from "./confirmedChain";
import type {OptionsChainSnapshot} from "./liveState";
import type {WireChainRow} from "./analytics";
const t = Date.UTC(2026,11,21,2);
const row:WireChainRow = ["TRX_USDC-25DEC26-0d275-P",.275,-1,51,null,null,-.4,3,.01,-.01,0,.278,null,t-2000,null,null,0,2];
const book:OptionsChainSnapshot = {underlying:"TRX",lastUpdate:t,updated:t,expectedContracts:1,initializedContracts:1,
 contractCount:2,staleThresholdSeconds:60,stateStatus:"READY",stateVersion:8,source:"deribit",
 rows:[row,["TRX_USDC-20DEC26-0d275-P",.275,-1,null,null,null,null,null,null,null,null,null,null,t-999999,null,null,null,2]]};
describe("Dealer gamma snapshots",()=>{
 it("counts only active contracts, preserves fractional strikes, genuine zero and unquoted bid",()=>{
  expect(confirmGamma(book,"TRX",t)).toBe(book);
  expect(activeContracts(book,"TRX",t)).toMatchObject([{strike:.275,oi:0,bid:null}]);
 });
 it("rejects a stale epoch and reuses an identical one",()=>{
  expect(()=>confirmGamma(book,"TRX",t,{...book,stateVersion:9})).toThrow(/predates/);
  expect(()=>confirmGamma(book,"TRX",t,{...book,lastUpdate:t+1})).toThrow(/predates/);
  expect(confirmGamma({...book},"TRX",t,book)).toBe(book);
 });
 it.each([{expectedContracts:2},{initializedContracts:0},{stateStatus:"RESYNCING" as const},{stateStatus:"DEGRADED" as const},{lastUpdate:0},{underlying:"BTC"},{rows:[]}])("does not admit %o",fragment=>{
  expect(()=>confirmGamma({...book,...fragment},"TRX",t)).toThrow();
 });
 for(const index of [0,1,2,3,6,7,8,9,10,11,13]){
  it("rejects an inconsistent contract field "+index,()=>{
    const changed=row.slice() as WireChainRow;
    changed[index]=index===0?"BTC-25DEC26-0d275-P":index===1?.27:index===2?1:index===13?t-60_000:null;
    expect(()=>confirmGamma({...book,rows:[changed]},"TRX",t)).toThrow();
  });
 }
});
