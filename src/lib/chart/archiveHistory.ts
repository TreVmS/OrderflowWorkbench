import type {Bar} from "@/lib/api/types";

export const DAY=86_400_000;
// All native venues supported here are crypto venues. Jan 1 predates the first
// Bitcoin block: an outer search bound, never a listing date or evidence of
// the first traded candle. Metadata from the chosen series is preferable.
export const PRE_CRYPTO_UTC=Date.UTC(2009,0,1);
const STEP:Record<string,number>={"1h":3_600_000,"4h":14_400_000,"1d":DAY};
export function archiveStep(tf:string){return STEP[tf.toLowerCase()]??null;}

export type HistoryRead={start:number;end:number};
export type ArchiveProgress={cursor:number;afterEmpty:boolean;floor:number;resolvedFloor:boolean;scanned:HistoryRead|null};
type Reader={
 page:(end:number,limit:number,signal:AbortSignal)=>Promise<Bar[]>;
 lastDay?: (start:number,end:number,signal:AbortSignal)=>Promise<number|null>;
};
export const initialArchive=(cursor:number,floor=PRE_CRYPTO_UTC):ArchiveProgress=>
 ({cursor,afterEmpty:false,floor,resolvedFloor:false,scanned:null});
const at=(r:Bar)=>Date.parse(r.ts_open);

/** Sorted merge; a row at an already seen timestamp is a revision, not another
 * candle. Never fill gaps or discard an older non-overlapping row on a refresh. */
export function mergeArchive(a:Bar[],b:Bar[]):Bar[]{
 if(!a.length)return b;if(!b.length)return a;
 if(at(a[a.length-1])<at(b[0]))return [...a,...b];
 if(at(b[b.length-1])<at(a[0]))return [...b,...a];
 const out:Bar[]=[];let i=0,j=0;
 while(i<a.length&&j<b.length){const left=at(a[i]),right=at(b[j]);
   if(left===right){out.push(b[j++]);i++;}else if(left<right)out.push(a[i++]);else out.push(b[j++]);}
 return out.concat(a.slice(i),b.slice(j));
}
export async function archivePage(s:ArchiveProgress,step:number,size:number,r:Reader,signal:AbortSignal){
 signal.throwIfAborted();if(s.cursor<s.floor)return {progress:s,rows:[] as Bar[],done:true};
 let end=s.cursor;
 if(s.afterEmpty&&r.lastDay){
   // Both routes read the same native 5m store. The last UTC day with any
   // source rows is a navigation hint ONLY. Never import that day as a chart bar.
   const start=Math.max(s.floor,Math.floor(end/DAY)*DAY-91*DAY);
   const fromDay=Math.floor(start/DAY)*DAY;
   const hit=await r.lastDay(fromDay,end,signal);signal.throwIfAborted();
   if(hit===null){const next={...s,cursor:start-1,scanned:{start,end}};return {progress:next,rows:[] as Bar[],done:next.cursor<s.floor};}
   if(!Number.isFinite(hit)||hit<fromDay||hit>end||hit%DAY!==0)throw Error("Non-progressing day evidence");
   end=Math.min(end,hit+DAY-1);
 }
 const rawStart=Math.floor(end/step)*step-(size-1)*step;
 const start=Math.max(Math.floor(s.floor/step)*step,rawStart);
 const count=Math.floor((Math.floor(end/step)*step-start)/step)+1;
 const data=await r.page(end,count,signal);signal.throwIfAborted();
 const uniq=new Map<number,Bar>();
 for(const row of data){const t=at(row);if(!Number.isFinite(t)||t<start||t>end)throw Error("Candle outside requested window");uniq.set(t,row);}
 const rows=[...uniq].sort((a,b)=>a[0]-b[0]).map(e=>e[1]);
 const progress={...s,cursor:start-1,afterEmpty:rows.length===0,scanned:{start,end}};
 return {progress,rows,done:progress.cursor<s.floor};
}

export function delayAbortable(ms:number,signal:AbortSignal){
 return new Promise<void>((ok,fail)=>{
   if(signal.aborted){fail(signal.reason);return;}
   const abort=()=>{clearTimeout(id);fail(signal.reason);};
   const id=setTimeout(()=>{signal.removeEventListener("abort",abort);ok();},ms);
   signal.addEventListener("abort",abort,{once:true});
 });
}
