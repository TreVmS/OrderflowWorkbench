import type {WireBar} from './wire';

/** Recent-to-old windows allow each completed day to appear without waiting for the rest. */
export function olderHistoryPages(cutoff:number,totalMinutes:number,initialMinutes:number){
 const pages:{to:number;minutes:number}[]=[];
 for(let covered=Math.min(initialMinutes,totalMinutes);covered<totalMinutes;){const minutes=Math.min(1440,totalMinutes-covered);pages.push({to:cutoff-covered*60000,minutes});covered+=minutes;}
 return pages;
}
/** Inclusive API boundaries must never double a venue's candle volume. */
export function mergeHistoryBars(current:WireBar[],older:WireBar[]):WireBar[]{
 const rows=new Map<string,WireBar>();for(const row of older)rows.set(row[0]+'|'+row[1],row);for(const row of current)rows.set(row[0]+'|'+row[1],row);
 return [...rows.values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
}
