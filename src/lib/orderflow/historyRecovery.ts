import {mergeHistoryBars} from './historyPages';
import type {FootprintHistory,LiveReady,WireTrade} from './wire';

export function replayCounts(observed:WireTrade[]){const counts=new Map<string,number>();for(const row of observed){const key=row.join('|');counts.set(key,(counts.get(key)??0)+1);}return counts;}
/** Deduplicate only the explicitly announced transport replay, preserving multiplicity. */
export function unseenReplay(replay:WireTrade[],seen:Map<string,number>){return replay.filter(row=>{const key=row.join('|'),count=seen.get(key)??0;if(!count)return true;seen.set(key,count-1);return false;});}

/** Venue indices are part of every wire tuple. A changed layout needs a new engine. */
export function sameFlowLayout(a:LiveReady|null,b:LiveReady):boolean{
 return !!a&&a.symbol===b.symbol&&a.venues.length===b.venues.length&&a.venues.every((v,i)=>v.exchange===b.venues[i].exchange&&v.native===b.venues[i].native&&v.tickSize===b.venues[i].tickSize&&v.sizeMultiplier===b.venues[i].sizeMultiplier);
}

/** One catch-up after the current backfill, even when several ready/reseed events arrive. */
export class HistoryRecoveryQueue{
 private initial:Promise<void>=Promise.resolve();
 private pending:Promise<void>|null=null;
 bootstrap(task:Promise<void>){this.initial=task.catch(()=>{});}
 request(run:()=>Promise<void>):Promise<void>{
  if(this.pending)return this.pending;
  const task=this.initial.then(run);
  this.pending=task.finally(()=>{if(this.pending===settled)this.pending=null;});
  const settled=this.pending;
  return settled;
 }
}

/** Replace overlapping observations; never add a replayed minute's volume twice. */
export function mergeRecoveryHistory(previous:FootprintHistory,fresh:FootprintHistory):FootprintHistory{
 if(previous.symbol!==fresh.symbol||previous.step!==fresh.step)throw new Error('Incompatible recovery history');
 const merge=<T>(a:T[],b:T[],key:(row:T)=>string)=>{const rows=new Map(a.map(row=>[key(row),row]));for(const row of b)rows.set(key(row),row);return [...rows.values()];};
 const failedRanges=[...(previous.barFailedRanges??[]),...(fresh.barFailedRanges??[])];
 // A pause longer than detailed retention must remain visible as missing coverage.
 if(fresh.from>previous.to+60000)failedRanges.push([previous.to,fresh.from]);
 return {...previous,to:fresh.to,from:Math.min(previous.from,fresh.from),
  bars:mergeHistoryBars(fresh.bars,previous.bars),
  rows:merge(previous.rows,fresh.rows,row=>row[0]+'|'+row[1]+'|'+row[5]).sort((a,b)=>a[0]-b[0]||a[5]-b[5]||a[1]-b[1]),
  ohlc:merge(previous.ohlc,fresh.ohlc,row=>row[0]+'|'+row[1]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]),
  liquidations:merge(previous.liquidations,fresh.liquidations,row=>row.join('|')),
  cellsFrom:Math.min(previous.cellsFrom,fresh.cellsFrom),
  barsReadComplete:previous.barsReadComplete!==false&&fresh.barsReadComplete!==false&&failedRanges.length===0,
  barReadFailures:(previous.barReadFailures??0)+(fresh.barReadFailures??0)+(fresh.from>previous.to+60000?1:0),
  barFailedRanges:failedRanges,
  levelsReadComplete:previous.levelsReadComplete!==false&&fresh.levelsReadComplete!==false&&fresh.from<=previous.to+60000,
 };
}
