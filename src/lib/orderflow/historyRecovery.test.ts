import {expect,it,vi} from 'vitest';
import {HistoryRecoveryQueue,mergeRecoveryHistory,sameFlowLayout,replayCounts,unseenReplay} from './historyRecovery';
import type {FootprintHistory,LiveReady,WireTrade} from './wire';
const ready:LiveReady={symbol:'BTCUSDT',code:'BTC',serverTime:0,epoch:1,lastPrice:100,venues:[{exchange:'bybit',native:'BTCUSDT',tickSize:.1,sizeMultiplier:1}]};
const history:FootprintHistory={...ready,step:1,from:0,to:120000,cellsFrom:0,retentionMinutes:720,rows:[[60000,100,2,1,3,0]],ohlc:[],bars:[[60000,0,100,100,100,100,2,1,3]],liquidations:[],barsReadComplete:true,levelsReadComplete:true};
it('subtracts only already observed replay multiplicities without collapsing distinct equal trades',()=>{
 const row:WireTrade=[1000,100,2,1,0],newer:WireTrade=[1001,101,1,-1,0],seen=replayCounts([row,row]);
 expect(unseenReplay([row,row,row,newer],seen)).toEqual([row,newer]);
 expect(unseenReplay([row],seen)).toEqual([row]);
});
it('keeps the same tuple layout across transport and upstream epochs',()=>{
 expect(sameFlowLayout(ready,{...ready,epoch:9,serverTime:123})).toBe(true);
 expect(sameFlowLayout(ready,{...ready,venues:[{...ready.venues[0],exchange:'binance'}]})).toBe(false);
 expect(sameFlowLayout(null,ready)).toBe(false);
});
it('lets an in-flight long backfill complete before a single coalesced catch-up',async()=>{
 const q=new HistoryRecoveryQueue();let finish!:()=>void;const initial=new Promise<void>(resolve=>{finish=resolve;});q.bootstrap(initial);
 const recover=vi.fn(async()=>{}),first=q.request(recover),second=q.request(recover);
 await Promise.resolve();expect(recover).not.toHaveBeenCalled();expect(first).toBe(second);finish();await first;expect(recover).toHaveBeenCalledTimes(1);
 await q.request(recover);expect(recover).toHaveBeenCalledTimes(2);
});
it('replaces replayed bins and candles while preserving old days and genuine missing ranges',()=>{
 const fresh:FootprintHistory={...history,from:60000,to:180000,rows:[[60000,100,5,1,6,0],[120000,101,4,0,4,0]],bars:[[60000,0,100,100,100,100,5,1,6],[120000,0,101,101,101,101,4,0,4]]};
 const merged=mergeRecoveryHistory(history,fresh);expect(merged.rows).toHaveLength(2);expect(merged.rows[0][2]).toBe(5);expect(merged.bars[0][6]).toBe(5);expect(merged.from).toBe(0);expect(merged.to).toBe(180000);expect(merged.barsReadComplete).toBe(true);
 const gap=mergeRecoveryHistory(history,{...fresh,from:600000,to:720000,barsReadComplete:false,barReadFailures:1,barFailedRanges:[[600000,660000]]});
 expect(gap.barsReadComplete).toBe(false);expect(gap.barFailedRanges).toContainEqual([120000,600000]);expect(gap.barReadFailures).toBe(2);
});
