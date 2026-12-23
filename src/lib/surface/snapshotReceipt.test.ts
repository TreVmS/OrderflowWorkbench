import { describe, expect, it } from "vitest";
import { optionSurfaceReceipt, type OptionSurfaceReceipt } from "./snapshotReceipt";

const snapshot=Date.parse("2026-12-21T12:05:30.123Z"),expiryTime=Date.parse("2027-01-29T08:00:00Z");
const cell={strike:91812.4561,expiry:"29JAN27",expiryTime,selection:"pinned" as const};
const quote={symbol:"BTC_USDC-29JAN27-90000-P",time:snapshot-550};
const receipt:OptionSurfaceReceipt={asset:"BTC",family:"BTC_USDC",kind:"iv",snapshot,version:1234,
  calculationTime:snapshot+377,retained:false,view:"3d",camera:{yaw:-.32,pitch:-.405,zoom:1.16},
  cell:{...cell,origin:"interpolated",value:57.1431597,
    marks:[{...quote,strike:90_000,iv:54.125},{symbol:"BTC_USDC-29JAN27-95000-P",time:snapshot-1110,strike:95_000,iv:58.75}]}};

describe("options Surface reference text",()=>{
  it("keeps exact time, version and coordinate identity in both views",()=>{
    const iso=optionSurfaceReceipt(receipt)!;
    const map=optionSurfaceReceipt({...receipt,view:"map"})!;
    expect(iso).toContain("Displayed snapshot (UTC): 2026-12-21T12:05:30.123Z · v1234");
    expect(iso).toContain("Calculation clock (UTC): 2026-12-21T12:05:30.500Z");
    expect(iso).toContain("Expiry (UTC): 29JAN27 · 2027-01-29T08:00:00.000Z");
    expect(iso).toContain("Strike: 91812.4561 USD");
    expect(iso).toContain("Value: 57.1431597 %");
    expect(iso).toContain("Camera: yaw -0.32 rad · pitch -0.405 rad · zoom ×1.16");
    expect(map).not.toContain("Camera");
    expect(map.replace("View: Map","View: 3D")).toBe(iso.replace(/\nCamera:.*$/,""));
  });
  it("lists exactly the adjacent interpolating marks and distinguishes them from the whole curve",()=>{
    const text=optionSurfaceReceipt(receipt)!;
    expect(text).toContain("Adjacent OTM marks (not the whole smile):");
    expect(text.match(/^(Left|Right):/gm)).toHaveLength(2);
    expect(text).toContain("Left: BTC_USDC-29JAN27-90000-P · 90000 USD · 54.125% IV · 2026-12-21T12:05:29.573Z");
    expect(text).toContain("Right: BTC_USDC-29JAN27-95000-P · 95000 USD · 58.75% IV · 2026-12-21T12:05:29.013Z");
  });
  it("does not give a quoted or missing cell interpolating inputs, or label a valid Greek zero as missing",()=>{
    const zero=optionSurfaceReceipt({...receipt,kind:"delta",side:"put",cell:{...cell,origin:"quoted",value:0,quote}})!;
    expect(zero).toContain("Metric: Delta · Put");
    expect(zero).toContain("Type: Quoted\nValue: 0 unitless\nQuote (UTC):");
    expect(zero).not.toContain("Adjacent OTM marks");
    const missing=optionSurfaceReceipt({...receipt,retained:true,cell:{...cell,selection:"peak",origin:"missing",value:null}})!;
    expect(missing).toContain("Last accepted snapshot; refresh failed.");
    expect(missing).toContain("Cell: Peak by magnitude (no pin)");
    expect(missing).toContain("Type: No observation\nValue: —");
    expect(missing).not.toMatch(/Adjacent OTM marks|Quote \(UTC\)/);
  });
  it("does not create a reference from invalid or absent identity evidence",()=>{
    expect(optionSurfaceReceipt({...receipt,version:0})).toBeNull();
    expect(optionSurfaceReceipt({...receipt,snapshot:NaN})).toBeNull();
    expect(optionSurfaceReceipt({...receipt,cell:{...cell,expiryTime:0,origin:"missing",value:null}})).toBeNull();
  });
});
