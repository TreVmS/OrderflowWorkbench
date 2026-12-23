import {buildProfiles,nakedPocs,sessionOverlay,type ProfileBar} from "./sessionProfile";
import type {Bar} from "@/lib/api/types";
export const SLOT=300_000,DAY=86_400_000,WEEK=7*DAY,MAX_PROFILE_DAYS=60;
export type ProfileCandle=Pick<Bar,"ts_open"|"high"|"low"|"close"|"volume"|"coverage">;
export type WeekRead={week:number;bars:ProfileCandle[]};
export type CalendarRead={start:number;end:number;weeks:number[];wide:boolean};
const day=(v:number)=>Math.floor(v/DAY)*DAY;
/** UTC calendar, not N candles. All sessions that touch the viewport are read
 * from the start of their UTC day. Weekly page IDs stay stable during a pan. */
export function calendarRead(from:number,to:number,now:number):CalendarRead{
 const closed=Math.floor(now/SLOT)*SLOT;
 if(![from,to,now].every(Number.isFinite)||to<=from)return {start:0,end:0,weeks:[],wide:false};
 const start=day(from),end=Math.min(closed,Math.ceil(to/DAY)*DAY);
 const wide=to-from>MAX_PROFILE_DAYS*DAY;
 const weeks=[];if(!wide&&end>start)for(let w=Math.floor(start/WEEK)*WEEK;w<end;w+=WEEK)weeks.push(w);
 return {start,end,weeks,wide};
}
/** A closed time slot with genuine zero volume still proves an observed price
 * range, but a missing base bar or contradictory duplicate cannot prove a POC
 * or an absence of retests. Never use a still-forming 5m bar as a full slot. */
export function validSessionBars(rows:ProfileCandle[],from:number,to:number):ProfileBar[]{
 const byTime=new Map<number,ProfileBar|null>();
 for(const b of rows){
   const at=Date.parse(b.ts_open);
   if(!Number.isSafeInteger(at)||at%SLOT!==0||at<from||at>=to)continue;
   const {high,low,close,volume}=b;
   if(b.coverage?.state!=="full-count"||high==null||low==null||close==null||volume==null||
       ![high,low,close,volume].every(Number.isFinite)||low<=0||high<close||close<low||volume<0){byTime.set(at,null);continue;}
   const prior=byTime.get(at);
   if(prior===null||prior&&[prior.high-high,prior.low-low,prior.close-close,prior.volume-volume].some(v=>v!==0)){byTime.set(at,null);continue;}
   byTime.set(at,{at,high,low,close,volume});
 }
 return Array.from(byTime.values()).filter((v):v is ProfileBar=>v!==null).sort((a,b)=>a.at-b.at);
}
type WeekAnalysis={cut:number;bars:ProfileBar[];observed:Set<number>;profiles:ReturnType<typeof buildProfiles>};
const prepared=new WeakMap<WeekRead,WeekAnalysis>();
function prepare(page:WeekRead,lastClosed:number){
 const cut=Math.min(page.week+WEEK,lastClosed),prior=prepared.get(page);
 if(prior?.cut===cut)return prior;
 const bars=validSessionBars(page.bars,page.week,cut),observed=new Set(bars.map(b=>b.at));
 // A stable week produces the same price grid when neighboring pages arrive.
 const profiles=buildProfiles(bars,cut).filter(s=>{
   for(let t=s.start;t<Math.min(s.end,cut);t+=SLOT)if(!observed.has(t))return false;
   return s.start<cut;
 });
 const result={cut,bars,observed,profiles};prepared.set(page,result);return result;
}
export function sessionForWindow(pages:WeekRead[],plan:CalendarRead,now:number,ru:boolean){
 const lastClosed=Math.floor(now/SLOT)*SLOT;
 const indexed=new Map(pages.map(p=>[p.week,prepare(p,lastClosed)]));
 const batches=[...indexed.values()],profiles=batches.flatMap(p=>p.profiles)
   .filter(s=>s.end>plan.start&&s.start<plan.end).sort((a,b)=>a.start-b.start);
 let knownFrom=lastClosed;
 // Older views have no evidence the price didn't touch again in the later,
 // off-screen archive. No retest scan is necessary for them.
 while(indexed.get(Math.floor((knownFrom-SLOT)/WEEK)*WEEK)?.observed.has(knownFrom-SLOT))knownFrom-=SLOT;
 const candidates=profiles.filter(s=>s.complete&&s.end>=knownFrom);
 const naked=candidates.length?nakedPocs(candidates,batches.flatMap(p=>p.bars).filter(b=>b.at>=knownFrom)):[];
 return {profiles,naked,...sessionOverlay(profiles,naked,{ru,sessions:profiles.length,now:lastClosed})};
}
