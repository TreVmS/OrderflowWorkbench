import type {FootprintEngine,FpBar} from "./footprint";
import {density,limitLabels,limitRows,type LiveDepth} from "./limitLayer";
import {qty} from "@/lib/chart/nativeDrawing";
import type {FootprintPrefs} from "@/components/footprint/prefs";

type Plot = {from:number;to:number;top:number;w:number;h:number;pointerY?:number|null;x:(t:number)=>number;y:(p:number)=>number};
type Data = {step:number;engine:FootprintEngine|null;prefs:FootprintPrefs;depth?:LiveDepth;sensitivity:number;venue:number;ru:boolean};
export class ChartFlow{
 private listeners=new Set<()=>void>();
 private frame:Data|null=null;
 subscribe(f:()=>void){this.listeners.add(f);return ()=>{this.listeners.delete(f);};}
 set(data:Data|null){this.frame=data;for(const f of this.listeners)f();}
 paint(ctx:CanvasRenderingContext2D,p:Plot){
   if(!this.frame||p.to<=p.from||p.w<=0)return;
   const {step,engine,prefs,depth,sensitivity,venue,ru}=this.frame;
   const n=(p.to-p.from)/step,px=p.w/n;
   ctx.save();
   ctx.font="10px ui-monospace,monospace";
   ctx.textBaseline="middle";
   if(engine?.isLoaded&&engine.settings.tfMinutes*60000===step){
     const bars=engine.bars();
     const detail=visibleClusters(bars,p.from,p.to);
     if(px>=5){
       for(const bar of detail)cluster(ctx,p,engine,prefs,bar,Math.min(172,px*.91));
       const o=prefs.overlays;
       if(o.nakedPoc&&px>=35)for(const poc of engine.nakedPocs().slice(-6)){
         const py=p.y(poc.price);
         if(poc.t>p.to||py<p.top||py>p.top+p.h)continue;
         ctx.strokeStyle="#ffd48488";ctx.setLineDash([2,3]);
         ctx.beginPath();ctx.moveTo(Math.max(0,p.x(poc.t)),py);ctx.lineTo(p.w,py);ctx.stroke();ctx.setLineDash([]);
       }
       const mark=(ts:number,price:number,size:number,side:number,liq:boolean)=>{
         const t=Math.floor(ts/step)*step;
         if(t<p.from||t>p.to)return;
         const y=p.y(price);if(!Number.isFinite(y))return;
         ctx.fillStyle=liq?"#f5b757":side>0?"#4fe2bbab":"#ff6c89ab";
         const r=Math.min(8,2+Math.log1p(size));
         if(liq)ctx.fillRect(p.x(t)-2,y-2,4,4);
         else{ctx.beginPath();ctx.arc(p.x(t),y,r,0,Math.PI*2);ctx.fill();}
       };
       if(o.bigTrades)for(const a of engine.bigTrades)mark(a.ts,a.price,a.qty,a.side,false);
       if(o.liquidations)for(const a of engine.liquidations)if(a.venue===venue)mark(a.ts,a.price,a.qty,a.side,true);
     }
   }
   if(depth){
     const filter=density(step,n,sensitivity);
     const drawn=limitRows(depth,Date.now(),p.y,p.top,p.h,filter);
     // These are current price references, not order lifetimes or trades.
     // Each guide originates at the same canvas y as a candle at this price.
     // Group paths by side/weight so dense sub-pixel quotes blend once and
     // cannot build an opaque wall over the candles. Never nudge prices to fit text.
     for(const side of ["bid","ask"] as const)for(const prominent of [false,true]){
       ctx.beginPath();
       ctx.strokeStyle=side==="bid"?(prominent?"#4ad8c698":"#4ad8c62c"):(prominent?"#ff8b9b98":"#ff8b9b2c");
       ctx.lineWidth=prominent?1.2:.7;ctx.setLineDash(prominent?[5,4]:[2,5]);
       for(const item of drawn)if(item.row.side===side&&item.prominent===prominent){
         ctx.moveTo(0,item.py);ctx.lineTo(p.w,item.py);
       }
       ctx.stroke();
     }
     ctx.setLineDash([]);ctx.textAlign="left";
     for(const {row,py} of limitLabels(drawn,p.top,p.top+p.h,p.pointerY??null)){
       const bid=row.side==="bid",name=bid?"BID":"ASK";
       const caption=name+" "+Number(row.price.toPrecision(10))+" · "+qty(row.amount)+(row.multiple!==null?" · "+row.multiple.toFixed(1)+"×":"");
       const tw=Math.min(p.w-8,ctx.measureText(caption).width+8);if(tw<36)continue;
       ctx.fillStyle="#09121bef";ctx.fillRect(4,py-6,tw,12);
       ctx.fillStyle=bid?"#86dfce":"#ffaab4";ctx.fillText(caption,8,py,tw-8);
     }
   }
   ctx.restore();
 }
}
/** Show a percent of a reported amount, never an exchange-wide fill/capture rate. */
export function cellDetailLabel(b:FpBar,ru:boolean){
 const d=b.priceDetail;
 if(d?.conflict)return ru?"объёмы источников расходятся":"reported totals disagree";
 if(d?.share!=null)return `${Math.round(d.share*100)}% `+(ru?"объёма закрытых минут":"of closed-minute volume");
 const base=ru?"наблюдаемые ячейки":"observed cells";
 return d?.known?`${base} · ${ru?"минутных сумм":"minute totals"} ${d.known}/${d.expected}`:base;
}
export function visibleClusters(bars:FpBar[],from:number,to:number){
 const result:FpBar[]=[];
 // Minute totals have no per-price information. Only observed cells qualify.
 for(let i=bars.length-1;i>=0;i--){
   const a=bars[i];
   if(a.tEnd<=from)break;
   if(a.t>to||a.summaryOnly||!a.cells.length)continue;
   result.push(a);
 }
 return result;
}
function cluster(ctx:CanvasRenderingContext2D,p:Plot,e:FootprintEngine,prefs:FootprintPrefs,b:FpBar,width:number){
 const cx=p.x(b.t),half=width/2,left=cx-half,over=prefs.overlays;
 if(cx+half<0||cx-half>p.w)return;
 ctx.textAlign="center";
 let last=-Infinity;
 for(const cell of b.cells){
   const py=p.y(cell.price),height=Math.abs(p.y(cell.price+e.rowStep)-py);
   if(!Number.isFinite(py+height)||py<p.top-height||py>p.top+p.h+height)continue;
   const top=py-height/2,dh=Math.max(1,height-.7);
   const total=cell.sell+cell.buy,delta=cell.buy-cell.sell;
   const strong=cell.buyImb||cell.sellImb;
   const a=Math.min(1,total/Math.max(Number.EPSILON,b.maxCellVolume));
   const va=over.valueArea&&cell.level>=b.valLevel&&cell.level<=b.vahLevel;
   const bidAsk=prefs.cellMode==="bidask";
   const text=bidAsk?qty(cell.sell)+" × "+qty(cell.buy):prefs.cellMode==="delta"?(delta>0?"+":"")+qty(delta):qty(total);
   ctx.fillStyle="#080e18ea";ctx.fillRect(left,top,width,dh);
   const side=(buy:boolean,fraction:number)=>{
     const w=half*fraction;
     ctx.fillStyle=buy?"#1eac94aa":"#c34966aa";ctx.fillRect(buy?cx:cx-w,top,w,dh);
   };
   if(bidAsk){
     const scale=Math.max(b.maxCellSide,Number.EPSILON);
     side(false,cell.sell/scale);side(true,cell.buy/scale);
   }else{
     ctx.fillStyle=delta>=0?"#21977f":"#c1506d";ctx.globalAlpha=.18+.62*a;
     ctx.fillRect(left,top,prefs.cellMode==="profile"?width*a:width,dh);ctx.globalAlpha=1;
   }
   if(va){ctx.fillStyle="#819de226";ctx.fillRect(left,top,width,dh);}
   if(over.stacked&&b.stacked.some(s=>cell.level>=s.loLevel&&cell.level<=s.hiLevel)){
     ctx.fillStyle=cell.buyImb?"#88fad7":"#ffa9bb";ctx.fillRect(left,top,2,dh);
   }
   if(over.poc&&cell.level===b.pocLevel){ctx.strokeStyle="#efbd68";ctx.strokeRect(left+.5,top+.5,width-1,Math.max(1,dh-1));}
   if(over.absorption&&cell.absorption||over.unfinished&&((cell.level===b.hiLevel&&b.unfinishedHigh)||(cell.level===b.loLevel&&b.unfinishedLow))){
     ctx.fillStyle=cell.absorption?"#d1abff":"#ffd68b";ctx.fillRect(cx+half-3,top,3,Math.max(3,dh));
   }
   if(py-last>=11&&height>=9.5&&width>=(bidAsk?63:32)){
     ctx.fillStyle=strong&&over.imbalances?(cell.buyImb?"#99ffdf":"#ffb6c4"):"#f2f6ff";
     ctx.fillText(text,cx,py,width-4);last=py;
   }
 }
 if(width>50&&over.stats){
   const py=p.y(b.low)+15;
   if(py+10<p.top+p.h&&py>p.top){
     ctx.fillStyle=b.delta<0?"#ff93aa":"#70e9c8";ctx.fillText("Δ "+qty(b.delta),cx,py,width-4);
     if(over.cvd)ctx.fillText("Σ "+qty(b.cvd),cx,py+12,width-4);
   }
 }
}
