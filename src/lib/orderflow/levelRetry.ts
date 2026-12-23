import type {FootprintHistory} from './wire';

const MINUTE=60_000;
export type LevelRange={from:number;to:number};
export type LevelRetryPolicy={
 /** Attempts per range, the first one included. */
 maxAttempts:number;
 baseDelayMs:number;
 maxDelayMs:number;
 /** A range this short is retried as is, never split further. */
 minSplitMs:number;
 /** Longest wait honoured from Retry-After; a broken header must not freeze the queue. */
 maxRetryAfterMs:number;
};
export const LEVEL_RETRY_POLICY:LevelRetryPolicy={maxAttempts:6,baseDelayMs:1000,maxDelayMs:30_000,minSplitMs:5*MINUTE,maxRetryAfterMs:120_000};

/** A failed page request; status 0 is a network error or a timeout. */
export class LevelFetchError extends Error{
 constructor(message:string,readonly status:number,readonly retryAfterMs:number|null=null){super(message);this.name='LevelFetchError';}
}

/** Retry-After is either delta-seconds or an HTTP date. */
export function parseRetryAfter(value:string|null,now=Date.now()):number|null{
 if(!value)return null;
 const seconds=Number(value.trim());
 if(value.trim()!==''&&Number.isFinite(seconds))return Math.max(0,seconds*1000);
 const at=Date.parse(value);
 return Number.isFinite(at)?Math.max(0,at-now):null;
}

/** Statuses after which the same request can succeed later. */
export function retryableStatus(status:number){return status===0||status===408||status===429||status===499||status>=500;}

/** Overload: wait for it, but splitting would only send more requests. */
function overloaded(status:number){return status===429||status===503;}
/** Slow aggregation: a shorter range is more likely to fit in the time budget. */
function tooSlow(status:number){return status===0||status===504||status===408||status===499;}

export function splitRange(range:LevelRange,minSplitMs:number):LevelRange[]{
 if(range.to-range.from<2*minSplitMs)return [range];
 const mid=Math.round((range.from+(range.to-range.from)/2)/MINUTE)*MINUTE;
 if(mid<=range.from||mid>=range.to)return [range];
 return [{from:mid,to:range.to},{from:range.from,to:mid}];
}

/** Ranges the server could not read inside one page, clipped to that page and widened to whole minutes. */
export function missingInPage(page:FootprintHistory,range:LevelRange):LevelRange[]{
 if(page.levelsReadComplete!==false)return [];
 const reported=page.levelFailedRanges?.length?page.levelFailedRanges:[[range.from,range.to] as [number,number]];
 const out:LevelRange[]=[];
 for(const [a,b] of [...reported].sort((x,y)=>x[0]-y[0])){
  const from=Math.max(range.from,Math.floor(a/MINUTE)*MINUTE),to=Math.min(range.to,Math.ceil(b/MINUTE)*MINUTE);
  if(to<=from)continue;
  const last=out.at(-1);
  if(last&&from<=last.to)last.to=Math.max(last.to,to);else out.push({from,to});
 }
 return out.reverse();
}

export function rangeMinutes(ranges:LevelRange[]){return Math.round(ranges.reduce((sum,r)=>sum+(r.to-r.from),0)/MINUTE);}

export type LevelRetryProgress={
 /** Ranges still queued, including those waiting for a retry. */
 pending:LevelRange[];
 /** Ranges that ran out of attempts or got a permanent error. */
 failed:LevelRange[];
 /** Earliest scheduled retry, or null when nothing waits. */
 retryAt:number|null;
 lastError:string|null;
};

type Task=LevelRange&{attempt:number;notBefore:number;seq:number};

/**
 * Loads price-level ranges one request at a time, newest first. A failed or
 * partially read range goes back to the queue with backoff; only the minutes
 * the server reported as missing are requested again. 429/503 pause the whole
 * queue for Retry-After, a timeout splits the range in two.
 */
export async function loadLevelRanges(ranges:LevelRange[],opts:{
 fetchPage:(range:LevelRange,signal:AbortSignal)=>Promise<FootprintHistory>;
 onPage:(page:FootprintHistory,range:LevelRange)=>void;
 onProgress?:(progress:LevelRetryProgress)=>void;
 signal:AbortSignal;
 policy?:Partial<LevelRetryPolicy>;
 sleep?:(ms:number,signal:AbortSignal)=>Promise<void>;
 now?:()=>number;
 random?:()=>number;
}):Promise<LevelRetryProgress>{
 const policy={...LEVEL_RETRY_POLICY,...opts.policy},now=opts.now??Date.now,random=opts.random??Math.random,wait=opts.sleep??abortableSleep;
 let seq=0,pausedUntil=0,lastError:string|null=null;
 const queue:Task[]=ranges.filter(r=>r.to>r.from).map(r=>({...r,attempt:0,notBefore:0,seq:seq++}));
 const failed:LevelRange[]=[];
 const progress=():LevelRetryProgress=>{
  const waiting=queue.filter(t=>t.attempt>0).map(t=>Math.max(t.notBefore,pausedUntil));
  return {pending:queue.map(({from,to})=>({from,to})),failed:[...failed],retryAt:waiting.length?Math.min(...waiting):null,lastError};
 };
 const backoff=(attempt:number)=>{const cap=Math.min(policy.maxDelayMs,policy.baseDelayMs*2**(attempt-1));return cap/2+random()*cap/2;};
 const requeue=(range:LevelRange,attempt:number,delay:number)=>{
  if(attempt>=policy.maxAttempts){failed.push({from:range.from,to:range.to});return;}
  queue.push({from:range.from,to:range.to,attempt,notBefore:now()+delay,seq:seq++});
 };
 opts.onProgress?.(progress());
 while(queue.length&&!opts.signal.aborted){
  // Earliest due first; among due tasks the newest minutes first.
  queue.sort((a,b)=>a.notBefore-b.notBefore||b.to-a.to||a.seq-b.seq);
  const at=now(),due=queue.filter(t=>t.notBefore<=at);
  const task=due.length?due.sort((a,b)=>b.to-a.to||a.seq-b.seq)[0]:queue[0];
  const delay=Math.max(task.notBefore,pausedUntil)-at;
  if(delay>0){try{await wait(delay,opts.signal);}catch{break;}continue;}
  queue.splice(queue.indexOf(task),1);
  const attempt=task.attempt+1;
  try{
   const page=await opts.fetchPage(task,opts.signal);
   if(opts.signal.aborted)break;
   opts.onPage(page,task);
   const missing=missingInPage(page,task);
   if(missing.length){
    lastError='partial page';
    const same=missing.length===1&&missing[0].from===task.from&&missing[0].to===task.to;
    // A repeated whole-page miss is treated like a slow read: halve it.
    const parts=same&&attempt>1?splitRange(task,policy.minSplitMs):missing;
    for(const part of parts)requeue(part,attempt,backoff(attempt));
   }
  }catch(err){
   if(opts.signal.aborted)break;
   const status=err instanceof LevelFetchError?err.status:0;
   lastError=err instanceof Error?err.message:String(err);
   if(!retryableStatus(status)){failed.push({from:task.from,to:task.to});opts.onProgress?.(progress());continue;}
   let delay=backoff(attempt);
   if(overloaded(status)){
    const hinted=err instanceof LevelFetchError&&err.retryAfterMs!=null?Math.min(policy.maxRetryAfterMs,err.retryAfterMs):null;
    if(hinted!=null)delay=Math.max(delay,hinted);
    pausedUntil=Math.max(pausedUntil,now()+delay);
   }
   const parts=tooSlow(status)?splitRange(task,policy.minSplitMs):[task];
   for(const part of parts)requeue(part,attempt,delay);
  }
  opts.onProgress?.(progress());
 }
 const result=progress();
 // An aborted load leaves its queue for the next run.
 return opts.signal.aborted?result:{...result,pending:[],retryAt:null};
}

function abortableSleep(ms:number,signal:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  if(signal.aborted){reject(signal.reason);return;}
  const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},ms);
  const stop=()=>{clearTimeout(timer);reject(signal.reason);};
  signal.addEventListener('abort',stop,{once:true});
 });
}

/** Reads one level page from the supplied transport, keeping the HTTP status for the retry policy. */
export async function fetchLevelPage(url:string,signal:AbortSignal,fetchImpl:typeof fetch,timeoutMs=25_000):Promise<FootprintHistory>{
 let res:Response;
 try{res=await fetchImpl(url,{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)])});}
 catch(err){throw new LevelFetchError(err instanceof Error?err.message:'request failed',0);}
 let text='';
 try{text=await res.text();}catch(err){throw new LevelFetchError(err instanceof Error?err.message:'body read failed',0);}
 let body:(FootprintHistory&{error?:string})|null=null;
 // Safari reports a bad JSON body as "The string did not match the expected pattern."
 if(text){try{body=JSON.parse(text);}catch{body=null;}}
 if(!res.ok||!body||typeof body!=='object'||body.error){
  const status=res.ok?502:res.status;
  throw new LevelFetchError(body?.error||(res.ok?'response was not JSON':`HTTP ${res.status}`),status,parseRetryAfter(res.headers.get('retry-after')));
 }
 return body;
}
