import {expect,it} from 'vitest';
import {olderHistoryPages,mergeHistoryBars} from './historyPages';
import type {WireBar} from './wire';
it('covers the exact remaining 14-day interval with recent-first bounded requests',()=>{
 const end=1792123200000,pages=olderHistoryPages(end,20160,1200);expect(pages[0]).toEqual({to:end-1200*60000,minutes:1440});expect(pages.every(p=>p.minutes<=1440)).toBe(true);expect(pages.reduce((n,p)=>n+p.minutes,1200)).toBe(20160);
 for(let i=1;i<pages.length;i++)expect(pages[i].to).toBe(pages[i-1].to-pages[i-1].minutes*60000);
 const last=pages.at(-1)!;expect(last.to-last.minutes*60000).toBe(end-20160*60000);expect(olderHistoryPages(end,360,360)).toEqual([]);
});
it('preserves the latest copy of an overlapping minute without adding its volume twice',()=>{
 const bar=(at:number,venue:number,volume:number):WireBar=>[at,venue,100,101,99,100,volume,2,3];
 const a=bar(200,0,5),b=bar(200,0,4),c=bar(100,0,3),d=bar(200,1,7);
 expect(mergeHistoryBars([a],[b,c,d])).toEqual([c,a,d]);expect(a[6]).toBe(5);
});
