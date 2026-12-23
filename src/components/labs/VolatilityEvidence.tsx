import type {VolatilityResult} from "@/lib/labs/types";
import css from "./VolatilityEvidence.module.css";

type Window = Pick<VolatilityResult["horizons"][number],"horizon"|"realized_trailing">;
const HORIZONS=["1h","4h","24h"] as const;
const available=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0;
const pct=(n:unknown)=>available(n)?n.toFixed(2)+"%":"—";

export function VolatilityUnitNote({ru}:{ru:boolean}) {
  return <>{ru?"На графике и для IV — годовой масштаб. Ожидаемые движения указаны за свой горизонт; разницы в волатильности — в процентных пунктах." :
    "Term structure and IV are annualised. Expected moves are for their own horizon; volatility differences use percentage points."}</>;
}

/** Both representations come from the same trailing window in the Labs response.
 * This component never computes a forecast or substitutes a zero for missing observations. */
export function ObservedVolatilityWindows({windows,ru}:{windows:readonly Window[];ru:boolean}) {
  const title=ru?"Наблюдаемая волатильность":"Observed volatility";
  const values=HORIZONS.map(h=>{
    const candidates=windows.filter(w=>w.horizon===h);
    return {h,value:candidates.length===1?candidates[0].realized_trailing:undefined};
  });
  const hasObservation=values.some(x=>available(x.value?.horizon_pct)||available(x.value?.annualized_pct));
  return <section className={css.evidence} aria-label={title}>
    <header><h3>{title}</h3>
      <p>{ru?"Прошедшие интервалы. Годовой масштаб относится к тому же окну, а не к наблюдению за целый год." :
        "Trailing windows. The annualised value rescales the same observation; it is not a year of measured data."}</p>
    </header>
    <div className={css.windows}>
      {values.map(({h,value})=><div key={h} className={css.window} data-observed-window={h}>
        <strong>{h}</strong>
        <dl>
          <div><dt>{ru?"За окно":"Over window"}</dt><dd>{pct(value?.horizon_pct)}</dd></div>
          <div><dt>{ru?"Годовой масштаб":"Annualised"}</dt><dd>{pct(value?.annualized_pct)}</dd></div>
        </dl>
      </div>)}
    </div>
    {!hasObservation&&<p className={css.empty}>{ru?"Нет подтверждённых наблюдений для этих окон.":"No reported observations for these windows."}</p>}
  </section>;
}
