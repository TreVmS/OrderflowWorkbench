import {lowerBound,validCandle,type NativeCandle} from "./nativeMath";

type Body=NativeCandle&{open:number;high:number;low:number;close:number};
export function candlePaintWindow(source:NativeCandle[],times:number[],from:number,to:number,width:number,step:number){
 const start=Math.max(0,lowerBound(times,from)-1),end=Math.min(source.length,lowerBound(times,to)+1);
 const dense=width>0&&to>from&&end-start>2*width;
 const bars:Body[]=[];let tail:Body|undefined,previous=-Infinity,lastCol=NaN,maxVolume=1,compressed=false;
 for(let i=start;i<end;i++){
  const p=source[i];
  if(!validCandle(p)){previous=-Infinity;continue;}
  if(p.at>=from&&p.at<=to)tail=p;
  const volume=typeof p.volume==="number"&&Number.isFinite(p.volume)&&p.volume>=0?p.volume:undefined;
  if(volume!=null)maxVolume=Math.max(maxVolume,volume);
  if(!dense){bars.push(p);continue;}
  const col=Math.floor((p.at-from)*width/(to-from));
  if(col!==lastCol||p.at-previous>step*1.5||!bars.length){
   // Observations on opposite sides of a hole must not form one visual candle,
   // even when a far-zoomed chart maps them to the same horizontal pixel.
   bars.push({...p,volume});
  }else{
   const group=bars[bars.length-1];
   group.at=p.at;group.high=Math.max(group.high,p.high);group.low=Math.min(group.low,p.low);group.close=p.close;
   if(volume!=null)group.volume=Math.max(group.volume??0,volume);
   compressed=true;
  }
  previous=p.at;lastCol=col;
 }
 return {bars,tail,maxVolume,compressed};
}
