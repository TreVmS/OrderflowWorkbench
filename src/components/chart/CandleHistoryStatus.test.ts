import {describe,expect,it} from "vitest";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import type {CandleCoverage} from "@/lib/api/types";
import CandleHistoryStatus, {candleHistorySummary} from "./CandleHistoryStatus";
const h=3600000, t=Date.parse('2026-01-02T00:00:00Z');
const b=(i:number,state:CandleCoverage['state']='full-count')=>({ts_open:new Date(t+i*h).toISOString(),close:state==='partial'?null:42,coverage:{source:'venue' as const,state,actualBaseBars:state==='forming'?4:12,expectedBaseBars:12,baseTimeframe:'5m',method:null}});
const render=(bars:ReturnType<typeof b>[],extra:Partial<Parameters<typeof CandleHistoryStatus>[0]>={})=>renderToStaticMarkup(createElement(CandleHistoryStatus,{bars,ru:false,venue:'binance',tf:'1h',loading:false,error:false,...extra}));
describe('venue candle evidence in the chart',()=>{
 it('counts missing interior UTC slots and explicit holes once without padding either end',()=>{expect(candleHistorySummary([b(4,'partial'),b(0),b(4,'partial'),b(2)],'1h')).toMatchObject({gaps:3,observed:2});expect(render([b(0),b(2),b(4,'partial')])).toContain('3 gaps');});
 it('keeps new observations provisional, then drops the label when an actual revision fills it',()=>{expect(render([b(0),b(1,'forming')])).toContain('forming 4/12');expect(render([b(0),b(1)])).not.toContain('forming');});
 it('never calls an empty selected minute fabricated or recovered from five minutes',()=>{expect(render([],{tf:'1m'})).toContain('no 1m history returned');expect(render([],{tf:'1m',error:true})).toContain('1m history unavailable');});
 it('does not present a missing denominator as verified coverage',()=>{expect(render([b(0,'unreported')])).toContain('Base count unreported: 1');expect(render([b(0,'unreported')])).not.toContain('100%');});
 it('localizes a missing hourly slot and keeps the selected exchange',()=>{expect(render([b(0),b(2)],{ru:true})).toContain('BINANCE · пропуски: 1');});
});
