import {describe,expect,it} from "vitest";
import {inspectGammaReadiness} from "./gammaReadiness";
import type {OptionsChainSnapshot} from "./liveState";
import type {WireChainRow} from "./analytics";
const now=Date.UTC(2026,11,21,14);
const row=(expiry:string,strike:number):WireChainRow=>[
  `BTC-${expiry}-${strike}-C`,strike,1,55,50,60,.5,.002,.07,-.04,0,85,1,now-300,null,null,null,2,
];
const snap=(rows:WireChainRow[]):OptionsChainSnapshot=>({underlying:"BTC",rows,updated:now-50,lastUpdate:now-50,
  stateVersion:17,stateStatus:"READY",expectedContracts:rows.length,initializedContracts:rows.length,
  contractCount:rows.length,staleThresholdSeconds:60,source:"synthetic gate tests only"});
const probe=(s:OptionsChainSnapshot)=>inspectGammaReadiness(s,"BTC",now,"approved-loopback-gateway");
describe("read-only Dealer Gamma readiness",()=>{
  it("uses the current strict desk validator with explicit zero base OI",()=>{
    const r=probe(snap([row("22DEC26",95),row("23DEC26",100)]));
    expect(r.verdict).toBe("eligible");
    expect(r.eligibleForLiveCanary).toBe(true);
    expect(r.wholeChainPassesDeskValidator).toBe(true);
    expect(r.completeExpiryCount).toBe(2);
    expect(r.countersFromRawTuplesNotUniqueActiveContracts.oi.explicitZero).toBe(2);
    expect(r.active.fields.find(f=>f.input==="oi")).toMatchObject({usable:2,ambiguous:0,unavailable:0});
    expect(JSON.stringify(r)).not.toMatch(/BTC-22DEC26|synthetic gate tests/);
  });
  it("identifies a request that returned exclusively old tuples; never upgrades old OI zero",()=>{
    const s=snap([row("22DEC26",95),row("23DEC26",100)]);
    for(const r of s.rows)r.pop();
    const seen=probe(s);
    expect(seen.verdict).toBe("wire-v2-ignored");
    expect(seen.deskIssue).toBe("legacy");
    expect(seen.countersFromRawTuplesNotUniqueActiveContracts.oi.legacyZero).toBe(2);
    expect(seen.completeExpiryCount).toBe(0);
    expect(seen.wholeChainPassesDeskValidator).toBe(false);
    expect(inspectGammaReadiness(s,"BTC",now,"operator-supplied-response").verdict).toBe("legacy-only-response");
  });
  it("does not mistake explicit null or an invalid zero forward for a healthy modern reply",()=>{
    const a=row("22DEC26",95),b=row("23DEC26",100);a[10]=null;a[11]=0;
    const r=probe(snap([a,b]));
    expect(r.verdict).toBe("v2-source-fields-incomplete");
    expect(r.countersFromRawTuplesNotUniqueActiveContracts.oi.nullOnWire).toBe(1);
    expect(r.countersFromRawTuplesNotUniqueActiveContracts.fwd.explicitZero).toBe(1);
    expect(r.active.fields.find(f=>f.input==="fwd")).toMatchObject({usable:1,unavailable:1});
    expect(r.expiries.map(g=>g.eligibleAtThisRead)).toEqual([false,true]);
    expect(r.wholeChainPassesDeskValidator).toBe(false);
  });
  it("requires a complete inventory before claiming any expiry is fully populated",()=>{
    const a=snap([row("22DEC26",95),row("23DEC26",100)]);
    a.expectedContracts++;
    const r=probe(a);expect(r.verdict).toBe("v2-snapshot-incomplete");expect(r.completeExpiryCount).toBe(0);
    const bad={...a,underlying:"ETH"};
    expect(()=>probe(bad)).toThrow();
  });
  it("preserves freshness and patched provenance independently of minimum counts",()=>{
    const a=row("22DEC26",95),b=row("23DEC26",100);
    a[13]=now-60_000;
    const r=probe(snap([a,b]));
    expect(r.verdict).toBe("v2-freshness-incomplete");expect(r.expiries.map(g=>g.eligibleAtThisRead)).toEqual([false,true]);
    b[17]=3;expect(probe(snap([b])).verdict).toBe("unconfirmed-v2-provenance");
    const q=snap([row("23DEC26",100)]);q.lastUpdate=now-60_001;
    expect(probe(q).completeExpiryCount).toBe(0);
  });
  it("does not allow a replay or an operator-provided JSON to assert live readiness",()=>{
    const q=snap([row("23DEC26",100)]);
    const r=inspectGammaReadiness(q,"BTC",now,"historical-replay");
    expect(r.wholeChainPassesDeskValidator).toBe(true);expect(r.eligibleForLiveCanary).toBe(false);expect(r.requestedWire).toBeNull();
    expect(()=>probe({...q,contractCount:NaN})).toThrow();
  });
});
