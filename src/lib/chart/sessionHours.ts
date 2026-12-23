import {SESSIONS,sessionName,type SessionId} from "./sessionProfile";
const DAY=86_400_000, HOUR=3_600_000;
type Segment={id:SessionId;left:number;right:number;opens:boolean;closes:boolean;color:string;label:string};
export function visibleSessions(from:number,to:number,width:number,ru=false):Segment[]{
  const span=to-from;
  if(![span,from,to,width].every(Number.isFinite)||span<=0||width<1||width*DAY/span<5||span>400*DAY)return [];
  const out:Segment[]=[];
  // These conventions use a fixed UTC calendar. A 14:30 boundary need not
  // coincide with a candle, or even have an observation on either side.
  for(let i=0,day=Math.floor(from/DAY)*DAY;day<to && i<402;day+=DAY,i++){
    for(const s of SESSIONS){
      const start=day+s.startH*HOUR,end=day+s.endH*HOUR;
      if(end<=from||start>=to)continue;
      const left=Math.max(0,(start-from)*width/span),right=Math.min(width,(end-from)*width/span);
      const name=sessionName(s.id,ru);
      const space=right-left;
      const label=start<from||space<24?"":space>name.length*6.5+12?name:name.slice(0,2);
      out.push({id:s.id,left,right,opens:start>=from,closes:end<=to,color:s.color,label});
    }
  }
  return out;
}

export function paintSessions(ctx:CanvasRenderingContext2D,segments:Segment[],top:number,height:number){
  ctx.save();
  ctx.font="10px ui-monospace, monospace";
  ctx.textAlign="left";
  const y=top+height-2;
  let lastBoundary=-10;
  for(const s of segments){
    const width=s.right-s.left;
    ctx.fillStyle=s.color+"0.54)";
    ctx.fillRect(s.left,y,Math.max(.5,width-Math.min(1,width*.12)),2);
    if(s.opens&&width>=10&&s.left-lastBoundary>=5){
      ctx.fillStyle=s.color+"0.15)";
      ctx.fillRect(Math.round(s.left),top,1,height-2);
      lastBoundary=s.left;
    }
    if(s.closes && width>=10 && s.id==="us"){
      ctx.fillStyle=s.color+"0.13)";ctx.fillRect(Math.round(s.right)-1,top,1,height-2);
    }
    if(s.label){ctx.fillStyle=s.color+"0.84)";ctx.fillText(s.label,s.left+5,y-5);}
  }
  ctx.restore();
}

export function chartClock(timeZone:string){
  if(timeZone==="UTC")return (at:number)=>new Date(at).toISOString().slice(5,16).replace("T"," ");
  let fmt:Intl.DateTimeFormat;
  try{fmt=new Intl.DateTimeFormat("en-GB",{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone});}
  catch{return (at:number)=>new Date(at).toISOString().slice(5,16).replace("T"," ");}
  const cache=new Map<number,string>();
  return (at:number)=>{
    const minute=Math.floor(at/60000);
    const hit=cache.get(minute);
    if(hit)return hit;
    const parts:Record<string,string>={};
    for(const part of fmt.formatToParts(at))parts[part.type]=part.value;
    const label=parts.month+"-"+parts.day+" "+parts.hour+":"+parts.minute;
    if(cache.size>256)cache.clear();
    cache.set(minute,label);
    return label;
  };
}
/** The selected historical UTC day owns the schedule. Using the newest loaded
 * bar for a panned viewport would show today's DST offset on older sessions. */
export function sessionViewportDay(from:number,to:number){
  const center=from+(to-from)/2;
  return Number.isFinite(center)&&to>from&&Math.abs(center)<8.63e15?Math.floor(center/DAY)*DAY:null;
}
export function sessionTimes(at:number,zone:string,ru=false){
  const day=Math.floor(at/DAY)*DAY;
  let actualZone=zone;
  if(zone!=="UTC"){
    try{actualZone=new Intl.DateTimeFormat("en-GB",{timeZone:zone}).resolvedOptions().timeZone;}
    catch{actualZone="UTC";}
  }
  const f=chartClock(actualZone),calendar=new Date(day).toISOString().slice(0,10),mmdd=calendar.slice(5);
  const local=(ts:number)=>{const label=f(ts);return label.startsWith(mmdd+" ")?label.slice(6):label;};
  return calendar+" UTC · "+SESSIONS.map(s=>sessionName(s.id,ru)+" "+local(day+s.startH*HOUR)+"–"+local(day+s.endH*HOUR)).join(" · ")+" · "+actualZone;
}
export const profilePixels=(width:number,percent:number)=>Math.max(0,Math.min(width-2,width*Math.min(40,Math.max(4,percent))/100));
