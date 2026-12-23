import {describe,it,expect} from "vitest";
import {displayPair,marketCodeIdentity,observedContractType,instrumentMatches,moveChoice} from "./instrumentChooser";
import {chartStudySearch,stageStudy,studyKey,type StudyEntry} from "./studyChooser";
const symbols=["ALGOUSDT","SOLUSDT","ETHUSDT","BTCUSDT","ETHUSDC"].map(symbol=>({symbol,model_timeframes:[],default_model_timeframe:"5m"}));
const standard:StudyEntry={id:"rsi_14",root:"metrics",family:"Momentum",label:"RSI (14)",description:"Relative strength index"};
const custom:StudyEntry={id:"custom.rsi",root:"custom",family:"Momentum",label:"RSI",description:"Rolling number of bars"};
const slow:StudyEntry={id:"mr_half",root:"custom",family:"Statistics",label:"Mean-reversion half-life",description:"Estimate the rate of mean reversion"};
describe("instrument choices are source-backed",()=>{
 it("rank current/exact base first, accept pairs and never mutate the source",()=>{
  expect(instrumentMatches(symbols,"","ALGOUSDT")[0].symbol).toBe("ALGOUSDT");expect(instrumentMatches(symbols,"eth/usdt",null).map(x=>x.symbol)).toEqual(["ETHUSDT"]);
  expect(instrumentMatches(symbols,"NOPE",null)).toEqual([]);expect(instrumentMatches(symbols,"////",null)).toEqual([]);expect(symbols[0].symbol).toBe("ALGOUSDT");
 });
 it("validates canonical identifier and type without assuming the product from ticker/currency",()=>{
  expect(marketCodeIdentity("ETH-USDT-LINEAR-PERPETUAL")).toBe("ETHUSDT");expect(marketCodeIdentity("SOLUSDT")).not.toBe("ETHUSDT");
  expect([observedContractType("ETH-USDT-LINEAR-PERPETUAL"),observedContractType("ETH-USDT-SWAP"),observedContractType("BTC-USDT-SPOT"),observedContractType("BTCUSDT")]).toEqual(["perpetual","perpetual","spot",null]);
  expect(displayPair("ETH/BTC")).toBe("ETH/BTC");expect(displayPair("ETHUSDT")).toBe("ETH/USDT");
 });
 it("does not wrap past available choices or create one for an empty result",()=>{
  expect(moveChoice(["BTC","ETH"],"ETH",1)).toBe("ETH");expect(moveChoice(["BTC","ETH"],null,-1)).toBe("BTC");expect(moveChoice([],null,1)).toBeNull();
 });
});
describe("indicator library never changes the math",()=>{
 it("ranks names and IDs; RSI does not spuriously match the letters inside 'reversion'",()=>{
  expect(chartStudySearch([slow,standard,custom],"RSI").map(x=>x.id)).toEqual(["custom.rsi","rsi_14"]);expect(chartStudySearch([slow,standard,custom],"rsi 14")).toEqual([standard]);expect(chartStudySearch([slow,standard],"mean rev")).toEqual([slow]);
  expect(chartStudySearch([slow,standard],"XYZ")).toEqual([]);
 });
 it("retains multi-group draft, keeps repeatable and locked studies distinct, and cancels edits without changing originals",()=>{
  const draft=stageStudy({},standard,false,true);const second=stageStudy(draft,custom,true,true);expect(Object.keys(draft)).toEqual([studyKey("metrics","rsi_14")]);
  expect(Object.keys(second)).toHaveLength(2);expect(stageStudy(second,{...slow,locked:true},false,true)).toBe(second);
  expect(stageStudy(second,standard,false,false)).toEqual({[studyKey("custom","custom.rsi")]:{id:"custom.rsi",root:"custom",wanted:true}});
 });
});
