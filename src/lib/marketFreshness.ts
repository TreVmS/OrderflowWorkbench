/** Feed timestamps and both local times are Unix UTC ms. A successful re-read of an old
 * payload cannot turn it into new observations. Use the more conservative of two valid ages. */
export const OVERVIEW_LIMIT_MS=5*60_000, DERIVATIVES_LIMIT_MS=20*60_000;
function stamp(x:unknown):x is number{return typeof x==="number"&&Number.isFinite(x)&&x>0;}
export function observedMarketAge(at:number|undefined|null, sourceClock:number|undefined,receivedLocal:number,nowLocal:number):number|null {
 if(!stamp(at)||!stamp(sourceClock)||!stamp(receivedLocal)||!stamp(nowLocal)||nowLocal<receivedLocal||at>sourceClock||at>nowLocal)return null;
 return Math.max(nowLocal-at,sourceClock-at+(nowLocal-receivedLocal));
}
export function marketDeadline(at:number|undefined|null,sourceClock:number|undefined,receivedLocal:number,limitMs:number):number|null{
 if(!stamp(limitMs)||!stamp(at)||!stamp(sourceClock)||!stamp(receivedLocal)||at>sourceClock||at>receivedLocal)return null;
 return Math.min(at+limitMs,receivedLocal+limitMs-(sourceClock-at));
}
