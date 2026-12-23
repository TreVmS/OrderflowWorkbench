import {describe,it,expect} from "vitest";
import {cleanPoints,validCandle,zoomRange,numericDomain,niceTicks,lowerBound,sampleStep,segmentDistance,panRange} from "./nativeMath";
describe("native chart numeric safety",()=>{
 it("retains a missing source value as a gap and uses the last timestamp observation",()=>{expect(cleanPoints([{at:2,value:8},{at:1,value:5},{at:2,value:null},{at:3,value:Infinity},{at:NaN,value:4}])).toEqual([{at:1,value:5},{at:2,value:null},{at:3,value:null}]);});
 it("rejects inverted or incomplete OHLC instead of drawing a fabricated candle",()=>{expect(validCandle({at:1,open:10,close:11,high:9,low:8})).toBe(false);expect(validCandle({at:1,open:10,close:11,high:12})).toBe(false);expect(validCandle({at:1,open:10,close:11,high:12,low:8})).toBe(true);});
 it("anchors zoom at the pointer and stops at the minimum span",()=>{const initial={from:100,to:1100};const result=zoomRange(initial,350,.5,10,4000);expect((350-result.from)/(result.to-result.from)).toBeCloseTo(.25);expect(result.to-result.from).toBe(500);expect(zoomRange(initial,350,.00001,30,4000).to-zoomRange(initial,350,.00001,30,4000).from).toBe(30);});
 it("handles a flat or negative metric and an empty range",()=>{const flat=numericDomain([0,0,NaN]);expect(flat[0]).toBeLessThan(0);expect(flat[1]).toBeGreaterThan(0);expect(numericDomain([-5,-2],true)[1]).toBeGreaterThanOrEqual(0);expect(niceTicks(-5,3).every(Number.isFinite)).toBe(true);expect(Object.values(zoomRange({from:1,to:1},1,NaN,10,100)).every(Number.isFinite)).toBe(true);});
 it("can erase the middle of a drawn segment",()=>{expect(segmentDistance(5,0,0,0,10,0)).toBe(0);expect(segmentDistance(5,3,0,0,10,0)).toBe(3);expect(segmentDistance(4,0,0,0,0,0)).toBe(4);});
 it("uses actual timestamps to locate a sparse series",()=>{expect(lowerBound([10,20,100],25)).toBe(2);expect(sampleStep([0,300000,600000,3600000])).toBe(300000);});
});

describe("panRange", () => {
  it("keeps the width while sliding", () => {
    const r = panRange({ from: 100, to: 200 }, 30, 0, 1000, 10);
    expect(r).toEqual({ from: 130, to: 230 });
  });
  it("stops at the data edges plus the margin without squeezing the view", () => {
    expect(panRange({ from: 100, to: 200 }, -500, 50, 1000, 10)).toEqual({ from: 40, to: 140 });
    expect(panRange({ from: 800, to: 900 }, 500, 0, 1000, 10)).toEqual({ from: 910, to: 1010 });
  });
  it("leaves a view wider than the data alone and ignores bad deltas", () => {
    const wide = { from: 0, to: 5000 };
    expect(panRange(wide, 100, 0, 1000, 10)).toBe(wide);
    expect(panRange({ from: 1, to: 2 }, Number.NaN, 0, 10, 1)).toEqual({ from: 1, to: 2 });
  });
});
