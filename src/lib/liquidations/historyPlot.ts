/** Use physical container width so a compact chart's type is still 11px.
 * Both the curve and its labelled price ticks use the very same projection. */
export function historyPlot(width:number,prices:number[],count:number){
 const w=Math.max(246,Math.round(Number.isFinite(width)?width:700)),narrow=w<520;
 const left=narrow?51:65,right=Math.max(left+48,w-(prices.length?(narrow?59:71):12)),top=30,bottom=narrow?161:193,timeY=bottom+32,height=timeY+13;
 const low=prices.length?Math.min(...prices):NaN,high=prices.length?Math.max(...prices):NaN;
 const mid=(top+bottom)/2,half=(bottom-top)/2,dx=(right-left)/Math.max(count,1);
 return {width:w,top,bottom,left,right,mid,half,dx,height,timeY,low,high,narrow,
  y:(v:number)=>high===low?mid:bottom-(v-low)/(high-low)*(bottom-top),
  x:(i:number)=>left+(i+.5)*dx,
  timeStride:Math.max(1,Math.ceil(54/dx)),
 };
}
