import { type LiquidationMap, type MapMode } from "./map";
import { mapPrints, printRadius, printReference, PRINT_COLORS, type Print } from "./prints";
import { clusterPrints, exposurePixels } from "./grid";
const cache=new WeakMap<LiquidationMap,Map<string,HTMLCanvasElement>>();

/** One source pixel per observation and actual price bin (lowest bin = row 0).
 * Scale/viewport never enter this cache: candles and tiles share the live yOf. */
function raster(map:LiquidationMap,mode:MapMode,gain:number){
  let variants=cache.get(map);
  if(!variants){variants=new Map();cache.set(map,variants);}
  const key=`${mode}:${gain}`, hit=variants.get(key);if(hit)return hit;
  // Do not allocate a blank time grid between widely separated observations.
  const pixels=exposurePixels(map,{start:map.timestamps[0],step:map.interval_ms,times:map.timestamps,
    columnSlot:map.timestamps.map((_,i)=>i),candles:[]},mode,gain);
  const c=document.createElement("canvas");c.width=pixels.width;c.height=pixels.height;
  c.getContext("2d")!.putImageData(pixels,0,0);
  variants.set(key,c);while(variants.size>4)variants.delete(variants.keys().next().value!);
  return c;
}
/** Price and time aligned overlay for NativeChart. Never warp a linear-price
 * texture between two log-axis endpoints: interior bins would drift off price. */
export function drawLiquidationMap(ctx:CanvasRenderingContext2D,map:LiquidationMap,xOf:(ms:number)=>number|null,yOf:(p:number)=>number|null,width:number,height:number,mode:MapMode="estimated",gain=1,opacity=.8,_annotate=false){
  const [T,B]=map.shape;
  if(mode!=="real"&&T&&B&&map.interval_ms>0){
    const edges=map.price_edges.map(yOf);
    const runs:{first:number;count:number;x:number;width:number}[]=[];
    for(let i=0;i<T;){
      const first=i++;
      // The visible chart has an affine time axis. Combine adjacent regular
      // columns, not gaps or irregular time widths, into one clipped draw per bin.
      while(i<T && map.timestamps[i]-map.timestamps[i-1]===map.interval_ms &&
        (i+1===T || map.timestamps[i+1]-map.timestamps[i]>=map.interval_ms))i++;
      const x=xOf(map.timestamps[first]);
      const end=Math.min(map.timestamps[i-1]+map.interval_ms,map.timestamps[i]??Infinity);
      const x1=xOf(end);
      if(x!=null&&x1!=null&&Number.isFinite(x)&&Number.isFinite(x1)&&x1>x&&x1>0&&x<width)
        runs.push({first,count:i-first,x,width:x1-x});
    }
    if(runs.length){
      const image=raster(map,mode,gain);
      ctx.save();ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();ctx.globalAlpha=opacity;ctx.imageSmoothingEnabled=false;
      for(let b=0;b<B;b++){
        const top=edges[b+1],bottom=edges[b];
        if(top===null||bottom===null||!Number.isFinite(top)||!Number.isFinite(bottom)||top>=height||bottom<=0||bottom<=top)continue;
        for(const r of runs)ctx.drawImage(image,r.first,b,r.count,1,r.x,top,r.width,bottom-top);
      }
      ctx.restore();
    }
  }
  if(mode==="real"||mode==="both")drawLiquidationPrints(ctx,map,xOf,yOf,width,height,{opacity:Math.min(1,.35+opacity)});
}
const printCache=new WeakMap<LiquidationMap,{prints:Print[];reference:number}>();
function cachedPrints(map:LiquidationMap){
  let hit=printCache.get(map);
  if(!hit){const prints=mapPrints(map).sort((a,b)=>b.notional-a.notional);hit={prints,reference:printReference(prints)};printCache.set(map,hit);}
  return hit;
}
/**
 * Registered liquidations as thin-outlined, half-transparent dots: a different mark from the estimated heat
 * texture, so a reported fact is never read as a model estimate. Area grows with notional (see printRadius);
 * prints of one side within a few pixels merge into one mark, and the largest marks are drawn last (on top).
 */
export function drawLiquidationPrints(ctx:CanvasRenderingContext2D,map:LiquidationMap,xOf:(ms:number)=>number|null,yOf:(p:number)=>number|null,width:number,height:number,options:{opacity?:number;side?:"long"|"short"|null;limit?:number}={}){
  const {prints,reference}=cachedPrints(map);if(!prints.length)return;
  const limit=options.limit??1500,points:{x:number;y:number;print:Print}[]=[];
  for(let k=0;k<Math.min(prints.length,limit);k++){
    const p=prints[k];if(options.side&&p.side!==options.side)continue;
    const x=xOf(p.timestamp),y=yOf(p.price);if(x==null||y==null||x<-8||x>width+8||y<-8||y>height+8)continue;
    points.push({x,y,print:p});
  }
  ctx.save();ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();ctx.globalAlpha=options.opacity??1;
  for(const m of clusterPrints(points))paintPrintMark(ctx,m.x,m.y,printRadius(m.notional,reference),m.side);
  ctx.restore();
}
/** One registered-print mark, shared by every chart: soft fill, 1 px rim in the side colour. */
export function paintPrintMark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,side:Print["side"],pixelRatio=1){
  const color=PRINT_COLORS[side];
  ctx.beginPath();ctx.arc(x,y,r*pixelRatio,0,Math.PI*2);
  ctx.fillStyle=color+(r<2.5?"d9":"73");ctx.fill();
  if(r>=2.5){ctx.lineWidth=Math.max(1,Math.round(pixelRatio));ctx.strokeStyle=color+"e6";ctx.stroke();}
}
