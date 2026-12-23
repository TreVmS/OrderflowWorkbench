import {describe,it,expect} from 'vitest';
import {levelPages,mergeLevelPage} from './levelPages';
import type {FootprintHistory} from './wire';
describe('progressive price levels',()=>{
 it('covers the requested range without a seam gap, newest first, with reusable half-hour pages',()=>{
  const to=Date.parse('2026-10-16T10:22:57Z'),pages=levelPages(to,720);
  expect(pages[0].to).toBe(to);expect(pages.at(-1)!.from).toBe(Date.parse('2026-10-15T22:22:00Z'));
  expect(pages.every((p,i)=>p.to-p.from<=1800000&&(!i||p.to===pages[i-1].from))).toBe(true);
  expect(pages.slice(1,-1).every(p=>p.from%1800000===0&&p.to%1800000===0)).toBe(true);
 });
 it('preserves earlier successful pages on retry and replaces overlapping volume rather than adding it',()=>{
  const page={symbol:'ETHUSDT',step:.2,from:0,to:1800000,cellsFrom:1800000,rows:[[0,2400,5,3,8,0]],ohlc:[],bars:[],liquidations:[]} as unknown as FootprintHistory;
  const a=mergeLevelPage(null,page,0,1800000),b=mergeLevelPage(a,{...page,rows:[[1800000,2401,7,2,9,0]]},1800000,3600000);
  const retry=mergeLevelPage(b,{...page,rows:[[0,2400,6,3,9,0],[7200000,9999,999,0,1,0]]},0,1800000);
  expect(retry.rows).toEqual([[0,2400,6,3,9,0],[1800000,2401,7,2,9,0]]);
 });
});
