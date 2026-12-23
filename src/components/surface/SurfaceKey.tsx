import {useMemo} from "react";
import type { Grid3D } from "./Surface3D";
import type { Sample, SampleOrigin } from "./surfaceInk";

export type FocusProps = {
  active?: Sample | null;
  onSelect?: (point: Sample | null) => void;
  ru?: boolean;
};

export function sameSample(a?: Sample | null, b?: Sample | null) {
  return !!a && !!b && a.r === b.r && a.c === b.c;
}

export function originAt(grid:Grid3D,{r,c}:Sample):SampleOrigin|"missing" {
  const value=grid.z[r]?.[c];
  return value==null||!Number.isFinite(value) ? "missing" : grid.origin?.(r,c)??"grid";
}

function originName(kind: SampleOrigin|"missing",ru:boolean) {
  switch(kind) {
    case "quoted":return ru?"Котировка":"Quoted";
    case "interpolated":return ru?"Интерполяция":"Interpolated";
    case "derived":return ru?"Расчёт":"Calculated";
    case "missing":return ru?"Нет значения":"No value";
    default:return ru?"Узел сетки":"Grid value";
  }
}

export function SurfaceAxes({grid,mode,ru}:{grid:Grid3D;mode:"3d"|"map";ru:boolean}) {
  const unit=grid.units;
  const scale=mode==="3d"?grid.expirySpacing:undefined;
  const defs=[["X",grid.xTitle,unit?.x],["Y",grid.yTitle,[unit?.y,scale].filter(Boolean).join(" · ")],["Z",grid.zTitle,unit?.z]];
  return <dl className="sf-coordinate-axes" aria-label={ru?"Оси поверхности":"Surface coordinates"}>
    {defs.map(([k,title,details])=><div key={k}><dt>{k}</dt><dd><strong>{title}</strong>{details&&<small>{details}</small>}</dd></div>)}
  </dl>;
}

/** A readout below the canvas never covers axes or intercepts picking on touch screens.
 * Only explicit pins announce their values. Long source receipts are optional, not overlaid. */
export function SurfaceInspection({grid,point,ru,pinned,onClear,notice}:{
  grid:Grid3D;point:Sample|null;ru:boolean;pinned:boolean;onClear:()=>void;notice?:string;
}) {
  if(!point) return <div className="sf-inspection sf-inspection--empty">
    <strong>{ru?"Точка не выбрана":"Inspect a point"}</strong>
    <p>{ru?"Выберите точку касанием или стрелками. Esc снимает выбор.":"Tap a point or use the arrow keys. Escape clears a selection."}</p>
  </div>;
  const {r,c}=point,kind=originAt(grid,point),value=grid.z[r]?.[c];
  const description=grid.description?.(r,c),delimiter=description?.indexOf("\n")??-1;
  const multi=delimiter>=0;
  const values=[[grid.xTitle,grid.xLabels[c]],[grid.yTitle,grid.yLabels[r]],
    [grid.zTitle,kind==="missing"||value==null?"—":grid.zFormat(value)]];
  return <div className="sf-inspection sf-point" data-pinned={pinned} data-point-origin={kind}>
    <div className="sf-point__bar">
      <div className="sf-point__title">
        <strong>{pinned ? (ru ? "Выбрано" : "Selected") : (ru ? "Под курсором" : "Cursor")}</strong>
        <span className="sf-evidence-kind" data-origin={kind}><i aria-hidden/>{originName(kind,ru)}</span>
      </div>
      {pinned&&<button type="button" className="sf-point__clear" onClick={onClear} aria-label={ru?"Снять выделение":"Clear selection"}>
        {ru?"Снять":"Clear"}
      </button>}
    </div>
    <div aria-live={pinned?"polite":"off"}>
      <dl>{values.map(([k,v],i)=><div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {notice&&<p className="sf-point__notice">{notice}</p>}
      {description&&!multi&&<p className="sf-point__source">{description}</p>}
    </div>
    {description&&multi&&<details className="sf-point__details">
      <summary>{ru?"Опорные котировки":"Supporting quotes"}</summary>
      <p>{description}</p>
    </details>}
  </div>;
}

export function SurfaceLegend({grid, min, max, colors, ru}: {
  grid: Grid3D; min: number; max: number; colors: string[]; ru: boolean;
}) {
  const counts=useMemo(()=>{
    const count={quoted:0,interpolated:0,derived:0,grid:0,missing:0};
    grid.z.forEach((row,r)=>row.forEach((_,c)=>count[originAt(grid,{r,c})]++));
    return count;
  },[grid]);
  return <div className="sf-key">
    {counts.quoted+counts.interpolated+counts.derived+counts.grid>0&&<span className="sf-key__scale">
      <b>{grid.zTitle}</b><span>{grid.zFormat(min)}</span>
      {min !== max && <i style={{backgroundImage:"linear-gradient(90deg,"+colors.join(",")+")"}}/>}
      {grid.ramp === "diverging" && <span className="sf-key__zero">0</span>}
      {min !== max && <span>{grid.zFormat(max)}</span>}
    </span>}
    <span className="sf-origin-count">
      {(["quoted","interpolated","derived","missing"] as const).filter(k=>counts[k]>0).map(k=><span key={k} className="sf-evidence-kind" data-origin={k}>
        <i aria-hidden/>{originName(k,ru)} <b>{counts[k].toLocaleString(ru?"ru-RU":"en-US")}</b>
      </span>)}
    </span>
    {grid.xMarker != null && <span className="sf-key__marker"><i/>{grid.referenceLabel ?? (ru ? "Ориентир" : "Reference")}</span>}
  </div>;
}
