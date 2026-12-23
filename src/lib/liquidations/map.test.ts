import { describe,it,expect } from "vitest";
import { decodeMap,mapCell,lowerBound,type WireMap } from "./map";
function source():WireMap{
 const arr=new Float32Array(128).fill(100),str=Buffer.from(arr.buffer).toString("base64");
 return {symbol:"BTCUSDT",model:"test",version:"1",range:"24h",computeBackend:"cuda",computed_ms:1,as_of:2000,generated_at:2000,current_price:60000,interval_ms:1000,timestamps:[1000,2000],price_edges:Array.from({length:65},(_,i)=>50000+i*1000),shape:[2,64],encoding:"base64-float32-le-time-major",tiles:Object.fromEntries(["long","short","confidence","real_long","real_short","real_unknown"].map(k=>[k,k==="confidence"?Buffer.from(new Float32Array(128).fill(.5).buffer).toString("base64"):str])),zones:[],candles:[],venues:[],exposure:[],diagnostics:{calibrated:false,walk_forward_prints:0,zone_capture_notional_fraction:null,validation_state:"insufficient_prints"},warnings:[]};
}
describe("Liquidation tiles",()=>{
 it("selects the exact price boundary and refuses extrapolation",()=>{const m=decodeMap(source());expect(mapCell(m,1000,50000)).not.toBeNull();expect(mapCell(m,1000,114000)).toBeNull();expect(mapCell(m,5001,60000)).toBeNull();});
 it("rejects quality scores above one",()=>{const s=source();s.tiles.confidence=s.tiles.long;expect(()=>decodeMap(s)).toThrow("Invalid map value");});
 it("decodes correct little endian values and independent layers",()=>{const m=decodeMap(source());expect(m.tiles.long[0]).toBe(100);expect(m.tiles.long).not.toBe(m.tiles.real_long);});
 it("rejects incomplete tiles and malformed coordinates",()=>{const s=source();s.tiles.long="";expect(()=>decodeMap(s)).toThrow();s.tiles.long=source().tiles.long;s.timestamps=[2000,1000];expect(()=>decodeMap(s)).toThrow();});
 it("keeps uncertain prior independent from identified exposure",()=>{const s=source();s.tiles.prior_long=s.tiles.long;s.tiles.prior_short=s.tiles.short;const m=decodeMap(s);expect(m.tiles.prior_long[0]).toBe(100);expect(m.tiles.prior_long).not.toBe(m.tiles.long);});
 it("does not report hover exposure inside an unobserved interval or at the exclusive right boundary",()=>{
   const w=source();w.timestamps=[1000,4000];w.as_of=4000;const m=decodeMap(w);
   expect(mapCell(m,1999,60000)?.asOf).toBe(1000);expect(mapCell(m,2000,60000)).toBeNull();
   expect(mapCell(m,3999,60000)).toBeNull();expect(mapCell(m,4000,60000)?.asOf).toBe(4000);
   expect(mapCell(m,5000,60000)).toBeNull();
 });
 it("never returns a future snapshot",()=>{const m=decodeMap(source());expect(mapCell(m,999,60000)).toBeNull();expect(mapCell(m,1500,60000)?.asOf).toBe(1000);expect(lowerBound([1,2,3],2)).toBe(1);});
});
