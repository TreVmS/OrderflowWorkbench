import {describe,it,expect} from 'vitest';
import {buildCustom,candlesToPoints,defaults,optionsToPoints,printsToPoints,STEP,validConfig,type Point} from './builder';
import {decodeChain,type WireChainRow} from '../options/analytics';
import type {Expression} from '../terminal/account';
const base=Date.UTC(2026,11,20,23,50),bounds={cells:8192,ms:1500};
const candle=(i:number,close:number)=>({ts_open:new Date(base+i*STEP).toISOString(),open:close,high:close,low:close,close,volume:0});
const val=(input:string):Expression=>({input});
const q={...defaults('candles'),formula:'rv(close, n)',inputs:['close'],parameters:{n:2},limit:6,unit:'fraction'};
const tree:Expression={op:'rv',args:[val('close'),{parameter:'n'}]};
describe('private bounded Surface query',()=>{
 it('computes realized volatility only on consecutive closed observations; handles a missing slot and a genuine zero',()=>{
 const p=candlesToPoints([candle(0,100),candle(1,100),candle(2,100),candle(4,110),candle(5,120)],base,6);
 const a=buildCustom(q,tree,p,bounds);expect(a).toMatchObject({sourceRows:5,slots:6,usable:1,x:['00:00','23:00'],y:['2026-12-20','2026-12-21'],z:[[null,null],[0,null]],knownCells:1});
 expect(a.sample.map(r=>r.z)).toEqual([null,null,0,null,null]);
 });
 it('treats a contradictory repeated candle as unavailable, does not aggregate a guessed value',()=>{
 const p=candlesToPoints([candle(0,99),candle(0,100),candle(1,100),candle(1,100)],base,6);
 expect(p[0].observed).toBe(false);expect(p[1].observed).toBe(true);expect(buildCustom({...q,formula:'close'},val('close'),p,bounds).sourceRows).toBe(1);
 });
 it('applies explicit side/venue/bucket to individual prints; no addition from another venue or old, future or missing trades',()=>{
 const f={...defaults('prints','BTCUSDT','bybit'),side:'buy' as const,aggregation:'sum' as const,bucket:10};
 const trade={ts:base-1000,id:1,venue:2,price:105,qty:2,side:1 as const,big:false};
 const p=printsToPoints([trade,{...trade,venue:1},{...trade,id:2,price:111},{...trade,id:4,side:-1},{...trade,ts:base-61000},{...trade,ts:base+100}],2,f,base);
 expect(buildCustom(f,val('qty'),p,bounds)).toMatchObject({x:['100','110'],z:[[2,2]],sourceRows:2,usable:2,n:[[1,1]]});expect(printsToPoints([trade],-1,f,base)).toEqual([]);
 });
 it('never aggregates expired options, ambiguous zeros or stale quotes; axes can swap without mixing units',()=>{
 const f={...defaults('options','BTCUSDT'),formula:'oi',inputs:['oi'],unit:'BTC',side:'call' as const,x:'expiry',y:'strike'};
 const r:WireChainRow=['BTC-25DEC26-100-C',100,1,55,50,59,.5,.005,.12,-.3,0,100,.08,base-1000,.07,.09,1,2];
 const legacy=r.slice(0,17) as WireChainRow;legacy[0]='BTC-25DEC26-105-C';legacy[1]=105;
 const old=r.slice() as WireChainRow;old[0]='BTC-25DEC26-120-C';old[1]=120;old[13]=base-75000;
 const expired=r.slice() as WireChainRow;expired[0]='BTC-15DEC26-100-C';
 const linear=r.slice() as WireChainRow;linear[0]='BTC_USDC-25DEC26-100-C';linear[10]=50;
 const a=buildCustom(f,val('oi'),optionsToPoints(decodeChain([r,legacy,old,expired,linear]),f,base,60),bounds);
 expect(a).toMatchObject({usable:1,knownCells:1,z:[[0],[null],[null]],x:['2026-12-25T08:00Z']});
 });
 it('shows no LAST aggregate if two different observations share the same latest timestamp',()=>{
 const f={...defaults('prints'),aggregation:'last' as const};const p:Point={ts:base,xy:{price:1,minute:base},id:'a',observed:true,v:{qty:2}};
 expect(buildCustom(f,val('qty'),[p,{...p,id:'b',v:{qty:3}}],bounds).z).toEqual([[null]]);
 expect(buildCustom({...f,aggregation:'mean'},val('qty'),[p,{...p,id:'b',v:{qty:0}}],bounds).z).toEqual([[1]]);
 });
 it('aborts when cell/CPU/row bounds are exceeded or axes incompatible; finite inputs only',()=>{
 const p=candlesToPoints([candle(0,100)],base,6);
 expect(()=>buildCustom(q,tree,p,{...bounds,cells:1})).toThrow('Grid too large');expect(()=>buildCustom({...q,x:q.y},tree,p,bounds)).toThrow('limits');
 let now=0;expect(()=>buildCustom(q,tree,p,{cells:8192,ms:1},()=>now+=50)).toThrow('deadline');expect(validConfig({...q,limit:2049})).toBe(false);
 expect(validConfig(null)).toBe(false);expect(validConfig({...q,parameters:null})).toBe(false);expect(validConfig({...q,inputs:{}})).toBe(false);
 expect(validConfig({...q,minimum:8,maximum:3})).toBe(false);expect(defaults('prints','BTC').symbol).toBe('BTCUSDT');
 });
});
