import {describe,expect,it} from "vitest";
import {chartObservation,chartTarget,cursorCadence,type ChartTarget} from "./cursorObservation";
const step=300_000,base=Date.parse("2026-12-16T10:00:00Z"),t=(n:number)=>base+n*step;
const bars=[{at:t(0),open:100,high:102,low:99,close:101,volume:0},{at:t(1)},{at:t(5),open:104,high:107,low:103,close:106}];
const candleTimes=bars.map(b=>b.at),times=[t(0),t(1),t(3),t(5),t(6)];
const traces=[{id:"a",name:"A",color:"red",ts:[t(0),t(3),t(6)],points:[{at:t(0),value:0},{at:t(3),value:13},{at:t(6),value:99}]},
 {id:"b",name:"B",color:"blue",ts:[t(3),t(5)],points:[{at:t(3),value:null},{at:t(5),value:88}]}];
const obs=(target:ChartTarget|null)=>chartObservation(target,times,candleTimes,bars,traces);
describe("financial chart readout matches a single time across the candle and all studies",()=>{
 it("does not let a large hole or a long empty tail snap to (or select) a nearby candle",()=>{
   for(const n of [-10,2,4,7,40]){const pick=chartTarget(times,t(n),step,200);expect(pick).toEqual({at:t(n),hit:false});const o=obs(pick);expect(o.candle).toBeNull();expect(o.hasValue).toBe(false);expect(o.readings.map(v=>v.value)).toEqual([null,null]);expect(o.outside).toBe(n<0||n>6);}
 });
 it("selects one nearest timestamp inside half a configured interval, with ties going right",()=>{
   expect(chartTarget(times,t(.49),step,200)?.at).toBe(t(0));
   expect(chartTarget(times,t(.5),step,200)?.at).toBe(t(1));
   expect(chartTarget(times,t(2.50001),step,10000)?.at).toBe(t(3));
   expect(chartTarget(times,t(2.49999),step,10000)?.hit).toBe(false);
 });
 it("uses the real interval not the population median when all but two bars are missing",()=>{
   expect(chartTarget([t(0),t(60)],t(55),step,500)).toEqual({at:t(55),hit:false});
 });
 it("for an unknown period uses a local five-pixel hit area, never a large absolute time span",()=>{
   expect(chartTarget([t(0),t(30000)],t(0)+501,null,100)?.hit).toBe(false);
   expect(chartTarget([t(0),t(30000)],t(0)+500,null,100)?.at).toBe(t(0));
   expect(chartTarget([t(0),t(30000)],t(0)+15*86400000,null,100*86400000)?.hit).toBe(false);
 });
 it("an explicitly monthly plot remains hittable at wide zoom but a missing February is not January or March",()=>{
   const day=86_400_000,january=Date.UTC(2024,0,1),february=Date.UTC(2024,1,1),march=Date.UTC(2024,2,1);
   expect(cursorCadence("1M")).toBe("calendar-month");expect(cursorCadence("1m")).toBe(60_000);expect(cursorCadence("1D")).toBe(day);
   expect(chartTarget([january,march],march+3*day,cursorCadence("1M"),4*day)).toEqual({at:march,hit:true});
   expect(chartTarget([january,march],february,cursorCadence("1M"),30*day)?.hit).toBe(false);
   expect(chartTarget([february,march],february+15*day,cursorCadence("1M"),30*day)).toEqual({at:march,hit:true});
 });
 it("gives no cursor on an empty series or an unusable coordinate",()=>{
   expect(chartTarget([],base,step,1)).toBeNull();expect(chartTarget(times,NaN,step,1)).toBeNull();
 });
 it("keeps a real zero distinct from missing volume and missing readings",()=>{
   const early=obs({at:t(0),hit:true}),later=obs({at:t(5),hit:true});
   expect(early.candle?.volume).toBe(0);expect(early.readings.map(r=>r.value)).toEqual([0,null]);
   expect(later.candle?.volume).toBeUndefined();expect(later.readings.map(r=>r.value)).toEqual([null,88]);
 });
 it("an explicit gap has no candle; a trace-only time can still be legitimately selected",()=>{
   expect(obs({at:t(1),hit:true}).hasValue).toBe(false);
   const traceOnly=obs({at:t(3),hit:true});expect(traceOnly.candle).toBeNull();expect(traceOnly.readings.map(r=>r.value)).toEqual([13,null]);expect(traceOnly.hasValue).toBe(true);
 });
 it("latest candle is still visible when a projected trace goes further than the candles",()=>{
   const o=obs(null);expect(o.at).toBe(t(5));expect(o.cursor).toBe(false);expect(o.candle?.close).toBe(106);expect(o.readings.map(r=>r.value)).toEqual([null,88]);
 });
 it("latest candle skips trailing invalid slots; trace-only mode skips trailing nulls too",()=>{
   expect(chartObservation(null,[...times,t(7)],[...candleTimes,t(7)],[...bars,{at:t(7)}],traces).at).toBe(t(5));
   const trace=traces[0], hole={at:t(7),value:null};
   const o=chartObservation(null,[...times,t(7)],[],[],[{...trace,ts:[...trace.ts,hole.at],points:[...trace.points,hole]}]);
   expect(o.at).toBe(t(6));expect(o.readings[0].value).toBe(99);
 });
 it("a later revision at the same inspected timestamp is read fresh; other times remain isolated",()=>{
   const pick=chartTarget(times,t(0),step,200);
   const revised=bars.map(b=>b.at===t(0)?{...b,close:102}:b);expect(chartObservation(pick,times,candleTimes,revised,traces).candle?.close).toBe(102);
   expect(obs(pick).candle?.close).toBe(101);
 });
});
