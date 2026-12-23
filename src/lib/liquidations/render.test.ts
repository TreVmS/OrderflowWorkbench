import {it,expect,vi} from "vitest";
import {drawLiquidationMap} from "./render";
import type {LiquidationMap} from "./map";
it("does not widen dense time columns into an opaque overlapping wall",()=>{
 const raster={width:0,height:0,getContext:()=>({createImageData:(w:number,h:number)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:()=>{}})};
 vi.stubGlobal("document",{createElement:()=>raster});
 const map={shape:[2,64],timestamps:[1000,2000],interval_ms:1000,as_of:2000,price_edges:Array.from({length:65},(_,i)=>100*Math.exp(i/100)),tiles:{long:new Float32Array(128).fill(100),short:new Float32Array(128),confidence:new Float32Array(128).fill(.5),real_long:new Float32Array(128),real_short:new Float32Array(128),real_unknown:new Float32Array(128)}} as unknown as LiquidationMap;
 const calls:unknown[][]=[];const ctx={save(){},restore(){},beginPath(){},rect(){},clip(){},drawImage(...args:unknown[]){calls.push(args);}} as unknown as CanvasRenderingContext2D;
 drawLiquidationMap(ctx,map,t=>t/10000,p=>200-p,10,100);
 expect(calls.length).toBeGreaterThan(0);for(const args of calls){expect(args[5]).toBe(.1);expect(args[7]).toBeCloseTo(.2);/* Two 0.1px columns, no artificial overlap */}
 vi.unstubAllGlobals();
});
it("keeps registered prints out of the estimated texture and draws them as separate markers",()=>{
 const raster={width:0,height:0,getContext:()=>({createImageData:(w:number,h:number)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:()=>{}})};
 vi.stubGlobal("document",{createElement:()=>raster});
 const map={shape:[2,64],timestamps:[1000,2000],interval_ms:1000,as_of:2000,price_edges:Array.from({length:65},(_,i)=>100+i),tiles:{long:new Float32Array(128),short:new Float32Array(128),confidence:new Float32Array(128),real_long:new Float32Array(128),real_short:new Float32Array(128),real_unknown:new Float32Array(128)},events:[{timestamp:1500,price:120,reported_price:120,price_kind:"execution",reference_kind:"execution",exchange:"binance",position_side:"long",quantity:2}]} as unknown as LiquidationMap;
 const draws:unknown[][]=[],arcs:unknown[][]=[];
 const ctx={save(){},restore(){},beginPath(){},rect(){},clip(){},fill(){},stroke(){},drawImage(...a:unknown[]){draws.push(a);},arc(...a:unknown[]){arcs.push(a);}} as unknown as CanvasRenderingContext2D;
 drawLiquidationMap(ctx,map,t=>t/10,p=>200-p,400,200,"real");
 expect(draws).toHaveLength(0);expect(arcs.length).toBeGreaterThan(0);expect(arcs[0][0]).toBe(150);expect(arcs[0][1]).toBe(80);
 arcs.length=0;drawLiquidationMap(ctx,map,t=>t/10,p=>200-p,400,200,"estimated");
 expect(arcs).toHaveLength(0);expect(draws.length).toBeGreaterThan(0);
 vi.unstubAllGlobals();
});
it("maps every irregular price edge through the active linear/log axis and leaves absent time intervals transparent",()=>{
 const raster={width:0,height:0,getContext:()=>({putImageData(){}})};
 vi.stubGlobal("document",{createElement:()=>raster});
 try {
   // Deliberately not uniform in price OR log-price. One timestamp is absent.
   const map={shape:[3,4],timestamps:[0,1000,4000],as_of:4000,interval_ms:1000,price_edges:[10,13,48,90,100],
     tiles:{long:new Float32Array(12).fill(5),short:new Float32Array(12),confidence:new Float32Array(12).fill(1)}} as unknown as LiquidationMap;
   for(const atPrice of [(p:number)=>130-p,(p:number)=>42*(Math.log(100)-Math.log(p))+10]){
     const draws:number[][]=[];
     const ctx={save(){},restore(){},beginPath(){},rect(){},clip(){},drawImage(_img:unknown,...p:number[]){draws.push(p);}} as unknown as CanvasRenderingContext2D;
     drawLiquidationMap(ctx,map,t=>t/10,atPrice,600,200);
     expect(draws).toHaveLength(8);
     for(const [srcX,bin,cols,srcH,dstX,y,width,height] of draws){
       expect(srcH).toBe(1);expect(y).toBeCloseTo(atPrice(map.price_edges[bin+1]),10);
       expect(y+height).toBeCloseTo(atPrice(map.price_edges[bin]),10);
       expect([srcX,cols,dstX,width]).toEqual(srcX===0?[0,2,0,200]:[2,1,400,100]);
     }
   }
 } finally {vi.unstubAllGlobals();}
});
