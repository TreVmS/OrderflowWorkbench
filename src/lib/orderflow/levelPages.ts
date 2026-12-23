import type {FootprintHistory} from './wire';
const MINUTE=60_000, PAGE=30*MINUTE;
/** Stable boundaries share cached pages across users; newest observations arrive first. */
export function levelPages(to:number,minutes:number){
 const from=Math.floor((to-minutes*MINUTE)/MINUTE)*MINUTE,pages:{from:number;to:number;minutes:number}[]=[];
 for(let end=to;end>from;){const start=Math.max(from,Math.floor((end-1)/PAGE)*PAGE);pages.push({from:start,to:end,minutes:(end-start)/MINUTE});end=start;}
 return pages;
}
/** Install observations, never add the same minute/price/venue volume a second time. */
export function mergeLevelPage(previous:FootprintHistory|null,page:FootprintHistory,from:number,to:number):FootprintHistory{
 if(previous&&(previous.symbol!==page.symbol||previous.step!==page.step))throw new Error('Incompatible level page');
 const rows=new Map((previous?.rows??[]).map(row=>[row[0]+'|'+row[1]+'|'+row[5],row]));
 if(page.levelsReadComplete!==false)for(const [key,row]of rows)if(row[0]>=from&&row[0]<to)rows.delete(key);
 for(const row of page.rows)if(row[0]>=from&&row[0]<to)rows.set(row[0]+'|'+row[1]+'|'+row[5],row);
 const ohlc=new Map((previous?.ohlc??[]).map(row=>[row[0]+'|'+row[1],row]));
 for(const row of page.ohlc)if(row[0]>=from&&row[0]<to)ohlc.set(row[0]+'|'+row[1],row);
 return {...(previous??page),rows:[...rows.values()].sort((a,b)=>a[0]-b[0]||a[5]-b[5]||a[1]-b[1]),ohlc:[...ohlc.values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),from:Math.min(previous?.from??from,from),to:Math.max(previous?.to??to,to),cellsFrom:Math.min(previous?.cellsFrom??page.cellsFrom,page.cellsFrom)};
}
