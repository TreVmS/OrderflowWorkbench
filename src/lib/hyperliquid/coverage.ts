import type {HlHistoryRow,HlLiquidation,HlPositioning,HlTopPosition} from "./types";

const positive=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>0;
const addr=/^0x[0-9a-f]{40}$/i;
export const publicAddress=(raw:string)=>addr.test(raw.trim())?raw.trim().toLowerCase():null;

export const RISK_BANDS = [
  {id:"to3",end:.03,label:"≤3%"},{id:"to10",end:.10,label:">3–10%"},
  {id:"to25",end:.25,label:">10–25%"},{id:"over25",end:Infinity,label:">25%"}
] as const;
export type RiskBand = {id:typeof RISK_BANDS[number]["id"];count:number;usd:number};

export function risk(read:HlPositioning|undefined,coin:string,now:number,side:HlTopPosition["side"]){
  const source=read?.source,latest=read?.latest,expected=latest?.[side+"_accounts" as "short_accounts"|"long_accounts"];
  const asOf=Date.parse(read?.as_of??"");
  const state=(issue:"missing"|"stale"|"mark"|"covered"|"partial",covered=0,value:number|null=null,wide:number|null=null,
    tightCount=0,wideCount=0,nearest:{distance:number;price:number}|null=null,bands:RiskBand[]|null=null)=>
    ({issue,covered,expected,value,wide,tightCount,wideCount,nearest,bands});
  if(!latest||!source||!Array.isArray(read?.top_positions)||read.coin!==coin||latest.coin!==coin||source.coverage!=="tracked_addresses"||
    !Number.isFinite(asOf)||!Number.isSafeInteger(expected)||expected==null||expected<0||!positive(source.round_seconds))return state("missing");
  if(now-asOf>source.round_seconds*3000||asOf>now+30000)return state("stale");
  const mark=latest.mark_px;
  if(!positive(mark))return state("mark");
  const unique=new Map<string,HlTopPosition|null>();
  let ambiguous=false;
  for(const p of read.top_positions){
    const key=typeof p?.address==="string"&&publicAddress(p.address);
    if(!key){ambiguous=true;continue;}
    const prev=unique.get(key);
    if(prev===undefined){unique.set(key,p);continue;}
    if(!prev||prev.side!==p.side||prev.size!==p.size||prev.liquidation_px!==p.liquidation_px||prev.notional!==p.notional){
      unique.set(key,null);ambiguous=true;
    }
  }
  const groups:RiskBand[]=RISK_BANDS.map(({id})=>({id,count:0,usd:0}));
  let covered=0,tight=0,wide=0,tightCount=0,wideCount=0;
  let nearest:{distance:number;price:number}|null=null;
  for(const p of unique.values()){
    if(!p||p.side!==side)continue;
    const liq=p.liquidation_px;
    if(!positive(liq)||!positive(p.size)||!positive(p.notional))continue;
    const usd=p.size*mark,distance=(side==="long"?mark-liq:liq-mark)/mark;
    if(!Number.isFinite(usd)||Math.abs(usd-p.notional)>Math.max(.01,usd*1e-7)||distance<0)continue;
    covered++;
    const group=groups[RISK_BANDS.findIndex(b=>distance<=b.end+1e-12)];
    group.count++;group.usd+=usd;
    if(!nearest||distance<nearest.distance)nearest={distance,price:liq};
    if(distance<=.03+1e-12){tight+=usd;tightCount++;}
    if(distance<=.10+1e-12){wide+=usd;wideCount++;}
  }
  const full=covered===expected&&!ambiguous&&source.accounts_polled===source.accounts_tracked&&source.accounts_tracked>0;
  if(covered>expected||![tight,wide,groups.reduce((n,g)=>n+g.usd,0)].every(Number.isFinite))return state("missing");
  return state(full?"covered":"partial",covered,tight||full?tight:null,wide||full?wide:null,tightCount,wideCount,nearest,covered?groups:null);
}

/** Feed supplies confirmed liquidation fills of tracked accounts on suspicion.
 * The public tape has no completeness guarantee or trade id. Exact repeats
 * contribute once to this lower bound. Never reconstruct ordinary executions. */
export function confirmed(rows:HlLiquidation[]|undefined,coin:string,now:number){
  const ids=new Set<string>(),items:HlLiquidation[]=[];
  let total=0,count=0,last:number|null=null;
  for(const e of rows??[]){
    const t=e.ts*1000;
    if(e.coin!==coin||!publicAddress(e.address)||!positive(t)||t>now||!positive(e.px)||!positive(e.size)||
      !positive(e.notional)||!["long","short"].includes(e.position_side))continue;
    const id=[e.address.toLowerCase(),e.ts,e.position_side,e.size,e.px,e.hash].join(":");
    if(ids.has(id))continue;
    ids.add(id);items.push(e);
    last=Math.max(last??0,t);
    if(t>now-86400000){total+=e.notional;count++;}
  }
  return {total:total>0&&Number.isFinite(total)?total:null,count,last,items,available:rows!=null};
}

/** Signed position change times mark by poll. A 5m timestamp is a bucket
 * start. Report the number of observed buckets alongside the net value. */
export function positionDelta(read:HlPositioning|undefined,coin:string,now:number,hours:1|24){
  const expected=hours*12,step=300;
  const src=read?.source;
  const stamp=Date.parse(read?.as_of??"");
  const end=Math.floor(now/300000)*step;
  const missing={value:null,observed:0,expected,partial:true};
  if(!read||!src||read.coin!==coin||read.range!=="24h"||!Number.isFinite(stamp)||
    stamp>now+30000||now-stamp>src.round_seconds*3000)return missing;
  const cols=read.history_columns;
  const i=cols.indexOf("ts"),j=cols.indexOf("net_change"),k=cols.indexOf("mark_px");
  if(i<0||j<0||k<0)return missing;
  const seen=new Map<number,number|null>();
  for(const r of read.history){
    const t=r[i],x=r[j];
    if(t==null||t%step||t<=end-hours*3600||t>end||x==null||!Number.isFinite(x)||!positive(r[k]))continue;
    seen.set(t,seen.has(t)&&seen.get(t)!==x?null:x);
  }
  let sum=0,observed=0;
  for(const x of seen.values())if(x!==null){sum+=x;observed++;}
  const partial=observed!==expected||src.accounts_polled!==src.accounts_tracked;
  return {value:observed>0&&Number.isFinite(sum)&&(sum!==0||!partial)?sum:null,observed,expected,partial};
}

/** Historical aggregates don't include the number of known liquidation
 * prices. Leave zero-risk bins blank. Break cumulative lines across holes. */
export function historyForChart(read:HlPositioning|undefined){
  if(!read)return [];
  const cols=read.history_columns,i=cols.indexOf("ts"),a=cols.indexOf("at_risk_long_3"),b=cols.indexOf("at_risk_short_3");
  const step=read.range==="24h"||read.range==="7d"?300:3600;
  const out:HlHistoryRow[]=[];
  let prev=0;
  for(const row of read.history){
    const t=row[i];
    if(t==null||!Number.isFinite(t))continue;
    if(prev&&t-prev>step){
      const gap=Array(cols.length).fill(null);gap[i]=prev+step;out.push(gap);
    }
    const r=[...row];if(a>=0&&r[a]===0)r[a]=null;if(b>=0&&r[b]===0)r[b]=null;
    out.push(r);prev=t;
  }
  return out;
}

export type AddressRow={address:string;last_polled:string|null;positions:number};
type Position={coin:string;size:number|null;saved_at:string;mark_at:string|null;mark:number|null;entry_px:number|null;liquidation_px:number|null};
export type PublicProfile={
  address:string;read_at:string;polled_at:string|null;state:"visible"|"partial"|"stale"|"empty"|"untracked"|"missing";positions:Position[];
  history:{type:"liquidation_fills_only";count:number;page:number;per_page:number;complete:false;
    coverage:{coin:string;first:string;last:string;n:number}[];
    items:{id:string;ts:string;coin:string;side:string;size:number|null;px:number|null;notional:number|null}[]};
};
const POSITION_FRESH_MS=30*60_000;
export function visibleBalance(p:Pick<PublicProfile,"state"|"positions"|"polled_at"|"read_at">){
  const read=Date.parse(p.read_at),recent=(v:string|null)=>{const age=read-Date.parse(v??"");return Number.isFinite(age)&&age>=0&&age<=POSITION_FRESH_MS;};
  const supported=["visible","partial","empty"].includes(p.state)&&recent(p.polled_at);
  let long=0,short=0,covered=0;
  const rows=p.positions.map(r=>{
    // Today's mark times yesterday's position does not establish a current exposure.
    const value=supported&&recent(r.saved_at)&&recent(r.mark_at)&&positive(r.mark)&&r.size!=null&&Number.isFinite(r.size)&&r.size!==0?r.mark*r.size:null;
    if(value===null||!Number.isFinite(value))return {...r,usd:null};
    if(value>0)long+=value;else short-=value;
    covered++;return {...r,usd:value};
  }).sort((a,b)=>Math.abs(b.usd??0)-Math.abs(a.usd??0));
  const gross=long+short,complete=supported&&(p.state==="empty"?rows.length===0:p.state==="visible"&&rows.length>0&&covered===rows.length&&new Set(rows.map(r=>Date.parse(r.mark_at??""))).size===1);
  if(!Number.isFinite(gross)||!covered&&!(p.state==="empty"&&complete))return {rows,balance:null};
  return {rows,balance:{long,short,net:long-short,longShare:gross?long/gross:null,shortShare:gross?short/gross:null,covered,complete}};
}
