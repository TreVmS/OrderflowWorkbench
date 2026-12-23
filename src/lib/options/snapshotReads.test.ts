import {afterEach,describe,expect,it,vi} from "vitest";
import {snapshotReads} from "./snapshotReads";
import type {OptionsChainSnapshot} from "./liveState";
const snap=(asset:string,v:number)=>({underlying:asset,stateVersion:v} as OptionsChainSnapshot);
afterEach(()=>vi.useRealTimers());
describe("bounded OPTIONS raw reads; admission remains per-view",()=>{
 it("a rejected-by-GEX raw snapshot can be seen as evidence again without a second transport request",async()=>{
  let finish!:(s:OptionsChainSnapshot)=>void;const client={},key="/fixtures/options/chain?underlying=BTC&wire=2";const loader=vi.fn(()=>new Promise<OptionsChainSnapshot>(ok=>{finish=ok;}));
  const reads=snapshotReads(client,"private-account-a"),first=reads.get(key,loader);const second=snapshotReads(client,"private-account-a").get(key,loader);
  await Promise.resolve();expect(loader).toHaveBeenCalledTimes(1);const incomplete=snap("BTC",4);finish(incomplete);
  expect(await first).toBe(incomplete);expect(await second).toBe(incomplete);expect(await reads.get(key,loader)).toBe(incomplete);expect(loader).toHaveBeenCalledTimes(1);
 });
 it("keeps different assets, accounts, browser clients and expired windows separate",async()=>{
  vi.useFakeTimers();vi.setSystemTime(0);const a={},b={},get=vi.fn(async()=>snap("BTC",5)),other=vi.fn(async()=>snap("ETH",7));
  const reads=snapshotReads(a,"user-1");await reads.get("BTC",get);expect((await reads.get("ETH",other)).underlying).toBe("ETH");await reads.get("BTC",get);
  vi.setSystemTime(4000);await reads.get("BTC",get);await snapshotReads(b,"user-1").get("BTC",get);await snapshotReads(a,"user-2").get("BTC",get);await snapshotReads(a,"user-1").get("BTC",get);
  expect(get).toHaveBeenCalledTimes(5);expect(other).toHaveBeenCalledTimes(1);
 });
 it("does not cache transport/auth errors; explicit retry bypasses a previous 200 and never forks an in-flight call",async()=>{
  const cache=snapshotReads({},"a"),read=vi.fn<()=>Promise<OptionsChainSnapshot>>().mockRejectedValueOnce(Error("Access unavailable")).mockResolvedValueOnce(snap("BTC",1)).mockResolvedValueOnce(snap("BTC",2));
  await expect(cache.get("BTC",read)).rejects.toThrow("Access unavailable");expect((await cache.get("BTC",read)).stateVersion).toBe(1);
  cache.refresh("BTC");const next=cache.get("BTC",read);cache.refresh("BTC");const again=cache.get("BTC",read);
  expect((await next).stateVersion).toBe(2);expect(await again).toBe(await next);expect(read).toHaveBeenCalledTimes(3);
 });
});
