import {describe,it,expect} from "vitest";
import {tapeAnchor,tapePage,TAPE_PAGE_SIZE} from "./tapePages";
const sample=(n:number,sym="C")=>({sym,id:"id"+n,ts:n});
describe("local option execution paging",()=>{
 it("exposes row 301 and the last of up to 6000 loaded prints while rendering at most 300",()=>{
  const vals=Array.from({length:6000},(_,i)=>sample(6000-i));const seen=[];
  let page=tapePage(vals,null);
  for(;;){expect(page.rows.length).toBeLessThanOrEqual(TAPE_PAGE_SIZE);seen.push(...page.rows.map(r=>r.id));
    if(!page.hasOlder)break;page=tapePage(vals,page.older);}
  expect(seen).toEqual(vals.map(r=>r.id));expect(new Set(seen).size).toBe(6000);expect(page.end).toBe(6000);
 });
 it("holds the first print while newer events are inserted or the same ID occurs on another contract",()=>{
  const vals=Array.from({length:12},(_,i)=>sample(12-i));
  const anchor=tapePage(vals,null,3).older!;
  const extended=[sample(13),{...anchor,sym:"P"},...vals];
  const held=tapePage(extended,anchor,3);
  expect(held.start).toBe(5);expect(held.rows[0]).toEqual(sample(9));expect(held.anchorLost).toBe(false);
  expect(tapePage(extended,held.newer,3).rows[0]).toEqual(sample(12));
  expect(tapePage(extended,null,3).rows[0]).toEqual(sample(13));
 });
 it("declares anchor eviction, selects a nearby time, handles a short tail and the empty set",()=>{
  const vals=[sample(8),sample(6),sample(5),sample(2)];
  const lost=tapePage(vals,tapeAnchor(sample(7)),2);
  expect(lost.anchorLost).toBe(true);expect(lost.rows.map(r=>r.ts)).toEqual([6,5]);
  const before=tapePage(vals,tapeAnchor(sample(1)),2);expect(before.rows.map(r=>r.ts)).toEqual([5,2]);
  const tail=tapePage(vals,tapeAnchor(sample(2)),2);expect(tail.rows.map(t=>t.ts)).toEqual([2]);expect(tail.hasOlder).toBe(false);
  expect(tapePage([],null)).toMatchObject({start:0,end:0,rows:[],hasOlder:false,hasNewer:false});
 });
});
