import {describe,expect,it} from "vitest";
import {observedMarketAge,marketDeadline,DERIVATIVES_LIMIT_MS as TTL} from "./marketFreshness";
const stamp=1_800_000_000_000;
describe("market source timestamps",()=>{
 it("advances a cached source when no network writes arrive and expires at the stated boundary",()=>{
   const observed=stamp-60000,end=marketDeadline(observed,stamp,stamp,TTL)!;
   expect(observedMarketAge(observed,stamp,stamp,end-1)).toBe(TTL-1);
   expect(observedMarketAge(observed,stamp,stamp,end)).toBe(TTL);
   expect(end).toBe(observed+TTL);
 });
 it("receiving the same stale remote snapshot again does not reset the age",()=>{
   expect(observedMarketAge(stamp,stamp,stamp+TTL*2,stamp+TTL*2)).toBe(TTL*2);
   expect(marketDeadline(stamp,stamp,stamp+TTL*2,TTL)).toBe(stamp+TTL);
   expect(observedMarketAge(stamp-1000,stamp+3000,stamp,stamp+2000)).toBe(6000);
 });
 it("never calls missing, future or invalid clock samples fresh",()=>{
   expect(observedMarketAge(null,stamp,stamp,stamp)).toBeNull();
   expect(observedMarketAge(stamp+1,stamp+10,stamp,stamp)).toBeNull();
   expect(observedMarketAge(stamp,stamp-1,stamp,stamp)).toBeNull();
   expect(observedMarketAge(stamp,stamp,stamp,stamp-1)).toBeNull();
   expect(marketDeadline(stamp+1000,stamp+1200,stamp,TTL)).toBeNull();
 });
});
