import type {LiquidationMap,VenueCoverage} from "@/lib/liquidations/map";
import {sideFirstHorizons} from "@/lib/liquidations/map";
import {sideFirstEvidence} from "@/lib/liquidations/sideFirstEvidence";
import {coverageOiStale,coverageStats,reportCount,timedZeroCount} from "@/lib/liquidations/display";
import styles from "./Map.module.css";

export const price=(n:number)=>n.toLocaleString("en",{maximumFractionDigits:n<1?7:2});
export const money=(v:number)=>new Intl.NumberFormat("en",{notation:"compact",style:"currency",currency:"USD",maximumFractionDigits:2}).format(v);
export const utc=(t:number)=>new Date(t).toISOString().slice(5,16).replace("T"," ");
const pct=(x:number)=>(100*x).toFixed(1)+"%";
type Props={map:LiquidationMap;ru:boolean};

function method(v:VenueCoverage,ru:boolean){
  switch(v.feed){
    case "sampled_per_symbol_second":return ru?"Выборка · до 1/с":"Sampled · up to 1/s";
    case "full_feed":return ru?"Лента всех событий":"All-event stream";
    case "unsupported":return ru?"Нет ленты":"No feed";
    default:return ru?"Лента неизвестна":"Feed unknown";
  }
}

export function SourcePanel({map,ru}:Props){
  const c=map.source_coverage;
  const stats=c?.symbol===map.symbol?coverageStats(c):null;
  const label=ru?"Покрытие источников":"Source coverage";
  if(!stats||!c){
    // Older gateways only publish the inputs to the full model including its
    // warm-up. These are useful provenance, not per-window event coverage.
    const inputs=(map.venues??[]).filter(v=>v&&typeof v.exchange==="string"&&[v.rows,v.oi_rows].every(n=>Number.isSafeInteger(n)&&n>=0)&&Number.isFinite(v.history_hours)&&v.history_hours>=0);
    return <section aria-label={label}>
    <h2>{label}</h2>
    <p>{ru?"Нет данных по покрытию выбранного окна. Полнота событий неизвестна.":"Coverage for this period is unavailable. Event completeness is unknown."}</p>
    {!!inputs.length&&<details><summary>{ru?"Какие ряды использует модель":"Series used by the model"}</summary>
      <p>{ru?"Это строки модели, включая подготовительную историю, а не процент покрытия выбранного окна.":"These input rows include model warm-up. They do not measure feed coverage for the selected window."}</p>
      {inputs.map((v,i)=><div className={styles.venue} key={v.exchange+i}><b>{v.exchange}</b><span>{ru?"Свечи":"Price"} {v.rows.toLocaleString("en")} · OI {v.oi_rows.toLocaleString("en")} · {v.history_hours.toFixed(1)}h</span></div>)}
    </details>}
  </section>;}
  return <section aria-label={label}>
    <h2>{label}<small>{map.symbol} · {map.range}</small></h2>
    <div className={styles.totals}>
      <span>{ru?"Полные цена и OI с проверенным временем":"Complete price + timed OI"}<strong>{stats.paired} / {stats.priced||"—"}</strong></span>
      <span>{ru?"Бирж с событиями":"Venues reporting events"}<strong>{stats.reporting}</strong></span>
    </div>
    <p>{ru?"Полнота лент ликвидаций неизвестна.":"Liquidation feed completeness is unknown."}
      {c.truncated&&<strong className={styles.warn}> {ru?"Выборка событий ограничена.":"Partial event history."}</strong>}
    </p>
    <details>
      <summary>{ru?"Данные по площадкам":"Venue details"}</summary>
      <p>{utc(c.start_exclusive)} – {utc(c.end_inclusive)} UTC</p>
      <p>{ru?"Ожидалось интервалов по 5 мин на площадку":"Expected 5m closes per venue"} · {stats.expected}. {ru?"У long и short общий OI.":"Both sides share matched OI."}</p>
      {c.sources.map(v=><div key={v.exchange} className={styles.venue}>
        <b>{v.exchange} · {v.contract||c.symbol}</b>
        <span>{ru?"Цена + OI":"Price + OI"} <strong>{v.bars?v.paired+" / "+stats.expected:"—"}</strong></span>
        {!v.bars&&<span className={styles.warn}>{ru?"Отсутствует ряд":"Missing series"}</span>}
        {coverageOiStale(v,c.end_inclusive)&&<span className={styles.warn}>{ru?"Устаревший OI":"Stale OI"} · {v.last_oi_at?utc(v.last_oi_at)+" UTC":"—"}</span>}
        {!v.in_model&&<span>{ru?"Исключено из расчёта":"Excluded from model"}</span>}
        {v.zero_oi>0&&<span>{timedZeroCount(v)===null
          ?(ru?"Сообщён ноль OI; время не подтверждено для всех наблюдений":"Zero OI reported; not all observations have verified times")+" · "+v.zero_oi
          :(ru?"Ноль OI с подтверждённым временем":"Timed zero OI")+" · "+timedZeroCount(v)+" / "+v.zero_oi}</span>}
        {!!(v.missing_bars+v.missing_oi+v.stale_rows)&&<span>{ru?"Нет свечи / OI / старый OI":"Missing bars / OI / old OI"} · {v.missing_bars} / {v.missing_oi} / {v.stale_rows}</span>}
        {!!v.unknown_oi_time&&<span>{ru?"Время OI неизвестно":"Time of OI unknown"} · {v.unknown_oi_time}</span>}
        <span>{method(v,ru)}</span>
        {reportCount(v)>0?<><span>{ru?"Сообщений":"Reports"} · L {v.reported.long} / S {v.reported.short} / ? {v.reported.unknown}</span>
          {v.plotted!==reportCount(v)&&<span>{ru?"Есть привязка к цене":"With price reference"} · {v.plotted}</span>}</>
          :v.feed!=="unsupported"&&<span>{ru?"Сообщений не получено":"No reports received"}</span>}
      </div>)}
      <p>{ru?"Считаем только полученные сообщения. Знак ? означает неизвестную сторону. Пропуски связи не измерены.":"Counts include received messages only. ? means unknown side. Feed downtime is unmeasured."}</p>
    </details>
  </section>;
}

const signedPct=(x:number)=>(x<0?"−":x>0?"+":"")+pct(Math.abs(x));

function SideFirstAudit({check,ru}:{check:unknown;ru:boolean}){
 const audit=sideFirstEvidence(check);
 return <details>
   <summary>{ru?"Как проверяем":"How levels are checked"}</summary>
   <p>{ru?"Фиксируем границы до начала окна. Проверяем первое касание на 5-минутных свечах биржи с наибольшим оборотом по этому контракту. Если обе границы впервые достигнуты в одной свече, порядок неизвестен. Пропущенная свеча исключает окно; это не «без касания».":
     "Fix both levels before the window. Check the first touch on 5m bars from that contract’s highest-turnover venue. When both levels are first reached in one bar, their order is unknown. A missing bar excludes the window; it is not a no-touch outcome."}</p>
   <p>{ru?"Это историческая проверка, не текущие вероятности и не результат по выбранному активу.":"This is a historical check, not current odds or a result for the selected asset."}</p>
   {audit.documentedLarge&&<>
     <p>{ru?"6–9 ноября 2026 г. Цифры только для группы из 30 USDT-перпетуалов с наибольшим объёмом ликвидаций, по 8 250 окон на горизонт. Меньшие контракты тестировали отдельно; их цифр в ответе нет.":
       "6–9 Nov 2026. These figures are for the large-contract cohort only: 30 USDT perpetuals selected by liquidation notional, with 8,250 scored windows per horizon. Smaller contracts were tested separately; their figures are not in this response."}</p>
     <p>{ru?"При одновременном первом касании в исходном тесте засчитали по половине каждой стороне.":"The archived test scored a simultaneous first touch as half a result for each side."}</p>
   </>}
   {!audit.documentedLarge&&audit.date&&<p>{ru?"Дата проверки":"Check date"}: <time dateTime={audit.date}>{audit.date}</time></p>}
   <ul className={styles.firstAudit} role="list" aria-label={ru?"Результаты по горизонту":"Results by horizon"}>
     {audit.rows.map(({horizon,verdict,metrics:m,scopeMissing})=>{
       const status=verdict==="passed"?(ru?"Сервер сообщил об успехе":"Pass reported"):
         verdict==="not-verified"?(ru?"Не подтверждено":"Not verified"):
         verdict==="inconsistent"?(ru?"Несовпадение результата":"Inconsistent verdict"):(ru?"Нет итога в ответе":"Verdict not reported");
       return <li key={horizon}>
         <div><b>{horizon}</b><span>{status}</span></div>
         {m?<dl>
           <dt>{ru?"Снижение ошибки против простой модели":"Error reduction vs simple baseline"}</dt><dd>{signedPct(m.skill)}</dd>
           <dt>{ru?"90% интервал для выигрыша":"90% interval for the gain"}</dt><dd>{signedPct(m.ci90[0])} … {signedPct(m.ci90[1])}</dd>
           <dt>{ru?"Без касания: модель / факт":"Neither touched: model / observed"}</dt><dd>{pct(m.neitherModel)} / {pct(m.neitherObserved)}</dd>
         </dl>:<p>{scopeMissing?
           (ru?"Группа для этих цифр не подтверждена; показатели скрыты.":"The cohort for these figures is not confirmed, so they are not shown."):
           (ru?"В ответе нет полной статистики проверки.":"This response lacks complete historical statistics.")}</p>}
         {m&&m.ci90[0]<=0&&m.ci90[1]>=0&&<p>{ru?"Интервал включает 0: преимущество над простой моделью не доказано.":"The interval includes zero. An advantage over the simple baseline is not established."}</p>}
       </li>;
     })}
   </ul>
   {audit.documentedLarge&&<p>{ru?"Интервалы оценили по 18 четырёхчасовым блокам. Для нового вывода нужны дополнительные дни вне обучающей выборки.":"The intervals use 18 four-hour blocks. A new verdict needs more independent held-out days."}</p>}
 </details>;
}

export function SideFirst({map,ru}:Props){
  const s=map.side_first,horizons=sideFirstHorizons(map);
  return <section>
    <h2>{ru?"Первое касание":"Which side is hit first?"}<small>1h · 4h</small></h2>
    {!s||!(s.short_level>map.current_price&&s.long_level<map.current_price)?
      <p>{ru?"Нет двух границ вокруг цены.":"A boundary is missing on one side of price."}</p>:<>
      <div className={styles.totals}>
        <span>{ru?"Нижняя":"Lower"}<strong className={styles.long}>{price(s.long_level)}</strong></span>
        <span>{ru?"Верхняя":"Upper"}<strong className={styles.short}>{price(s.short_level)}</strong></span>
      </div>
      {!horizons.length&&<p>{ru?"Вероятности скрыты: для этого снимка нет подтверждённого прогноза.":"Odds withheld. This snapshot has no verified forecast."}</p>}
      {horizons.map(h=>{
        const p=map.pressure![h],test=s.check.result[h];
        return <p key={h}>{h} · ↑ {pct(p.short_first)} · ↓ {pct(p.long_first)} · {ru?"без касания":"neither"} {pct(p.neither)}
          <br/>{s.check.holdout} · {ru?"Без касания, модель / факт":"Neither, model / observed"} {pct(test.neither_predicted)} / {pct(test.neither_realised)}</p>;
      })}
    </>}
    <SideFirstAudit check={s?.check} ru={ru}/>
  </section>;
}

export function Assumptions({map,ru}:Props){
 const p=map.params,r=map.calibration?.realisation,d=map.diagnostics;
 const ratio=r&&r.ratio!=null&&r.low!=null&&r.high!=null&&[r.ratio,r.low,r.high].every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&r.low<=r.ratio&&r.ratio<=r.high?r:null;
 return <details>
   <summary>{ru?"Допущения модели":"Model assumptions"}</summary>
   <p>{ru?"Рост открытого интереса добавляет парные позиции в пределах объёма. Цена входа — VWAP в пределах свечи или закрытие. Фитиль снимает пройденные уровни. При снижении OI чаще закрываются прибыльные позиции.":"Rising OI adds matched positions up to traded volume. Entry uses in-bar VWAP or the close. Wicks retire crossed levels. Falling OI favours closing profitable entries."}</p>
   {p&&<p>{ru?"Плечо и вес":"Leverage and weight"} · {p.leverages.map((n,i)=>n+"× "+Math.round(p.leverage_weights[i]*100)+"%").join(" · ")}
    <br/>{ru?"Полураспад":"Half-life"} {p.half_life_h}h
    {p.maintenance_margin!=null&&p.closing_fee!=null&&<> · {ru?"Маржа и комиссия":"Margin + fee"} {((p.maintenance_margin+p.closing_fee)*100).toFixed(2)}%</>}</p>}
   {ratio&&<p>{ru?"Закрытие OI при пересечении":"OI close on crossing"} · {pct(ratio.ratio!)} ({pct(ratio.low!)}–{pct(ratio.high!)}) · {ru?"калибровка по сокращению OI, не по ликвидационным сделкам.":"calibrated against excess OI decline, not individual liquidation fills."}</p>}
   {d?.validation_state==="oi_drop_holdout"&&(!d.walk_forward_prints||d.zone_capture_notional_fraction==null)&&<p>{ru?"Качество зон по фактическим ликвидациям пока не проверено.":"Capture of actual reported liquidations has not been validated."}</p>}
   <p>{ru?"Уровни зависят от допущений об изолированной марже. Скрытое обеспечение и биржевые лимиты риска неизвестны. Ожидаемое закрытие оценено по снижению OI.":"Estimates assume isolated margin. Extra collateral and risk tiers are unknown. Expected close uses historical OI declines."}</p>
 </details>;
}
