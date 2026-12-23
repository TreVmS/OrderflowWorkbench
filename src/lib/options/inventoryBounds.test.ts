import {expect,it} from 'vitest';
import type {OptionsChainSnapshot} from './liveState';
import {completeOptionPopulation,confirmGamma} from './confirmedChain';
const now=Date.UTC(2026,11,21), valid:OptionsChainSnapshot={source:'deribit',underlying:'BTC',stateVersion:50,stateStatus:'READY',expectedContracts:1,initializedContracts:1,contractCount:2,staleThresholdSeconds:60,lastUpdate:now,updated:now,rows:[['BTC-25DEC26-100-C',100,1,55,null,null,.5,1,1,-1,0,100,null,now-200,null,null,null,2],['BTC-20DEC26-100-C',100,1,55,null,null,.5,1,1,-1,0,100,null,now-200,null,null,null,2]]};
it('accepts a measured zero OI and a total that also contains expired contracts',()=>{expect(confirmGamma(valid,'BTC',now)).toBe(valid)});
it.each([undefined,'2',2.5,NaN,Number.POSITIVE_INFINITY,Number.MAX_SAFE_INTEGER+1,-1,0])('never promotes an unverified total (%s) into a complete Dealer Gamma snapshot',contractCount=>{
 const candidate={...valid,contractCount:contractCount as number};
 expect(completeOptionPopulation(candidate,1)).toBe(false);
 expect(()=>confirmGamma(candidate,'BTC',now)).toThrow(/complete chain/);
});
it('shares inventory admission with Surface without allowing an empty, stale or versionless universe',()=>{
 expect(completeOptionPopulation(valid,1)).toBe(true);
 expect(completeOptionPopulation(valid,0)).toBe(false);
 expect(completeOptionPopulation({...valid,stateStatus:'STALE'},1)).toBe(false);
 expect(completeOptionPopulation({...valid,stateVersion:0},1)).toBe(false);
});
