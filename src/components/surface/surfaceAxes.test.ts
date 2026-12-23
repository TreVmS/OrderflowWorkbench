import {describe,expect,it} from "vitest";
import {arrangeTicks,candidateTicks,compactStrike,linearPositions,mapColumn,mapColumns,strikeMarker,xFraction} from "./surfaceAxes";

describe("surface coordinate layout",()=>{
  it("uses physical spacing for nonuniform quotes and the selected forward",()=>{
    const strikes=[100,101,103,116,200];
    const g={xLabels:strikes.map(String),xPos:linearPositions(strikes)};
    expect(g.xPos).toEqual([0,.01,.03,.16,1]);
    expect(xFraction(g,strikeMarker(strikes,150)!)).toBeCloseTo(.5);
    expect(strikeMarker(strikes,200)).toBeNull();
    const {centers,bounds}=mapColumns(g);
    expect(centers.at(-1)!-centers[3]).toBeGreaterThan(centers[3]-centers[1]);
    expect(centers.map(x=>mapColumn(bounds,x))).toEqual([0,1,2,3,4]);
    expect(mapColumn(bounds,1)).toBe(-1);
    expect(mapColumn(bounds,-.01)).toBe(-1);
    expect(mapColumn(bounds,NaN)).toBe(-1);
  });
  it("preserves categorical spacing and exposes boundaries independent of abbreviated ticks",()=>{
    const {centers,bounds}=mapColumns({xLabels:["first","second","third"]});
    expect(centers[1]).toBeCloseTo(.5);
    expect(bounds[1]).toBeCloseTo(1/3);
    expect(bounds[2]).toBeCloseTo(2/3);
    expect(mapColumn(bounds,bounds[1])).toBe(1);
    expect(linearPositions([1,1,3])).toBeUndefined();
    expect(compactStrike("38,485.34")).toBe("38.5K");
    expect(compactStrike("BTC")).toBe("BTC");
    expect(candidateTicks([0,.1,.4,.7,1],true)).toEqual([0,4,2,1,3]);
  });
  it("budgets horizontal and vertical overlap together at 390 px",()=>{
    const ticks=[
      {text:"large priority",x:70,y:20,align:"left" as const},
      {text:"collides",x:78,y:21,align:"left" as const},
      {text:"other axis",x:355,y:20,align:"right" as const},
      {text:"below",x:95,y:42,align:"center" as const},
      {text:"would clip",x:4,y:85,align:"center" as const},
      {text:"expiry too long",x:40,y:88,align:"left" as const,maxWidth:21},
    ];
    const placed=arrangeTicks(ticks,390,120,s=>s.length*8);
    expect(placed.map(t=>t.text)).toEqual(["large priority","other axis","below"]);
    expect(placed.every(t=>t.box.x>=5&&t.box.right<=385)).toBe(true);
  });
});
