import {describe,it,expect} from "vitest";
import {chainQuality,chooseChain,compareIvWidths,inspectQuotes,observedIvWidth,quoteAge,quoteTimeUtc,quoteWindow,sameUnderlying} from "./quoteQuality";
import {decodeChain, type WireChainRow} from "./analytics";
const now=1_800_000_000_000, rows=[now,now-11_999,now-12_000,now-50000,now+1,0,NaN].map(ts=>({ts}));
const base={availability:"ready" as const,snapshotRetained:false,stateStatus:"READY",syncing:false,chainError:null};
describe("option-chain freshness and source coverage",()=>{
 it("uses actual row observation times, a strict source window and no forward clamping",()=>{
  const counts=inspectQuotes(rows,now,12);
  expect(counts).toEqual({total:7,fresh:2,old:2,future:1,unknown:2,expired:0,latest:now});
  expect(quoteAge(now,NaN,60)).toBe("unknown"); expect(quoteWindow(-1)).toBe(60);
  expect(quoteTimeUtc(0)).toBeNull();expect(quoteTimeUtc(Number.MAX_VALUE)).toBeNull();expect(quoteTimeUtc(now)).toBe(new Date(now).toISOString());
  expect(quoteAge(now-11_999,now,12)).toBe("fresh");expect(quoteAge(now-12_000,now,12)).toBe("old");
 });
 it("distinguishes socket activity from renewed contract quotes, partial coverage, upstream stale and unauthenticated states",()=>{
  const counts=inspectQuotes(rows,now,12), none=inspectQuotes([],now,12), fresh=inspectQuotes([{ts:now}],now,12);
  expect(chainQuality(base,counts)).toBe("partial");
  expect(chainQuality(base,fresh)).toBe("inWindow");
  expect(chainQuality({...base,chainError:"Failed to refresh"},fresh)).toBe("partial");
  expect(chainQuality({...base,stateStatus:"DEGRADED"},fresh)).toBe("partial");
  expect(chainQuality({...base,stateStatus:"STALE"},fresh)).toBe("outdated");
  expect(chainQuality(base,inspectQuotes([{ts:now-12_000}],now,12))).toBe("outdated");
  expect(chainQuality(base,inspectQuotes([{ts:now+1},{ts:0}],now,12))).toBe("unknown");
  expect(chainQuality(base,none)).toBe("noRows");
  expect(chainQuality({...base,availability:"syncing",stateStatus:"RESYNCING"},none)).toBe("warming");
  expect(chainQuality({...base,availability:"unavailable"},fresh)).toBe("unavailable");
 });
 it("preserves old snapshot time, source and threshold during resync and never reuses another underlying or revoked data",()=>{
  const current={underlying:"ETH",rows:[2],spot:2,updated:now,source:"second",threshold:30};
  const prev={...current,rows:[1],updated:now-5000,source:"first",threshold:12};
  const retained=chooseChain(current,prev,"syncing");expect(retained.shown).toBe(prev);expect(retained.retained).toBe(true);
  expect(chainQuality({...base,snapshotRetained:true},inspectQuotes([{ts:now}],now,12))).toBe("retained");
  expect(chooseChain({...current,underlying:"BTC"},prev,"syncing").retained).toBe(false);
  expect(chooseChain(current,prev,"unavailable")).toEqual({shown:null,keep:null,retained:false});
  expect(chooseChain(current,prev,"ready").shown).toBe(current);
 });
 it("does not mark expired contracts fresh or accept a response for another base",()=>{
  const counts=inspectQuotes([{ts:now,expTs:now},{ts:now+1,expTs:now-1}],now,60);
  expect(counts).toMatchObject({fresh:0,expired:2,latest:null});expect(chainQuality(base,counts)).toBe("expired");
  expect(sameUnderlying(" eth ","ETH")).toBe(true);expect(sameUnderlying("BTC","ETH")).toBe(false);expect(sameUnderlying(null,"ETH")).toBe(false);
 });
 it("never ranks missing or crossed IV spreads ahead of a real tight spread",()=>{
  expect(observedIvWidth(52,50)).toBeNull(); expect(observedIvWidth(0,52)).toBeNull(); expect(observedIvWidth(50,50)).toBe(0);
  expect(observedIvWidth(49.5,50)).toBe(.5);
  expect([null,15,null,0,.5].sort(compareIvWidths)).toEqual([0,.5,15,null,null]);
 });
});

describe("option rows count contracts rather than duplicate messages",()=>{
 const a:WireChainRow=["BTC-27MAR27-100000-C",100000,1,50,48,52,.5,.02,.1,-.03,12,101000,.01,now];
 const withAt=(t:number,iv:number):WireChainRow=>{const r:WireChainRow=[...a];r[13]=t;r[3]=iv;return r;};
 it("does not double-count an identical quote and picks the newest quote independent of order",()=>{
  expect(decodeChain([a,[...a]])).toHaveLength(1);
  expect(decodeChain([withAt(now+1,54),a])).toEqual(decodeChain([a,withAt(now+1,54)]));
  expect(decodeChain([a,withAt(now+1,54)])[0].iv).toBe(54);
 });
 it("withholds conflicting same-timestamp rows until a strictly newer unambiguous update",()=>{
  expect(decodeChain([a,withAt(now,51),a])).toEqual([]);
  expect(decodeChain([withAt(now,51),a,withAt(now+1,65)])[0].iv).toBe(65);
 });
});
