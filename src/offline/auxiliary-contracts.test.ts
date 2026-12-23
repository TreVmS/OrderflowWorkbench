import {describe,it,expect,vi} from "vitest";
import {defaultLevels,instanceLevels} from "@/lib/chart/indicatorLevels";
import {latestPointValue,formatAxisTick,formatMetricValue} from "@/lib/formatMetricValue";
import {availablePipelineTimeframes,pickDefaultPipelineTimeframe} from "@/lib/metricAvailability";
import {listedAssets} from "@/lib/options/listedOptions";
import {midSpreadBp,venueDislocation,venueRace} from "@/lib/orderflow/venueStats";
import {venueShort} from "@/lib/orderflow/venues";
import {formatReadingValue} from "@/lib/readingValueFormat";
import {reviewLabel} from "@/lib/reviewLabel";
import {resolvePipelineTimeframe,tfLabel} from "@/lib/timeframeResolve";
import type {Job} from "@/lib/chart/studies/engine";
import type {VenueSnap} from "@/lib/orderflow/wire";
describe("small typed contracts at the offline boundary",()=>{
 it("selects only listed, non-empty, valid and unique underlyings",()=>{
  expect(listedAssets([{underlying:"DEMO",status:"listed",listed_contracts:3},{underlying:"DEMO",status:"listed",listed_contracts:5},{underlying:"0/bad",status:"listed",listed_contracts:9},{underlying:"OFF",status:"halted",listed_contracts:2}])).toEqual(["DEMO"]);
 });
 it("keeps the original candle timeframe distinct from a nearest available reading",()=>{
  expect(availablePipelineTimeframes(undefined,["1m","5m"])).toEqual(["1m","5m"]);
  expect(pickDefaultPipelineTimeframe(undefined,"3m")).toBe("5m");
  expect(tfLabel(resolvePipelineTimeframe("4h",["1h"]))).toBe("1h (chart 4h)");
 });
 it("uses explicit indicator levels and preserves missing measurements",()=>{
  expect(defaultLevels("custom.rsi")).toEqual([70,50,30]);
  expect(instanceLevels("custom.rsi",[42])).toEqual([42]);
  expect(formatMetricValue(null)).toBe("—");expect(formatReadingValue("demo",undefined)).toBe("—");
  expect(formatAxisTick(2500)).toBe("2.5K");expect(latestPointValue([{ts_open:"a",value:0},{ts_open:"b",value:null}])).toBe(0);
  expect(reviewLabel("insufficient_data",false)).toBe("Insufficient data");
 });
 it("compares synthetic quotes on their mean and flags absence when only one is usable",()=>{
  const snap=(exchange:string,mid:number|null,vol:number):VenueSnap=>({exchange,mid,bid:null,ask:null,spread:null,vol,buy:vol/2,lagP50:null});
  const two=[snap("sample-a",99,4),snap("sample-b",101,12)];
  expect(midSpreadBp(101,100)).toBe(100);expect(venueDislocation(two)).toEqual({bp:200,hi:"SAMPLE-B",lo:"SAMPLE-A"});
  expect(venueDislocation([two[0],snap("sample-c",null,0)])).toBeNull();expect(venueRace(two,"sample-a")[0].share).toBe(.25);
  expect(venueShort("sample-a")).toBe("SA");
 });
 it("the actual web-worker entry point returns the input id and a calculated empty result",async()=>{
  const postMessage=vi.fn(),scope:{postMessage:typeof postMessage;onmessage?:(e:{data:{job:Job;id:number}})=>void}={postMessage};
  vi.stubGlobal("self",scope);
  try{await import("@/lib/chart/studies/worker");scope.onmessage!({data:{id:31,job:{symbol:"DEMO",tf:"5m",venue:"fixture",instances:[],bars:[],library:[],raw:{},failed:[]}}});
    expect(postMessage).toHaveBeenCalledWith({id:31,result:{series:[],issues:[]}});}
  finally{vi.unstubAllGlobals()}
 });
});
