import {describe,expect,it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {GammaReadEvidence} from '@/components/options/GammaEvidence';
import {confirmGamma,IncompleteChain} from './confirmedChain';
import type {OptionsChainSnapshot} from './liveState';
import type {WireChainRow} from './analytics';
const t=Date.UTC(2026,11,21,5),asset='BTC';
const option=(k:number,exp='25DEC26'):WireChainRow=>[`${asset}-${exp}-${k}-C`,k,1,55,50,59,.5,.005,.12,-.3,1,100,.08,t-1000,.07,.09,1,2];
const snap=(rows:WireChainRow[],extra:Partial<OptionsChainSnapshot>={}):OptionsChainSnapshot=>({underlying:asset,rows,updated:t,lastUpdate:t,expectedContracts:rows.length,contractCount:rows.length,initializedContracts:rows.length,stateStatus:'READY',stateVersion:10,staleThresholdSeconds:60,source:'test',...extra});
function rejected(book:OptionsChainSnapshot,previous?:OptionsChainSnapshot){try{confirmGamma(book,asset,t,previous);}catch(e){if(e instanceof IncompleteChain)return e;throw e;}throw new Error('Rejected snapshot expected');}
const leg=(r:WireChainRow)=>r.slice(0,17) as WireChainRow;
describe('Dealer Gamma: inspect one rejected version, never expose incomplete GEX',()=>{
 it('separates overlapping ambiguous old zeros, explicit unavailable fields and real zeros; counts distinct contracts',()=>{
  const a=leg(option(95));a[10]=0;a[7]=0;const b=option(100);b[10]=null;const c=option(105,'1JAN27');c[7]=0;c[10]=0;
  const e=rejected(snap([a,b,c]));expect(e.issue).toBe('fields');expect(e.evidence).toMatchObject({expected:3,received:3,eligible:1,fresh:3,legacyOnly:false,expiries:[{rows:2,complete:0,forward:100,iv:55},{rows:1,complete:1}]});
  expect(e.evidence!.fields.find(x=>x.input==='oi')).toMatchObject({ambiguous:1,unavailable:1,usable:1});
  expect(e.evidence!.fields.find(x=>x.input==='gamma')).toMatchObject({ambiguous:1,unavailable:0,usable:2});
  expect(rejected(snap([a,c])).issue).toBe('legacy');expect(confirmGamma(snap([c]),asset,t).rows).toEqual([c]);
 });
 it('does not present a stale IV or forward as current even when populated; retains a separate epoch',()=>{
  const a=leg(option(95));a[10]=0;a[11]=95;a[3]=90;a[13]=t-61000;
  const b=option(100);const current=snap([a,b]);const previous=snap([option(88)],{stateVersion:8,lastUpdate:t-35000});
  const e=rejected(current,previous);expect(e.issue).toBe('time');expect(e.evidence).toMatchObject({version:10,time:t,fresh:1,expiries:[{observedIv:1,observedForward:1,iv:55,forward:100}]});
  expect(previous.rows).toHaveLength(1);expect(previous.stateVersion).toBe(8);
  expect(rejected({...current,lastUpdate:t-60_000}).evidence?.expiries[0]).toMatchObject({observedIv:0,iv:null,forward:null});
  expect(rejected({...current,stateStatus:'RESYNCING'}).evidence?.expiries[0]).toMatchObject({iv:null,forward:null});
 });
 it('does not disclose data from another asset or a rejected older version',()=>{
  const book=snap([option(100)]);const eth={...book,underlying:'ETH'};
  expect(rejected(eth).evidence).toBeUndefined();expect(confirmGamma(book,asset,t,eth)).toBe(book);
  expect(rejected(book,{...book,stateVersion:11}).evidence).toBeUndefined();
 });
 it('keeps unknown windows and explicit IV=0 separate from old-format zero',()=>{
  const a=leg(option(95));a[7]=0;const b=option(100);b[3]=0;const e=rejected(snap([a,b],{staleThresholdSeconds:0}));
  expect(e.issue).toBe('time');expect(e.evidence).toMatchObject({ageVerified:false,fresh:0,eligible:0});
  expect(e.evidence?.fields.find(x=>x.input==='iv')).toMatchObject({unavailable:1,ambiguous:0});
 });
 it('does not double count expired or duplicate entries and renders EN/RU as evidence, not a GEX figure',()=>{
  const a=leg(option(95));a[10]=0;const old=option(75,'20DEC26');
  const e=rejected(snap([a,a,old],{expectedContracts:1,initializedContracts:1})).evidence!;
  expect(e).toMatchObject({received:1,expected:1});const html=(ru:boolean)=>renderToStaticMarkup(createElement(GammaReadEvidence,{e,ru}));
  expect(html(false)).toContain('Input coverage');expect(html(false)).toContain('25DEC26');expect(html(false)).not.toContain('20DEC26');expect(html(true)).toContain('Медиана форварда');expect(html(true)).not.toContain('NaN');
 });
});
