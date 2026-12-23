import {describe,expect,it,vi} from "vitest";
import {LatestStudies} from "./latest";
import type {Job} from "./engine";
const job=(symbol:string):Job=>({venue:"bybit",symbol,tf:"1h",instances:[],raw:{},failed:[],library:[],bars:[]});
const result={series:[],issues:[]};
describe("chart local computation while archived pages arrive",()=>{
 it("clones only one active snapshot plus one latest replacement (not all 60 pages)",()=>{
  const send=vi.fn(),publish=vi.fn(),q=new LatestStudies(send,publish);
  for(let i=1;i<=60;i++)q.offer("BTC / EMA20",job("BTC"));
  expect(send).toHaveBeenCalledTimes(1);q.receive({id:2,result});expect(publish).not.toHaveBeenCalled();
  q.receive({id:1,result});expect(publish).toHaveBeenCalledWith("BTC / EMA20",result);expect(send.mock.calls.map(([r])=>r.id)).toEqual([1,60]);
  q.receive({id:60,result});expect(publish).toHaveBeenCalledTimes(2);
 });
 it("discards completed work from other params or selections; cancellation and errors release references",()=>{
  const send=vi.fn(),publish=vi.fn(),q=new LatestStudies(send,publish);
  q.offer("BTC / EMA5",job("BTC"));q.offer("ETH / SMA50",job("ETH"));q.receive({id:1,result});expect(publish).not.toHaveBeenCalled();
  q.fail();expect(publish).toHaveBeenLastCalledWith("ETH / SMA50",{series:[],issues:[{name:"Indicators",cause:"invalid"}]});q.offer("Z",job("Z"));expect(publish).toHaveBeenLastCalledWith("Z",{series:[],issues:[{name:"Indicators",cause:"invalid"}]});q.stop();q.receive({id:3,result});q.offer("X",job("X"));expect(publish).toHaveBeenCalledTimes(2);expect(send).toHaveBeenCalledTimes(2);
 });
});
