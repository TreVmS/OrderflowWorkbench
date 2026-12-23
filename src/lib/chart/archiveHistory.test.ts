import {describe,expect,it,vi} from "vitest";
import {archivePage,archiveStep,DAY,initialArchive,mergeArchive} from "./archiveHistory";
import type {Bar} from "@/lib/api/types";
const H=DAY/24,base=Date.UTC(2019,0,1),signal=new AbortController().signal;
const bar=(t:number,c:number|null=2)=>({ts_open:new Date(t).toISOString(),close:c}) as Bar;
describe("historical navigation uses source evidence, not display limits",()=>{
 it.each(["1h","4h","1d"])("loads sparse %s history without quitting at an empty month or rendering daily probe values",async(tf)=>{
   const step=archiveStep(tf)!;
   const source=[bar(base),bar(base+step,null),bar(base+222*DAY),bar(base+400*DAY)];
   const windows:string[]=[];let s=initialArchive(base+405*DAY,base),out:Bar[]=[];
   while(s.cursor>=s.floor){
    const last=s.cursor;
    const r=await archivePage(s,step,Math.max(1,30*DAY/step),{
     page:async(end,count)=>{windows.push(end+"-"+count);const first=Math.floor(end/step)*step-(count-1)*step;return source.filter(b=>Date.parse(b.ts_open)>=first&&Date.parse(b.ts_open)<=end);},
     lastDay:async(start,end)=>{expect(end-start).toBeLessThanOrEqual(93*DAY);return source.filter(r=>Date.parse(r.ts_open)>=start&&Date.parse(r.ts_open)<=end).map(b=>Math.floor(Date.parse(b.ts_open)/DAY)*DAY).at(-1)??null;},
    },signal);
    s=r.progress;expect(s.cursor).toBeLessThan(last);out=mergeArchive(out,r.rows);
   }
   expect(out).toEqual(source);expect(windows).toHaveLength(new Set(windows).size);
 });
 it("keeps all 21,600 returned rows, preserves partial slots, and replaces only duplicate times",async()=>{
   const all=Array.from({length:21600},(_,i)=>bar(base+i*H,i%99===0?null:i));
   let s=initialArchive(base+21600*H-1,base),rows:Bar[]=[];
   while(s.cursor>=s.floor){
     const {progress,rows:r}=await archivePage(s,H,720,{page:async(end,count)=>{
       const i=Math.floor((end-base)/H);return all.slice(i-count+1,i+1);
     }},signal);s=progress;rows=mergeArchive(rows,r);
   }
   expect(rows).toEqual(all);
   expect(mergeArchive(rows,[bar(base+H,42)])).toHaveLength(21600);
   expect(mergeArchive(rows,[bar(base+H,42)])[1].close).toBe(42);
 });
 it("aborts pending old-scope pages and rejects non-progressing/mis-scoped rows",async()=>{
   const ac=new AbortController();let finish!:()=>void;
   const read=vi.fn((_end:number,_limit:number,sig:AbortSignal)=>new Promise<Bar[]>(ok=>{expect(sig).toBe(ac.signal);finish=()=>ok([bar(base)])}));
   const run=archivePage(initialArchive(base+H-1,base),H,1,{page:read},ac.signal);ac.abort();finish();
   await expect(run).rejects.toMatchObject({name:"AbortError"});
   await expect(archivePage(initialArchive(base+H-1,base),H,1,{page:async()=>[bar(base+H)]},signal)).rejects.toThrow("outside");
 });
});
