/** Operator receipt only: classify the response using the same validators as the desk.
 * No quotes, raw symbols, credentials, or calculated exposure leave this function. */
import {activeContracts,confirmGamma,IncompleteChain} from "./confirmedChain";
import {GAMMA_INPUTS,GAMMA_INPUT_SLOT,inspectGammaInputs,type GammaInput} from "./gammaEvidence";
import type {OptionsChainSnapshot} from "./liveState";
import {quoteTimeUtc,validTime} from "./quoteQuality";

export const MAX_CANARY_BYTES=4*1024*1024;
const MAX_ROWS=32_768;
const STATES=["INITIALIZING","READY","DEGRADED","RESYNCING","STALE"];
const countsNames=["legacy","v2","patchedLegacy","invalid"] as const;
type WireKind=typeof countsNames[number];
type WireFields={nullOnWire:number;legacyZero:number;explicitZero:number;otherNumeric:number;invalidValue:number};
const wireKinds=(p:unknown):WireKind=>{
 if(!Array.isArray(p)||p.length<14||p.length>18)return "invalid";
 if(p.length<18)return "legacy";
 return p[17]===2?"v2":p[17]===3?"patchedLegacy":"invalid";
};
type AuditSource="approved-loopback-gateway"|"operator-supplied-response"|"historical-replay";
type Candidate=OptionsChainSnapshot;
const integer=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0;
function shaped(value:unknown):value is Candidate{
 if(value==null||typeof value!=="object")return false;
 const s=value as Record<string,unknown>;
 return typeof s.underlying==="string"&&STATES.includes(s.stateStatus as string)&&integer(s.stateVersion)&&
  typeof s.lastUpdate==="number"&&Number.isFinite(s.lastUpdate)&&typeof s.staleThresholdSeconds==="number"&&Number.isFinite(s.staleThresholdSeconds)&&
  integer(s.contractCount)&&integer(s.expectedContracts)&&integer(s.initializedContracts)&&
  Array.isArray(s.rows)&&s.rows.length<=MAX_ROWS;
}

export function inspectGammaReadiness(raw:unknown,asset:string,checked:number,source:AuditSource){
 if(!/^[A-Z0-9]{2,10}$/.test(asset)||!validTime(checked)||!shaped(raw))
  throw new Error("Unusable option snapshot envelope.");
 const rows=activeContracts(raw,asset,checked),e=inspectGammaInputs(rows,raw,checked);
 const wireRows={legacy:0,v2:0,patchedLegacy:0,invalid:0};
 const fields=Object.fromEntries(GAMMA_INPUTS.map(k=>[k,{nullOnWire:0,legacyZero:0,explicitZero:0,otherNumeric:0,invalidValue:0}])) as Record<GammaInput,WireFields>;
 for(const row of raw.rows){
  const k=wireKinds(row);wireRows[k]++;
  // Raw-format counts include expired and duplicate tuples. Only confirmGamma
  // and active-contract evidence below can make a group admissible.
  if(k==="invalid")continue;
  for(const name of GAMMA_INPUTS){
   const f=fields[name],x=row[GAMMA_INPUT_SLOT[name]];
   if(x===null)f.nullOnWire++;
   else if(x===0){if(k==="legacy")f.legacyZero++;else f.explicitZero++;}
   else if(typeof x==="number"&&Number.isFinite(x))f.otherNumeric++;
   else f.invalidValue++;
  }
 }
 const transport=wireRows.invalid?"invalid-or-unknown-shape":
   wireRows.v2===raw.rows.length&&wireRows.v2?"explicit-v2":
   wireRows.legacy===raw.rows.length&&wireRows.legacy?"legacy-only":raw.rows.length?"mixed-or-patched":"empty";
 let issue:IncompleteChain["issue"]|null=null;
 try{confirmGamma(raw,asset,checked);}catch(error){if(!(error instanceof IncompleteChain))throw error;issue=error.issue;}
 const verdict=transport==="legacy-only"?(source==="approved-loopback-gateway"?"wire-v2-ignored":"legacy-only-response"):
   transport!=="explicit-v2"?"unconfirmed-v2-provenance":issue==="fields"||issue==="legacy"?"v2-source-fields-incomplete":
     issue==="time"?"v2-freshness-incomplete":issue?"v2-snapshot-incomplete":"eligible";
 // A fresh portion is meaningful only if the existing validator verified the
 // population first. Failure on another expiry never yields a whole-chain exposure.
 const universeConfirmed=issue===null||issue==="time"||issue==="fields"||issue==="legacy";
 const expiries=e.expiries.map(g=>({expiry:g.label,contracts:g.rows,fresh:g.fresh,allRequiredInputs:g.complete,
   eligibleAtThisRead:universeConfirmed&&e.ageVerified&&g.rows>0&&g.rows===g.complete&&g.rows===g.fresh}));
 return {source,asset,requestedWire:source==="approved-loopback-gateway"?2:null,
  checkedAt:quoteTimeUtc(checked),chainAt:quoteTimeUtc(raw.lastUpdate),version:e.version,wire:transport,verdict,
  wholeChainPassesDeskValidator:issue===null,eligibleForLiveCanary:source==="approved-loopback-gateway"&&verdict==="eligible",
  deskIssue:issue,rawRows:raw.rows.length,wireRows,countersFromRawTuplesNotUniqueActiveContracts:fields,
  active:{expected:e.expected,received:e.received,fresh:e.fresh,completeInputs:e.eligible,state:e.state,staleThresholdSeconds:e.ttl,
    snapshotWithinFreshnessWindow:e.ageVerified,fields:e.fields},
  expiries,completeExpiryCount:expiries.filter(x=>x.eligibleAtThisRead).length};
}
