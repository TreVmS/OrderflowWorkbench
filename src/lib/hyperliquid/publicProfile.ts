import {publicAddress,type PublicProfile} from "./coverage";
type Row=Record<string,unknown>;
const obj=(x:unknown):x is Row=>!!x&&typeof x==="object"&&!Array.isArray(x);
const text=(x:unknown):x is string=>typeof x==="string"&&x.length>0;
const ts=(x:unknown)=>text(x)&&/(?:Z|[+-]\d\d:\d\d)$/i.test(x)&&Number.isFinite(Date.parse(x))?Date.parse(x):NaN;
const int=(x:unknown)=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
const numberOrNull=(x:unknown)=>x===null||typeof x==="number"&&Number.isFinite(x);
const timeOrNull=(x:unknown)=>x===null||Number.isFinite(ts(x));
const stamp=(x:unknown)=>Number.isFinite(ts(x));
const states=new Set(["visible","partial","stale","missing","untracked","empty"]);
const fail=()=>{throw Error("Inconsistent public address profile");};
type Filter={address:string;coin:string;from?:string;to?:string;page:number};

/** The SQL source scopes positions and liquidation fills to the public address.
 * Check that returned scope, filter, coverage and clock are all usable before
 * rendering: a malformed/stale page is not an empty or zero-valued account. */
export function readPublicProfile(raw:unknown,{address,coin,from,to,page}:Filter):PublicProfile{
 if(!obj(raw)||!text(raw.address)||raw.address!==address||publicAddress(raw.address)!==address||!text(raw.state)||!states.has(raw.state)||
    !stamp(raw.read_at)||!timeOrNull(raw.polled_at)||!Array.isArray(raw.positions)||raw.positions.length>500||!obj(raw.history))return fail();
 const h=raw.history;
 if(h.type!=="liquidation_fills_only"||h.complete!==false||h.page!==page||!int(page)||page<1||!int(h.count)||!int(h.per_page)||Number(h.per_page)<1||
    !Array.isArray(h.coverage)||!Array.isArray(h.items))return fail();
 const perPage=Number(h.per_page),remaining=Math.max(0,Number(h.count)-(page-1)*perPage);
 // Count and page rows are read in the very same database snapshot. A
 // short in-range page isn't evidence of an empty filter. An old page
 // beyond a newly shortened result set, however, really can be empty.
 if(h.items.length!==Math.min(perPage,remaining))return fail();
 const lo=from?Date.parse(from+"T00:00:00Z"):-Infinity,hi=to?Date.parse(to+"T00:00:00Z"):Infinity,when=ts(raw.read_at);
 if(!(lo<hi))return fail();
 const validAccount=(r:Row)=>r.address===undefined||r.address===address;
 const seen=new Set<string>();
 for(const p of raw.positions){
  if(!obj(p)||!validAccount(p)||!text(p.coin)||!stamp(p.saved_at)||!timeOrNull(p.mark_at)||!["size","mark","entry_px","liquidation_px"].every(k=>numberOrNull(p[k]))||seen.has(p.coin))return fail();
  seen.add(p.coin);
 }
 if(["empty","missing","untracked"].includes(raw.state)&&raw.positions.length)return fail();
 const coverage=new Map<string,{first:number;last:number}>();
 for(const r of h.coverage){
  if(!obj(r)||!text(r.coin)||!int(r.n)||!stamp(r.first)||!stamp(r.last)||ts(r.first)>ts(r.last)||ts(r.last)>when||!validAccount(r)||coverage.has(r.coin))return fail();
  coverage.set(r.coin,{first:ts(r.first),last:ts(r.last)});
 }
 const ids=new Set<string>();
 for(const r of h.items){
  if(!obj(r)||!validAccount(r)||!text(r.id)||!text(r.coin)||coin&&r.coin!==coin||!text(r.side)||!["long","short"].includes(r.side)||
     !["size","px","notional"].every(k=>numberOrNull(r[k]))||ids.has(r.id))return fail();
  const t=ts(r.ts),span=coverage.get(r.coin);
  // The range describes observed fills in this asset, not completeness of
  // its trade history. A returned fill still has to fit that observed range.
  if(!span||!Number.isFinite(t)||t<lo||t>=hi||t>when||t<span.first||t>span.last)return fail();
  ids.add(r.id);
 }
 return raw as unknown as PublicProfile;
}
