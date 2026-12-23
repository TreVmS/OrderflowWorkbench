import { quoteTimeUtc } from "@/lib/options/quoteQuality";
import type { ObservedKind, ObservedSide } from "./observedOptions";
import type { LocalIvCurve } from "./listedIv";

type ObservedMark = { symbol:string; time:number };
type IvMark = ObservedMark & { strike:number; iv:number };
type CellBase = { strike:number; expiry:string; expiryTime:number; selection:"pinned"|"peak" };
type ReceiptCell = CellBase & (
  { origin:"missing"; value:null } |
  { origin:"quoted"; value:number; quote?:ObservedMark } |
  { origin:"interpolated"; value:number; marks:readonly [IvMark,IvMark]; curve?:LocalIvCurve }
);

export type OptionSurfaceReceipt = {
  asset:string; family:string; kind:ObservedKind; side?:ObservedSide;
  snapshot:number; version:number; calculationTime:number; retained:boolean;
  view:"3d"|"map"; camera?:{yaw:number;pitch:number;zoom:number};
  cell:ReceiptCell;
};

/** References one displayed cell. This is not a market-data export or an
 * attempt to reconstruct a surface from just its two nearest quotes. */
export function optionSurfaceReceipt(receipt:OptionSurfaceReceipt,ru=false): string|null {
  const { asset,family,kind,snapshot,version,calculationTime,view,camera,retained,cell,side }=receipt;
  const stamp=quoteTimeUtc(snapshot), clock=quoteTimeUtc(calculationTime), expiry=quoteTimeUtc(cell.expiryTime);
  if(!stamp||!clock||!expiry||!Number.isSafeInteger(version)||version<=0||!Number.isFinite(cell.strike)||
     (cell.origin!=="missing"&&!Number.isFinite(cell.value)))return null;
  const l=(en:string,rus:string)=>ru?rus:en;
  const metric={iv:"Mark IV",gamma:"Gamma",delta:"Delta"}[kind];
  const unit={iv:"%",gamma:"Δ/USD",delta:l("unitless","безразмерная")}[kind];
  const origin={missing:l("No observation","Нет наблюдения"),quoted:l("Quoted","Котировка"),interpolated:l("Interpolated","Интерполяция")}[cell.origin];
  const lines=[
    l("Feed · Options Surface","Feed · Поверхность опционов"),
    `${l("Displayed snapshot (UTC)","Снимок на графике (UTC)")}: ${stamp} · v${version}`,
    `${l("Calculation clock (UTC)","Метка расчёта (UTC)")}: ${clock}`,
    `${l("Asset","Актив")}: ${asset} · ${l("Family","Серия")}: ${family}`,
    `${l("Metric","Показатель")}: ${metric}${kind==="iv" ? " · OTM" : side ? ` · ${side === "call" ? "Call" : "Put"}` : ""}`,
    `${l("View","Вид")}: ${view==="3d"?"3D":l("Map","Карта")}`,
  ];
  if(retained) lines.push(l("Last accepted snapshot; refresh failed.","Последний принятый снимок; обновление не удалось."));
  lines.push("",`${l("Cell","Ячейка")}: ${cell.selection==="pinned" ? l("Pinned","Выбрана") : l("Peak by magnitude (no pin)","Пик по модулю (точка не выбрана)")}`,
    `${l("Strike","Страйк")}: ${cell.strike} USD`,`${l("Expiry (UTC)","Экспирация (UTC)")}: ${cell.expiry} · ${expiry}`,
    `${l("Type","Тип")}: ${origin}`,`${l("Value","Значение")}: ${cell.value===null?"—":`${cell.value} ${unit}`}`);
  if(cell.origin==="quoted"&&cell.quote){
    const time=quoteTimeUtc(cell.quote.time);
    if(time)lines.push(`${l("Quote (UTC)","Котировка (UTC)")}: ${cell.quote.symbol} · ${time}`);
  }
  if(cell.origin==="interpolated"){
    lines.push("",l("Adjacent OTM marks (not the whole smile):","Соседние отметки OTM (не весь ряд):"));
    for(const [i,mark] of cell.marks.entries()){
      const time=quoteTimeUtc(mark.time);
      if(!time||!Number.isFinite(mark.strike)||!Number.isFinite(mark.iv))return null;
      lines.push(`${i===0?l("Left","Слева"):l("Right","Справа")}: ${mark.symbol} · ${mark.strike} USD · ${mark.iv}% IV · ${time}`);
    }
    if(cell.curve){
      const {t,h,mL,mR}=cell.curve;
      const [L,R]=cell.marks, h0=Math.log(R.strike)-Math.log(L.strike);
      if(![t,h,mL,mR].every(Number.isFinite)||!(h>0&&t>0&&t<1)||h!==h0||t!==(Math.log(cell.strike)-Math.log(L.strike))/h)return null;
      const t2=t*t,t3=t2*t;
      if((2*t3-3*t2+1)*L.iv+(t3-2*t2+t)*h*mL+(-2*t3+3*t2)*R.iv+(t3-t2)*h*mR!==cell.value)return null;
      lines.push("",l("Reproduce this cell (not the whole surface):","Как повторить расчёт этой ячейки (не всей поверхности):"),
        l("Monotone cubic in ln(strike). L and R are the left and right IVs above.","Монотонная кубическая интерполяция по ln(страйк). L и R — значения IV слева и справа выше."),
        `h = ln(KR) − ln(KL) = ${h}`,`t = (ln(K) − ln(KL)) / h = ${t}`,
        `${l("Fitted slopes (IV points per unit of ln(strike))","Наклоны (пункты IV на единицу ln(страйк))")}: mL = ${mL}; mR = ${mR}`,
        "IV (%) = (2t³−3t²+1)L + (t³−2t²+t)h·mL + (−2t³+3t²)R + (t³−t²)h·mR");
    }else{
      lines.push(l("The two marks alone do not reproduce the fitted curve.","Двух соседних отметок недостаточно, чтобы повторить расчёт кривой."));
    }
  }
  if(view==="3d"&&camera&&[camera.yaw,camera.pitch,camera.zoom].every(Number.isFinite)){
    lines.push(`${l("Camera","Камера")}: yaw ${camera.yaw} rad · pitch ${camera.pitch} rad · zoom ×${camera.zoom}`);
  }
  return lines.join("\n");
}
