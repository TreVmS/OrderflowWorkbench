import {describe,expect,it} from "vitest";
import {SessionArchiveCache,archiveAccessRefused,type ArchiveLease} from "./archiveCache";

const series=(venue="bybit",symbol="BTCUSDT",tf="1h")=>JSON.stringify([venue,symbol,tf]);
const quote=(n:number,v:number)=>({rows:new Array<number>(n).fill(v),checkedAt:2300});
const capture=(cache:SessionArchiveCache<ReturnType<typeof quote>>,key=series()):ArchiveLease=>{
 const session=cache.getSession();
 if(!session)throw Error("No validated context");
 return {session,series:key,permission:cache.permission(key)};
};
describe("inactive chart archive navigation memory",()=>{
 it("a direct account switch or normal same-account sign-in gets a clean generation; old requests cannot repopulate it",async()=>{
   const cache=new SessionArchiveCache<ReturnType<typeof quote>>();
   expect(cache.getSession()).toBeNull();
   cache.setAccount("fixture-a");const a=capture(cache);
   cache.remember(a,quote(1,111));
   expect(cache.read(a)?.rows).toEqual([111]);
   const late=Promise.resolve().then(()=>cache.remember(a,quote(1,112)));
   cache.setAccount("fixture-b");const b=capture(cache);
   expect(a.session.signal.aborted).toBe(true);
   expect(cache.read(b)).toBeNull();
   cache.remember(b,quote(1,222));
   await late;cache.refuse(a);
   expect(cache.read(b)?.rows).toEqual([222]);
   cache.setAccount(null);expect(cache.getSession()).toBeNull();
   expect(b.session.signal.aborted).toBe(true);
   cache.setAccount("fixture-b");
   const reopened=capture(cache);cache.remember(b,quote(1,223));
   expect(reopened.session.id).not.toBe(b.session.id);
   expect(cache.read(reopened)).toBeNull();
 });

 it("keeps warm history only in the same permitted venue, symbol, timeframe and session",()=>{
   let now=1000;
   const cache=new SessionArchiveCache<ReturnType<typeof quote>>(()=>now);
   cache.setAccount("fixture-a");const a=capture(cache);
   cache.remember(a,quote(2,1));
   cache.setAccount("fixture-a"); // ordinary account sync or settings update
   expect(cache.getSession()).toBe(a.session);
   for(const k of [series("okx"),series("bybit","ETHUSDT"),series("bybit","BTCUSDT","4h")]){
     const b=capture(cache,k);expect(cache.read(b)).toBeNull();cache.remember(b,quote(1,2));
   }
   now+=599_999;expect(cache.read(capture(cache))?.rows).toEqual([1,1]);
   now+=1;expect(cache.read(a)).toBeNull();
 });

 it("invalidates only a refused source, refuses reuse/late writes and requires a genuinely new scan",()=>{
   const cache=new SessionArchiveCache<ReturnType<typeof quote>>();
   cache.setAccount("fixture-a");
   const a=capture(cache),b=capture(cache,series("okx"));
   cache.remember(a,quote(1,1));cache.remember(b,quote(1,2));
   cache.refuse(a);
   const rejected=capture(cache);
   expect(rejected.permission.refused).toBe(true);
   expect(cache.usable(a)).toBe(false);expect(cache.usable(rejected)).toBe(false);
   cache.remember(a,quote(1,999));cache.remember(rejected,quote(1,999));cache.retry(a);
   expect(cache.read(rejected)).toBeNull();expect(cache.read(b)?.rows).toEqual([2]);
   cache.retry(rejected);
   const renewed=capture(cache);expect(cache.usable(renewed)).toBe(true);
   expect(cache.read(renewed)).toBeNull();cache.remember(a,quote(1,999));expect(cache.read(renewed)).toBeNull();
   for(const status of [401,403])expect(archiveAccessRefused({status})).toBe(true);
   for(const status of [404,429,500,503])expect(archiveAccessRefused({status})).toBe(false);
 });

 it("caps inactive memory at four series or 150k rows; oversized active results are never trimmed or retained on departure",()=>{
   const cache=new SessionArchiveCache<ReturnType<typeof quote>>();cache.setAccount("fixture-a");
   const [a,b,c,d,e]=["A","B","C","D","E"].map(sym=>capture(cache,series("bybit",sym)));
   for(const s of [a,b,c,d,e])cache.remember(s,quote(1,111));
   expect(cache.read(a)).toBeNull();
   for(const s of [b,c,d,e])expect(cache.read(s)?.rows).toHaveLength(1);
   cache.remember(d,quote(99_995,2));cache.remember(e,quote(50_005,3));
   expect(cache.read(b)).toBeNull();expect(cache.read(c)).toBeNull();
   expect(cache.read(d)?.rows.length).toBe(99_995);expect(cache.read(e)?.rows.length).toBe(50_005);
   const active=quote(180_000,42);cache.remember(e,active);expect(cache.read(e)).toBeNull();
   expect(active.rows.length).toBe(180_000);expect(active.rows.at(-1)).toBe(42);
 });
});
