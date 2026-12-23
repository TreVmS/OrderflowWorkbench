import { describe,expect,it } from "vitest";
import { acceptObservedBook, nearSample, readBookSide, readPublishedBook, bookMatchesEpoch } from "./observedBook";
import { LocalBook } from "./localBook";
import type { WireBook } from "./wire";

describe("live L2 is distinct from near-book samples",()=>{
  it("retains numeric zero deletes; never turns missing/malformed data into deletes",()=>{
    expect(readBookSide([["10","0"]],false)).toEqual([[10,0]]);
    expect(readBookSide([10,2,11,0],false)).toEqual([[10,2],[11,0]]);
    for(const raw of [[[1,null]],[[1,""]],[[1,NaN]],[[1,-2]],[0,1], ["20",""], [2]]) expect(readBookSide(raw,false)).toBeNull();
    expect(readBookSide(undefined,false)).toEqual([]);expect(readBookSide(undefined,true)).toBeNull();
    expect(readBookSide([],true)).toEqual([]);
  });
  it("validates complete legacy frames once without copying and retains a genuinely empty side",()=>{
    const b={venue:0,ts:100,bids:[[101,2],[100,4]],asks:[]};const read=readPublishedBook(b);
    expect(read).toEqual(b);expect(read?.bids).toBe(b.bids);expect(read?.asks).toBe(b.asks);expect(read?.depth).toBeUndefined();
    expect(readPublishedBook({...b,bids:[]})).toEqual({...b,bids:[]});
    for(const venue of [-1,0.5,"1"])expect(readPublishedBook({...b,venue})).toBeNull();
    for(const ts of [undefined,0,NaN,Infinity])expect(readPublishedBook({...b,ts})).toBeNull();
  });
  it("drops new-format frames from other stream epochs; legacy has no epoch to verify",()=>{
    const input={venue:0,ts:300,bids:[[100,2]],asks:[[101,3]]};
    const fresh=readPublishedBook({...input,epoch:2})!, old=readPublishedBook({...input,epoch:1})!, future=readPublishedBook({...input,epoch:3})!;
    expect(bookMatchesEpoch(2,fresh)).toBe(true);expect(bookMatchesEpoch(2,old)).toBe(false);expect(bookMatchesEpoch(2,future)).toBe(false);
    expect(bookMatchesEpoch(2,readPublishedBook(input)!)).toBe(true);expect(readPublishedBook({...input,epoch:"2"})).toBeNull();
  });
  it("withdraws the entire venue rather than summing malformed, duplicate or non-canonical published levels",()=>{
    const b={venue:1,ts:101,bids:[[100,2]],asks:[[102,1]]};
    for(const bids of [[null],[[100,null]],[[100,0]],[[100,2],[100,3]],[[99,1],[100,1]],[[Infinity,1]],[[100,"2"]],null]){
      expect(readPublishedBook({...b,bids})).toEqual({venue:1,ts:101,bids:[],asks:[],observedIssue:"invalid"});
    }
    expect(readPublishedBook({...b,asks:[[102,1],[101,2]]})?.observedIssue).toBe("invalid");
  });
  it("never promotes a near-history sample to live and requires declared coverage to match displayed counts",()=>{
    const d={scope:"received",clock:"receipt",receivedAt:102,revision:7,corrected:0,retainedBids:1,retainedAsks:1} as const;
    const b={venue:1,ts:101,bids:[[100,2]],asks:[[102,1]],depth:d};
    expect(readPublishedBook(b)).toEqual(b);
    expect(readPublishedBook({...b,depth:{...d,scope:"near-sample"}})).toMatchObject({bids:[],asks:[],observedIssue:"sample"});
    expect(readPublishedBook({...b,depth:{...d,retainedBids:100}})).toMatchObject({bids:[],asks:[],observedIssue:"invalid"});
    expect(readPublishedBook({...b,depth:{...d,revision:NaN}})).toMatchObject({bids:[],asks:[],observedIssue:"invalid"});
    expect(readPublishedBook({...b,depth:{...d,scope:"waiting",reason:"resync"}})).toMatchObject({bids:[],asks:[],depth:{scope:"waiting",reason:"resync"}});
    expect(readPublishedBook(b)?.bids.length).toBe(1);
  });
  it("fails closed beyond the safety envelope, with no false truncation, until a fresh snapshot",()=>{
    const b = new LocalBook(2);
    b.apply([[10,1],[9,1]],[[11,1]],100,true);
    b.apply([[8,1]],[],101);
    expect([b.overCapacity,b.size]).toEqual([true,0]);b.apply([[7,1]],[],102);expect(b.size).toBe(0);
    b.apply([[22,3]],[[24,4]],5,true);expect([b.overCapacity,b.lastTs,b.bestBid()]).toEqual([false,5,22]);
    b.clear();expect(b.lastTs).toBe(0);
  });
  it("does not retain all depth inside every historical column or let an older revision overwrite a reseed",()=>{
    const bids:Array<[number,number]> = Array.from({length:145},(_,i)=>[1000-i,i+1]);
    const frame:WireBook={venue:0,ts:10,bids,asks:[],depth:{scope:"received",reason:undefined,clock:"exchange",receivedAt:11,revision:3,corrected:0,retainedBids:145,retainedAsks:0}};
    const old=nearSample(frame,501);
    expect([old.ts,old.bids.length,old.depth?.scope,old.depth?.retainedBids,frame.bids.length,frame.depth?.scope]).toEqual([501,100,"near-sample",145,145,"received"]);
    const next={...frame,ts:9,depth:{...frame.depth!,revision:4}};
    expect(acceptObservedBook(frame,next)).toBe(true);
    expect(acceptObservedBook(next,frame)).toBe(false);
    expect(acceptObservedBook(next,next)).toBe(false);
  });
});
