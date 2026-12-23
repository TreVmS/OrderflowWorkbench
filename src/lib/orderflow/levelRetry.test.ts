import {describe,it,expect} from 'vitest';
import {fetchLevelPage,loadLevelRanges,missingInPage,parseRetryAfter,splitRange,LevelFetchError,type LevelRange} from './levelRetry';
import {levelPages,mergeLevelPage} from './levelPages';
import type {FootprintHistory} from './wire';

const M=60_000,T0=Date.parse('2030-01-03T00:00:00Z');

/**
 * A stand-in for FixtureFeed behind /fixtures/footprint: one level row per
 * minute, with scripted overloads, timeouts and partially read minutes.
 */
function mockFixtureFeed(script:{overloads?:number;retryAfter?:string;slowAboveMinutes?:number;flaky?:Map<number,number>;badRequest?:boolean}={}){
 const calls:{to:number;minutes:number;at:number}[]=[];let clock=T0+12*60*M,overloads=script.overloads??0;
 const flaky=new Map(script.flaky??[]);
 const fetchImpl=(async(input:RequestInfo|URL)=>{
  const q=new URL(String(input),'https://fixture.example.invalid').searchParams,to=Number(q.get('to')),minutes=Number(q.get('levelMinutes'));
  calls.push({to,minutes,at:clock});
  if(script.badRequest)return Response.json({error:'symbol, step and to are required'},{status:400});
  if(overloads>0){overloads--;return Response.json({error:'FixtureFeed /trade-bins is cooling down'},{status:503,headers:script.retryAfter?{'Retry-After':script.retryAfter}:{}});}
  if(script.slowAboveMinutes!=null&&minutes>script.slowAboveMinutes)return Response.json({error:'The operation was aborted due to timeout'},{status:504});
  const from=Math.floor((to-minutes*M)/M)*M,rows:FootprintHistory['rows']=[],failedRanges:[number,number][]=[];
  for(let m=Math.ceil(from/M)*M;m<to;m+=M){
   const left=flaky.get(m)??0;
   if(left>0){flaky.set(m,left-1);failedRanges.push([m,m+M]);continue;}
   rows.push([m,100,1,1,2,0]);
  }
  const body:FootprintHistory={symbol:'BTCUSDT',code:'BTCUSDT',step:1,venues:[],retentionMinutes:720,from,to,rows,ohlc:[],bars:[],liquidations:[],cellsFrom:to,levelsReadComplete:!failedRanges.length,levelFailedRanges:failedRanges,levelsFrom:from};
  return Response.json(body);
 }) as typeof fetch;
 return {fetchImpl,calls,advance:(ms:number)=>{clock+=ms;},now:()=>clock};
}

async function run(ranges:LevelRange[],arc:ReturnType<typeof mockFixtureFeed>,policy={}){
 let merged:FootprintHistory|null=null;const waits:number[]=[];const progress:number[]=[];
 const result=await loadLevelRanges(ranges,{
  signal:new AbortController().signal,
  fetchPage:(r,signal)=>fetchLevelPage(`/fixtures/footprint?symbol=BTCUSDT&step=1&to=${r.to}&levels=1&levelMinutes=${Math.ceil((r.to-r.from)/M)}&minutes=1&bars=0`,signal,arc.fetchImpl),
  onPage:(page,r)=>{merged=mergeLevelPage(merged,page,r.from,r.to);},
  onProgress:p=>progress.push(p.pending.length),
  sleep:async ms=>{waits.push(ms);arc.advance(ms);},
  now:arc.now,random:()=>1,policy,
 });
 const minutes=new Set((merged as FootprintHistory|null)?.rows.map(r=>r[0])??[]);
 return {result,minutes,waits,progress};
}

describe('automatic reload of price-level pages',()=>{
 const to=T0+12*60*M;
 it('reloads only the minutes the server reported missing, then finishes complete',async()=>{
  const arc=mockFixtureFeed({flaky:new Map([[to-10*M,2],[to-45*M,1]])});
  const {result,minutes}=await run(levelPages(to,60),arc);
  expect(result.failed).toEqual([]);
  expect(minutes.size).toBe(60);
  // Two half-hour pages, then one-minute retries for the flaky minutes only.
  expect(arc.calls.slice(0,2).map(c=>c.minutes)).toEqual([30,30]);
  expect(arc.calls.slice(2).every(c=>c.minutes===1)).toBe(true);
  expect(arc.calls.length).toBe(5);
 });
 it('waits for Retry-After on 503 and does not split an overloaded page',async()=>{
  const arc=mockFixtureFeed({overloads:2,retryAfter:'7'});
  const {result,waits,minutes}=await run(levelPages(to,30),arc);
  expect(result.failed).toEqual([]);expect(minutes.size).toBe(30);
  expect(waits.filter(w=>w>=7000).length).toBe(2);
  expect(arc.calls.map(c=>c.minutes)).toEqual([30,30,30]);
  expect(arc.calls[1].at-arc.calls[0].at).toBeGreaterThanOrEqual(7000);
 });
 it('backs off exponentially without a Retry-After header',async()=>{
  const arc=mockFixtureFeed({overloads:3});
  const {waits}=await run(levelPages(to,30),arc);
  expect(waits).toEqual([1000,2000,4000]);
 });
 it('splits a page that times out until the halves fit',async()=>{
  const arc=mockFixtureFeed({slowAboveMinutes:10});
  const {result,minutes}=await run(levelPages(to,30),arc);
  expect(result.failed).toEqual([]);expect(minutes.size).toBe(30);
  expect(Math.max(...arc.calls.slice(1).filter(c=>c.minutes<=10).map(c=>c.minutes))).toBeLessThanOrEqual(10);
  // Newest minutes are requested before older ones.
  const served=arc.calls.filter(c=>c.minutes<=10).map(c=>c.to);
  expect(served).toEqual([...served].sort((a,b)=>b-a));
 });
 it('gives up after the attempt limit and reports only the unread range',async()=>{
  const arc=mockFixtureFeed({flaky:new Map([[to-5*M,99]])});
  const {result,minutes}=await run(levelPages(to,30),arc,{maxAttempts:3});
  expect(result.failed).toEqual([{from:to-5*M,to:to-4*M}]);
  expect(result.pending).toEqual([]);
  expect(minutes.size).toBe(29);
 });
 it('does not retry a permanent error',async()=>{
  const arc=mockFixtureFeed({badRequest:true});
  const {result}=await run(levelPages(to,30),arc);
  expect(arc.calls.length).toBe(1);expect(result.failed.length).toBe(1);
 });
 it('stops at once when the load is aborted and keeps the queue',async()=>{
  const arc=mockFixtureFeed({overloads:5,retryAfter:'30'}),ac=new AbortController();
  const result=await loadLevelRanges(levelPages(to,30),{signal:ac.signal,fetchPage:(r,s)=>fetchLevelPage(`/x?to=${r.to}&levelMinutes=30`,s,arc.fetchImpl),onPage:()=>{},sleep:async()=>{ac.abort();throw new Error('aborted');},now:arc.now});
  expect(arc.calls.length).toBe(1);expect(result.pending.length).toBe(1);
 });
});

describe('level retry helpers',()=>{
 it('parses Retry-After seconds and dates',()=>{
  expect(parseRetryAfter('5')).toBe(5000);
  expect(parseRetryAfter(new Date(T0+3000).toUTCString(),T0)).toBe(3000);
  expect(parseRetryAfter('soon')).toBeNull();expect(parseRetryAfter(null)).toBeNull();
 });
 it('clips server failed ranges to the page and widens them to minutes',()=>{
  const page={levelsReadComplete:false,levelFailedRanges:[[T0-M,T0+30_000],[T0+150_000,T0+3*M]]} as unknown as FootprintHistory;
  expect(missingInPage(page,{from:T0,to:T0+30*M})).toEqual([{from:T0+2*M,to:T0+3*M},{from:T0,to:T0+M}]);
  expect(missingInPage({levelsReadComplete:false} as FootprintHistory,{from:T0,to:T0+M})).toEqual([{from:T0,to:T0+M}]);
  expect(missingInPage({levelsReadComplete:true} as FootprintHistory,{from:T0,to:T0+M})).toEqual([]);
 });
 it('splits on minute boundaries and never below the minimum',()=>{
  expect(splitRange({from:T0,to:T0+30*M},5*M)).toEqual([{from:T0+15*M,to:T0+30*M},{from:T0,to:T0+15*M}]);
  expect(splitRange({from:T0,to:T0+9*M},5*M)).toEqual([{from:T0,to:T0+9*M}]);
 });
 it('keeps the HTTP status of a failed response',async()=>{
  const err=await fetchLevelPage('/x',new AbortController().signal,(async()=>new Response('<html>',{status:503,headers:{'Retry-After':'2'}})) as typeof fetch).catch(e=>e);
  expect(err).toBeInstanceOf(LevelFetchError);expect(err.status).toBe(503);expect(err.retryAfterMs).toBe(2000);
 });
});
