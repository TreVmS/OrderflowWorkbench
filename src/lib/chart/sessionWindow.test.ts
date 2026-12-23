import {describe,expect,it} from "vitest";
import {calendarRead,DAY,SLOT,WEEK,sessionForWindow,validSessionBars,type ProfileCandle} from "./sessionWindow";
const start=Math.floor(Date.UTC(2023,1,13)/WEEK)*WEEK;
const make=(at:number):ProfileCandle=>({ts_open:new Date(at).toISOString(),high:101,low:99,close:100,volume:2,coverage:{source:"venue",baseTimeframe:"5m",actualBaseBars:1,expectedBaseBars:1,method:"copy_5m",state:"full-count",reportedSymbol:"BTCUSDT"}});
describe("viewport session history",()=>{
 it("a pan four years from today fetches those UTC weeks, never latest-only",()=>{
   const p=calendarRead(start+4*DAY+12*3600e3,start+10*DAY,Date.UTC(2026,11,21));
   expect(p.weeks).toEqual([start,start+WEEK]);expect(p.start).toBe(start+4*DAY);expect(p.end).toBe(start+10*DAY);
   expect(calendarRead(start,start+100*DAY,Date.now())).toMatchObject({wide:true,weeks:[]});
 });
 it("filters partial, conflicting, stale future bars without turning gaps into a price",()=>{
  const values=Array.from({length:6},(_,i)=>make(start+i*SLOT));values[1].coverage!.state="forming";values[2].volume=0;
  expect(validSessionBars([...values,{...values[0]}, {...values[4],close:100.3}],start,start+5*SLOT).map(v=>[v.at,v.volume]))
   .toEqual([[start,2],[start+2*SLOT,0],[start+3*SLOT,2]]);
 });
 it("draws the complete past sessions intersecting the screen, including >30, and never claims naked through unchecked years",()=>{
  const pages=Array.from({length:2},(_,i)=>({week:start+i*WEEK,bars:Array.from({length:WEEK/SLOT},(_,j)=>make(start+i*WEEK+j*SLOT))}));
  const now=Date.UTC(2026,11,21),plan=calendarRead(start,start+14*DAY,now),s=sessionForWindow(pages,plan,now,false);
  expect(s.profiles).toHaveLength(42);expect(s.bands).toHaveLength(42);expect(s.naked).toEqual([]);
  const changed=[{...pages[0],bars:pages[0].bars.filter((_,i)=>i!==13)},pages[1]];const missing=sessionForWindow(changed,plan,now,false);
  expect(missing.profiles).toHaveLength(41);expect(missing.profiles[0].id).toBe("europe");
 });
});
