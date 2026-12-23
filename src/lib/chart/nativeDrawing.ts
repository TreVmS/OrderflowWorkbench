import type {NativeTool} from './nativeMath';
import {segmentDistance} from './nativeMath';
import {TOOLS} from './drawingTools';
import {anchoredVwap,pixelRows,rowPixels,type ProfileCandle,type RangeProfile} from './volumeProfile';
export {isDrawingTool} from './drawingTools';

export type DrawingAnchor={at:number;value:number};
export type NativeDrawing={id?:string;tool:NativeTool;points:DrawingAnchor[];text?:string;color?:string;width?:number;locked?:boolean;hidden?:boolean};
/** What a drawing may read from its chart: candles for VWAP/regression, a profile source for volume ranges. */
export type DrawingData={candles?:ProfileCandle[];profile?:(from:number,to:number,rows:number)=>RangeProfile;selected?:boolean;up?:string;down?:string;interval?:number};

export const DRAWING_COLORS=['#8fbaff','#2677fe','#7fb0ff','#f0465a','#e5b66b','#ac93dc','#5ad1b5','#f5f4f9'];
const BLUE='#2677fe',ROSE='#f0465a',GOLD='#e5b66b';
const FIB=[0,.236,.382,.5,.618,.786,1];
const LABELS:Partial<Record<NativeTool,string[]>>={xabcd:['X','A','B','C','D'],abcd:['A','B','C','D'],trianglepattern:['A','B','C','D'],elliott:['0','1','2','3','4','5']};

const fmt=(v:number)=>Math.abs(v)>=1000?v.toLocaleString('en-US',{maximumFractionDigits:2}):v.toPrecision(5);
const pct=(a:number,b:number)=>a?`${((b/a-1)*100).toFixed(2)}%`:'—';
export const qty=(v:number)=>{const a=Math.abs(v);return a>=1e9?`${(v/1e9).toFixed(2)}B`:a>=1e6?`${(v/1e6).toFixed(2)}M`:a>=1e3?`${(v/1e3).toFixed(1)}K`:v.toFixed(a>=10?0:2);};
export function span(ms:number){const m=Math.round(Math.abs(ms)/60000);if(m<60)return `${m}m`;const h=Math.floor(m/60);if(h<48)return `${h}h ${m%60?`${m%60}m`:''}`.trim();const d=Math.floor(h/24);return `${d}d ${h%24?`${h%24}h`:''}`.trim();}
function label(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,color:string,align:CanvasTextAlign='left'){
 const lines=text.split('\n'),w=Math.max(...lines.map(l=>ctx.measureText(l).width))+10,h=lines.length*12+6;
 const left=align==='center'?x-w/2:align==='right'?x-w:x;
 ctx.save();ctx.globalAlpha=.92;ctx.fillStyle='#0b1220';ctx.fillRect(left,y-h/2,w,h);ctx.globalAlpha=1;ctx.strokeStyle=color;ctx.lineWidth=1;ctx.strokeRect(left+.5,y-h/2+.5,w-1,h-1);
 ctx.fillStyle='#dbe7fb';ctx.textAlign='left';ctx.textBaseline='middle';lines.forEach((l,i)=>ctx.fillText(l,left+5,y-h/2+9+i*12));ctx.restore();
}
function barsBetween(data:DrawingData,a:number,b:number){const lo=Math.min(a,b),hi=Math.max(a,b),c=data.candles??[];let n=0,v=0;for(const p of c)if(p.at>=lo&&p.at<=hi){n++;v+=p.volume??0;}return {n,v};}
/** Screen segments a line-like drawing occupies (for hit tests and extended lines). */
function lineSegments(d:NativeDrawing,x:(at:number)=>number,y:(v:number)=>number,w:number):[number,number,number,number][]{
 const p=d.points.map(a=>[x(a.at),y(a.value)] as const);if(!p.length)return [];
 const [ax,ay]=p[0],[bx,by]=p.at(-1)!;
 if(d.tool==='ray'||d.tool==='extendedline'){const slope=(by-ay)/(bx-ax||.0001),right=bx>=ax?w:0;return [[d.tool==='ray'?ax:0,d.tool==='ray'?ay:ay-ax*slope,right,ay+(right-ax)*slope]];}
 if(d.tool==='parallelchannel'&&p.length>=3){const [cx,cy]=p[2],off=cy-(ay+(cx-ax)*(by-ay)/(bx-ax||.0001));return [[ax,ay,bx,by],[ax,ay+off,bx,by+off]];}
 const out:[number,number,number,number][]=[];for(let i=0;i<p.length-1;i++)out.push([p[i][0],p[i][1],p[i+1][0],p[i+1][1]]);if(p.length===1)out.push([ax,ay,ax,ay]);return out;
}
function box(d:NativeDrawing,x:(at:number)=>number,y:(v:number)=>number,h:number){
 const a=d.points[0],b=d.points.at(-1)!,x0=Math.min(x(a.at),x(b.at)),x1=Math.max(x(a.at),x(b.at));
 if(d.tool==='fixedrangevp')return {x0,x1,y0:0,y1:h};
 if(d.tool==='longposition'||d.tool==='shortposition'){const {target,stop}=position(d);const ys=[y(a.value),y(target),y(stop)];return {x0,x1,y0:Math.min(...ys),y1:Math.max(...ys)};}
 const ys=[y(a.value),y(b.value)];return {x0,x1,y0:Math.min(...ys),y1:Math.max(...ys)};
}
/** Entry, target and stop of a position tool; the stop defaults to half the target distance (R:R 2). */
export function position(d:NativeDrawing){const entry=d.points[0].value,target=d.points[1]?.value??entry,stop=d.points[2]?.value??entry-(target-entry)/2;return {entry,target,stop};}

export function hitDrawing(d:NativeDrawing,px:number,py:number,x:(at:number)=>number,y:(v:number)=>number,w:number,h:number,data:DrawingData={}):'body'|number|null{
 if(!d.points.length)return null;
 const anchors=d.tool==='longposition'||d.tool==='shortposition'?[d.points[0],d.points[1]??d.points[0],{at:d.points[0].at,value:position(d).stop}]:d.points;
 if(!['pen','highlighter'].includes(d.tool))for(let i=0;i<anchors.length;i++)if(Math.hypot(px-x(anchors[i].at),py-y(anchors[i].value))<7)return i;
 const a=d.points[0],ax=x(a.at),ay=y(a.value),near=6;
 switch(d.tool){
  case 'horizontal':return Math.abs(py-ay)<near?'body':null;
  case 'horizontalray':return px>=ax-near&&Math.abs(py-ay)<near?'body':null;
  case 'vertical':return Math.abs(px-ax)<near?'body':null;
  case 'crossline':return Math.abs(px-ax)<near||Math.abs(py-ay)<near?'body':null;
  case 'text':case 'pricenote':case 'callout':case 'flag':case 'arrowup':case 'arrowdown':return Math.abs(px-ax)<40&&Math.abs(py-ay)<16?'body':null;
  case 'anchoredvwap':{if(px<ax-near)return null;const v=anchoredVwap(data.candles??[],a.at);let best=Infinity;for(let i=1;i<v.length;i++)best=Math.min(best,segmentDistance(px,py,x(v[i-1].at),y(v[i-1].vwap),x(v[i].at),y(v[i].vwap)));return best<near?'body':null;}
  case 'rectangle':case 'datepricerange':case 'daterange':case 'pricerange':case 'fixedrangevp':case 'longposition':case 'shortposition':case 'ellipse':case 'measure':{const b=box(d,x,y,h);return px>=b.x0&&px<=b.x1&&py>=b.y0&&py<=b.y1?'body':null;}
  case 'circle':{const b=d.points.at(-1)!,r=Math.hypot(x(b.at)-ax,y(b.value)-ay),dist=Math.hypot(px-ax,py-ay);return dist<=r+near?'body':null;}
  case 'fibonacci':case 'fibextension':case 'fibtime':{const b=d.points.at(-1)!,x0=Math.min(ax,x(b.at)),x1=Math.max(ax,x(b.at));const ys=d.points.map(p=>y(p.value));return px>=x0-near&&px<=x1+near&&py>=Math.min(...ys)-near&&py<=Math.max(...ys)+near?'body':null;}
 }
 return lineSegments(d,x,y,w).some(([x1,y1,x2,y2])=>segmentDistance(px,py,x1,y1,x2,y2)<near+(d.tool==='highlighter'?5:0))?'body':null;
}

export function drawNativeDrawing(ctx:CanvasRenderingContext2D,d:NativeDrawing,x:(at:number)=>number,y:(value:number)=>number,w:number,h:number,data:DrawingData={}){
 const a=d.points[0],b=d.points.at(-1);if(!a||!b||d.hidden)return;
 const ax=x(a.at),ay=y(a.value),bx=x(b.at),by=y(b.value),color=d.color??'#8fbaff';
 ctx.save();ctx.strokeStyle=color;ctx.fillStyle=`${color}20`;ctx.lineWidth=d.tool==='highlighter'?12:d.width??1.2;ctx.font='10px ui-monospace, SFMono-Regular, monospace';ctx.textBaseline='alphabetic';
 const line=(x1:number,y1:number,x2:number,y2:number)=>{ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();};
 const dashed=(fn:()=>void)=>{ctx.setLineDash([4,4]);fn();ctx.setLineDash([]);};
 switch(d.tool){
  case 'text':ctx.fillStyle=color==='#8fbaff'?'#aecbff':color;ctx.font='12px ui-sans-serif, system-ui';ctx.fillText(d.text??'',ax,ay);break;
  case 'horizontal':line(0,ay,w,ay);ctx.fillStyle=color;ctx.textAlign='right';ctx.fillText(fmt(a.value),w-4,ay-4);break;
  case 'horizontalray':line(ax,ay,w,ay);ctx.fillStyle=color;ctx.fillText(fmt(a.value),ax+4,ay-4);break;
  case 'vertical':line(ax,0,ax,h);break;
  case 'crossline':line(ax,0,ax,h);line(0,ay,w,ay);break;
  case 'ray':case 'extendedline':for(const s of lineSegments(d,x,y,w))line(...s);break;
  case 'infoline':case 'trendangle':{line(ax,ay,bx,by);const angle=Math.atan2(ay-by,bx-ax)*180/Math.PI;if(d.tool==='trendangle'){dashed(()=>line(ax,ay,ax+60,ay));ctx.beginPath();ctx.arc(ax,ay,28,Math.min(0,-angle*Math.PI/180),Math.max(0,-angle*Math.PI/180));ctx.stroke();ctx.fillStyle=color;ctx.fillText(`${angle.toFixed(1)}°`,ax+32,ay+(angle>0?-4:12));}else{const n=barsBetween(data,a.at,b.at);label(ctx,`${fmt(b.value-a.value)} (${pct(a.value,b.value)})\n${n.n} bars · ${span(b.at-a.at)}\n${angle.toFixed(1)}°`,bx+8,by,color);}break;}
  case 'parallelchannel':{const s=lineSegments(d,x,y,w);s.forEach(v=>line(...v));if(s.length===2){ctx.beginPath();ctx.moveTo(s[0][0],s[0][1]);ctx.lineTo(s[0][2],s[0][3]);ctx.lineTo(s[1][2],s[1][3]);ctx.lineTo(s[1][0],s[1][1]);ctx.closePath();ctx.fill();dashed(()=>line(s[0][0],(s[0][1]+s[1][1])/2,s[0][2],(s[0][3]+s[1][3])/2));}break;}
  case 'rectangle':ctx.fillRect(Math.min(ax,bx),Math.min(ay,by),Math.abs(bx-ax),Math.abs(by-ay));ctx.strokeRect(ax,ay,bx-ax,by-ay);break;
  case 'measure':case 'datepricerange':case 'daterange':case 'pricerange':{
   const up=b.value>=a.value,tone=d.tool==='measure'?(up?BLUE:ROSE):color;ctx.strokeStyle=tone;ctx.fillStyle=`${tone}22`;
   ctx.fillRect(Math.min(ax,bx),Math.min(ay,by),Math.abs(bx-ax),Math.abs(by-ay));
   if(d.tool==='daterange'){line(ax,Math.min(ay,by),ax,Math.max(ay,by));line(bx,Math.min(ay,by),bx,Math.max(ay,by));dashed(()=>line(ax,(ay+by)/2,bx,(ay+by)/2));}
   else if(d.tool==='pricerange'){line(Math.min(ax,bx),ay,Math.max(ax,bx),ay);line(Math.min(ax,bx),by,Math.max(ax,bx),by);dashed(()=>line((ax+bx)/2,ay,(ax+bx)/2,by));}
   else ctx.strokeRect(ax,ay,bx-ax,by-ay);
   const n=barsBetween(data,a.at,b.at),parts=d.tool==='daterange'?[`${n.n} bars · ${span(b.at-a.at)}`,`Vol ${qty(n.v)}`]:d.tool==='pricerange'?[`${fmt(b.value-a.value)} (${pct(a.value,b.value)})`]:[`${fmt(b.value-a.value)} (${pct(a.value,b.value)})`,`${n.n} bars · ${span(b.at-a.at)}`,...(n.v>0?[`Vol ${qty(n.v)}`]:[])];
   label(ctx,parts.join('\n'),(ax+bx)/2,up?Math.min(ay,by)-24:Math.max(ay,by)+24,tone,'center');break;}
  case 'longposition':case 'shortposition':{
   const {entry,target,stop}=position(d),x0=Math.min(ax,bx),x1=Math.max(ax,bx,ax+60),ye=y(entry),yt=y(target),ys=y(stop);
   ctx.fillStyle=`${BLUE}30`;ctx.fillRect(x0,Math.min(ye,yt),x1-x0,Math.abs(yt-ye));ctx.fillStyle=`${ROSE}30`;ctx.fillRect(x0,Math.min(ye,ys),x1-x0,Math.abs(ys-ye));
   ctx.strokeStyle='#dbe7fb';line(x0,ye,x1,ye);
   const rr=Math.abs(entry-stop)>0?Math.abs(target-entry)/Math.abs(entry-stop):0;
   label(ctx,`Target ${fmt(target)} (${pct(entry,target)})`,(x0+x1)/2,yt+(yt<ye?-12:12),BLUE,'center');
   label(ctx,`Stop ${fmt(stop)} (${pct(entry,stop)})`,(x0+x1)/2,ys+(ys<ye?-12:12),ROSE,'center');
   label(ctx,`${d.tool==='longposition'?'Long':'Short'} ${fmt(entry)} · R:R ${rr.toFixed(2)}`,(x0+x1)/2,ye,'#dbe7fb','center');break;}
  case 'ellipse':ctx.beginPath();ctx.ellipse((ax+bx)/2,(ay+by)/2,Math.max(1,Math.abs(bx-ax)/2),Math.max(1,Math.abs(by-ay)/2),0,0,Math.PI*2);ctx.fill();ctx.stroke();break;
  case 'circle':ctx.beginPath();ctx.arc(ax,ay,Math.max(1,Math.hypot(bx-ax,by-ay)),0,Math.PI*2);ctx.fill();ctx.stroke();break;
  case 'triangle':ctx.beginPath();ctx.moveTo((ax+bx)/2,ay);ctx.lineTo(bx,by);ctx.lineTo(ax,by);ctx.closePath();ctx.fill();ctx.stroke();break;
  case 'fibonacci':case 'fibextension':case 'fibfan':case 'fibtime':case 'fibchannel':{
   const three=d.points.length>=3,c=d.points[2];
   if(d.tool==='fibextension'&&three){line(ax,ay,x(d.points[1].at),y(d.points[1].value));line(x(d.points[1].at),y(d.points[1].value),x(c.at),y(c.value));const x0=x(c.at),x1=Math.max(x0+80,bx);for(const r of [0,.382,.618,1,1.272,1.618,2.618]){const v=c.value+(d.points[1].value-a.value)*r,py=y(v);line(x0,py,x1,py);ctx.fillStyle=color;ctx.fillText(`${r} · ${fmt(v)}`,x0+3,py-3);}break;}
   if(d.tool==='fibchannel'&&three){const s=lineSegments({...d,tool:'parallelchannel'},x,y,w);if(s.length===2){const off=s[1][1]-s[0][1];for(const r of [0,.382,.618,1,1.618]){line(s[0][0],s[0][1]+off*r,s[0][2],s[0][3]+off*r);ctx.fillStyle=color;ctx.fillText(String(r),s[0][2]+3,s[0][3]+off*r);}}break;}
   const ratios=d.tool==='fibextension'?[0,1,1.618,2,2.618]:d.tool==='fibtime'?[0,1,2,3,5,8,13]:FIB;
   for(const ratio of ratios){if(d.tool==='fibtime'){const px=ax+(bx-ax)*ratio;line(px,0,px,h);ctx.fillStyle=color;ctx.fillText(String(ratio),px+3,12);}else if(d.tool==='fibfan'){line(ax,ay,bx,ay+(by-ay)*ratio);}else if(d.tool==='fibchannel'){line(ax,ay,bx,by);}else{const py=ay+(by-ay)*ratio;line(ax,py,bx,py);ctx.fillStyle='#adc6eb';ctx.fillText(`${ratio} · ${fmt(a.value+(b.value-a.value)*ratio)}`,Math.min(ax,bx)+3,py-3);}}
   break;}
  case 'regression':{
   const rows=(data.candles??[]).filter(p=>p.at>=Math.min(a.at,b.at)&&p.at<=Math.max(a.at,b.at)&&p.close!=null&&Number.isFinite(p.close));
   if(rows.length>=3){const times=rows.map(p=>(p.at-a.at)/60000),values=rows.map(p=>p.close!),meanT=times.reduce((s,v)=>s+v,0)/rows.length,meanV=values.reduce((s,v)=>s+v,0)/rows.length;
    const denominator=times.reduce((s,t)=>s+(t-meanT)**2,0),slope=denominator?times.reduce((s,t,i)=>s+(t-meanT)*(values[i]-meanV),0)/denominator:0;
    const fit=(at:number)=>meanV+slope*((at-a.at)/60000-meanT),sigma=Math.sqrt(values.reduce((s,v,i)=>s+(v-fit(rows[i].at))**2,0)/(rows.length-2));
    for(const offset of [-2,0,2])line(ax,y(fit(a.at)+offset*sigma),bx,y(fit(b.at)+offset*sigma));
   }else line(ax,ay,bx,by);break;}
  case 'abcd':case 'xabcd':case 'trianglepattern':case 'elliott':{
   const p=d.points.map(q=>[x(q.at),y(q.value)] as const);
   if(d.tool==='xabcd'&&p.length>=3){ctx.beginPath();ctx.moveTo(...p[0]);ctx.lineTo(...p[1]);ctx.lineTo(...p[2]);ctx.closePath();ctx.fill();if(p.length>=5){ctx.beginPath();ctx.moveTo(...p[2]);ctx.lineTo(...p[3]);ctx.lineTo(...p[4]);ctx.closePath();ctx.fill();}}
   if(d.tool==='trianglepattern'&&p.length>=4){ctx.beginPath();p.forEach((q,i)=>i?ctx.lineTo(...q):ctx.moveTo(...q));ctx.closePath();ctx.fill();dashed(()=>{line(...p[0],...p[2]);line(...p[1],...p[3]);});}
   ctx.beginPath();p.forEach((q,i)=>i?ctx.lineTo(...q):ctx.moveTo(...q));ctx.stroke();
   const names=LABELS[d.tool]??[];p.forEach((q,i)=>{const peak=i>0&&i<p.length-1?q[1]<Math.min(p[i-1][1],p[i+1][1]):i===0?q[1]<(p[1]?.[1]??q[1]):q[1]<p[i-1][1];label(ctx,names[i]??'',q[0],q[1]+(peak?-14:14),color,'center');});
   if(d.tool==='abcd'&&d.points.length===4){const ab=d.points[1].value-d.points[0].value,cd=d.points[3].value-d.points[2].value;if(ab)label(ctx,`CD/AB ${(Math.abs(cd/ab)).toFixed(3)}`,(p[2][0]+p[3][0])/2,(p[2][1]+p[3][1])/2,color,'center');}
   break;}
  case 'anchoredvwap':{
   const v=anchoredVwap(data.candles??[],a.at);if(v.length){
    ctx.fillStyle=`${GOLD}14`;ctx.beginPath();v.forEach((q,i)=>i?ctx.lineTo(x(q.at),y(q.upper)):ctx.moveTo(x(q.at),y(q.upper)));[...v].reverse().forEach(q=>ctx.lineTo(x(q.at),y(q.lower)));ctx.closePath();ctx.fill();
    ctx.strokeStyle=d.color??GOLD;ctx.lineWidth=d.width??1.5;ctx.beginPath();v.forEach((q,i)=>i?ctx.lineTo(x(q.at),y(q.vwap)):ctx.moveTo(x(q.at),y(q.vwap)));ctx.stroke();
    const tail=v.at(-1)!;ctx.fillStyle=d.color??GOLD;ctx.fillText(`AVWAP ${fmt(tail.vwap)}`,Math.min(w-90,x(tail.at)+4),y(tail.vwap)-4);
   }
   ctx.fillStyle=d.color??GOLD;ctx.beginPath();ctx.arc(v.length?x(v[0].at):ax,v.length?y(v[0].vwap):ay,3,0,Math.PI*2);ctx.fill();break;}
  case 'fixedrangevp':{
   const x0=Math.min(ax,bx),x1=Math.max(ax,bx),width=Math.max(1,x1-x0);
   ctx.fillStyle='#2677fe0b';ctx.fillRect(x0,0,width,h);ctx.strokeStyle='#7fb0ff55';dashed(()=>{line(x0,0,x0,h);line(x1,0,x1,h);});
   const p=data.profile?.(Math.min(a.at,b.at),Math.max(a.at,b.at),Math.max(24,Math.round(h/4)));
   if(p&&p.rows.length&&p.maxRow>0){
    const bands=pixelRows(p,y,rowPixels(p,y),0,h),max=Math.max(...bands.map(r=>r.up+r.down)),barW=Math.max(24,width*.32);
    for(const r of bands){const up=r.up/max*barW,down=r.down/max*barW,alpha=r.poc?.95:r.inValue?.62:.3;ctx.fillStyle=`rgba(38,119,254,${alpha})`;ctx.fillRect(x0,r.y0,up,Math.max(1,r.y1-r.y0-1));ctx.fillStyle=`rgba(240,70,90,${alpha})`;ctx.fillRect(x0+up,r.y0,down,Math.max(1,r.y1-r.y0-1));}
    if(p.poc!=null){ctx.strokeStyle=GOLD;ctx.lineWidth=1.2;line(x0,y(p.poc),x1,y(p.poc));}
    ctx.strokeStyle='#7fb0ff88';ctx.lineWidth=1;dashed(()=>{if(p.vah!=null)line(x0,y(p.vah),x1,y(p.vah));if(p.val!=null)line(x0,y(p.val),x1,y(p.val));});
    const up=p.rows.reduce((s,r)=>s+r.up,0);
    label(ctx,`VP ${qty(p.total)} · ${p.bars} bars\nPOC ${p.poc!=null?fmt(p.poc):'—'} · VA ${p.val!=null?fmt(p.val):'—'}–${p.vah!=null?fmt(p.vah):'—'}\nUp ${p.total?(up/p.total*100).toFixed(0):0}%`,x0+4,18,'#7fb0ff');
   }else label(ctx,'VP · no volume in range',x0+4,18,'#7fb0ff');
   break;}
  case 'pricenote':{ctx.fillStyle=color;ctx.beginPath();ctx.arc(ax,ay,2.5,0,Math.PI*2);ctx.fill();label(ctx,d.text&&d.text!=='Note'?`${d.text} · ${fmt(a.value)}`:fmt(a.value),ax+8,ay,color);break;}
  case 'callout':{ctx.beginPath();ctx.moveTo(ax,ay);ctx.lineTo(ax+14,ay-16);ctx.stroke();label(ctx,d.text??'',ax+14,ay-24,color);break;}
  case 'flag':{ctx.strokeStyle=color;line(ax,ay,ax,ay-22);ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(ax,ay-22);ctx.lineTo(ax+14,ay-22);ctx.lineTo(ax+10,ay-17);ctx.lineTo(ax+14,ay-12);ctx.lineTo(ax,ay-12);ctx.closePath();ctx.fill();break;}
  case 'arrowup':case 'arrowdown':{const dir=d.tool==='arrowup'?1:-1,tone=d.color??(dir>0?BLUE:ROSE);ctx.fillStyle=tone;ctx.beginPath();ctx.moveTo(ax,ay);ctx.lineTo(ax+7,ay+dir*9);ctx.lineTo(ax+3,ay+dir*9);ctx.lineTo(ax+3,ay+dir*18);ctx.lineTo(ax-3,ay+dir*18);ctx.lineTo(ax-3,ay+dir*9);ctx.lineTo(ax-7,ay+dir*9);ctx.closePath();ctx.fill();break;}
  case 'zoom':ctx.fillStyle='#7fb0ff14';ctx.fillRect(Math.min(ax,bx),0,Math.abs(bx-ax),h);ctx.strokeStyle='#7fb0ff';dashed(()=>ctx.strokeRect(Math.min(ax,bx),0,Math.abs(bx-ax),h));break;
  default:{if(d.tool==='highlighter')ctx.globalAlpha=.3;ctx.beginPath();d.points.forEach((p,i)=>i?ctx.lineTo(x(p.at),y(p.value)):ctx.moveTo(x(p.at),y(p.value)));ctx.stroke();ctx.globalAlpha=1;if(d.tool==='arrow'){const angle=Math.atan2(by-ay,bx-ax);line(bx,by,bx-9*Math.cos(angle-.4),by-9*Math.sin(angle-.4));line(bx,by,bx-9*Math.cos(angle+.4),by-9*Math.sin(angle+.4));}}
 }
 if(data.selected){
  const anchors=d.tool==='longposition'||d.tool==='shortposition'?[d.points[0],d.points[1]??d.points[0],{at:d.points[0].at,value:position(d).stop}]:['pen','highlighter'].includes(d.tool)?[a,b]:d.points;
  ctx.setLineDash([]);ctx.lineWidth=1.5;for(const p of anchors){ctx.fillStyle='#070b12';ctx.strokeStyle='#7fb0ff';ctx.beginPath();ctx.arc(x(p.at),y(p.value),4,0,Math.PI*2);ctx.fill();ctx.stroke();}
 }
 ctx.restore();
}

/** Points a tool still needs before it is complete (for click-by-click placement). */
export const pointsNeeded=(tool:NativeTool)=>TOOLS[tool].points;
