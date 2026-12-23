import {describe,it,expect} from "vitest";
import {visibleSessions,profilePixels,chartClock,sessionTimes,sessionViewportDay} from "./sessionHours";
import {sessionOverlay,type SessionProfile} from "./sessionProfile";
const H=3600000, day=Date.UTC(2026,2,8);
describe("clock boundaries on a continuous time axis",()=>{
 it("clips a 4H viewport at mid-candle 14:30 and 21:00 UTC",()=>{
   const rows=visibleSessions(day+12*H,day+24*H,1200);
   expect(rows).toMatchObject([{id:"europe",left:0,right:250,opens:false,label:""},{id:"us",left:250,right:900,closes:true}]);
 });
 it("retains the overnight gap with no price observations and only labels wide slots",()=>{
   expect(visibleSessions(day+20*H,day+26*H,600)).toMatchObject([{left:0,right:100},{left:400,right:600}]);
   expect(visibleSessions(day,day+240*H,380).every(x=>x.label==="")).toBe(true);
   expect(visibleSessions(day,day+24000*H,1230)).toHaveLength(0);
 });
 it("moves local labels across DST independently of the UTC schedule",()=>{
   const ny=chartClock("America/New_York");
   expect([ny(day+6*H),ny(day+7*H)]).toEqual(["03-08 01:00","03-08 03:00"]);
   const nov=Date.UTC(2026,10,1);
   expect([ny(nov+5*H),ny(nov+6*H)]).toEqual(["11-01 01:00","11-01 01:00"]);
   expect(visibleSessions(day,day+24*H,2400)).toEqual(visibleSessions(nov,nov+24*H,2400));
 });
 it("stops the provisional profile line with its zone and reserves the price gutter",()=>{
   const p={id:"us",day,start:day+14.5*H,end:day+21*H,poc:1,val:.9,vah:1.1,complete:false} as SessionProfile;
   const v=sessionOverlay([p],[],{now:day+15*H});
   expect(v.priceLines[0].to).toBe(day+15*H);
   expect(v.bands[0].points.at(-1)?.at).toBe(v.priceLines[0].to);
   expect([profilePixels(1000,18),profilePixels(500,18),profilePixels(500,90)]).toEqual([180,90,200]);
 });
});

describe("session tooltip follows the visible date, not the last stored candle",()=>{
 it("centers on the visible UTC day on pan, and labels previous/next local dates explicitly",()=>{
   const before=Date.UTC(2026,2,7),after=Date.UTC(2026,2,9);
   expect(sessionViewportDay(before-3*H,before+9*H)).toBe(before);
   expect(sessionViewportDay(after+6*H,after+20*H)).toBe(after);
   expect(sessionTimes(before,"America/New_York")).toContain("03-06 19:00–03:00");
   expect(sessionTimes(after,"America/New_York")).toContain("03-08 20:00–04:00");
   expect(sessionTimes(after,"Asia/Tokyo")).toContain("23:30–03-10 06:00");
   expect(sessionTimes(after,"Europe/Berlin")).toContain("09:00–15:30");
   expect(sessionTimes(Date.UTC(2026,3,7),"Europe/Berlin")).toContain("10:00–16:30");
   expect(sessionTimes(Date.UTC(2026,10,5),"America/New_York")).toContain("11-04 19:00–03:00");
   expect(sessionTimes(after,"NotAZone")).toMatch(/ · UTC$/);
   expect(sessionViewportDay(1,1)).toBeNull();expect(sessionViewportDay(NaN,2)).toBeNull();
 });
});
