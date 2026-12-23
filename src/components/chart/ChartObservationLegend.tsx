import type {chartObservation} from "@/lib/chart/cursorObservation";
import {useLocale} from "@/i18n/LocaleProvider";
import styles from "./ChartObservationLegend.module.css";

const price = (v:number) => v.toLocaleString("en-US", {maximumSignificantDigits:7});
// Do not turn legitimate tiny positive volume into displayed zero.
const size = (v:number|undefined) => typeof v === "number" && Number.isFinite(v) && v >= 0
  ? v.toLocaleString("en-US",{maximumSignificantDigits:4,notation:v>=1000?"compact":"standard"}) : "—";

type Props = { observation:ReturnType<typeof chartObservation>; inset:number; title?:string; stream:boolean; following:boolean };
export default function ChartObservationLegend({observation:o,inset,title,stream,following}:Props){
 const ru=useLocale().locale==="ru", c=o.candle;
 const mode=o.cursor?(ru?"Курсор":"Cursor"):(o.candle?(ru?"Последняя свеча":"Latest candle"):(ru?"Последние данные":"Latest loaded"));
 const date=o.at!==null?new Date(o.at):null;
 const iso=date&&Number.isFinite(date.getTime())?date.toISOString():null, fullTime=iso?iso.slice(0,23).replace("T"," ")+" UTC":null;
 const stamp=iso?iso.slice(5,16).replace("T"," "):null;
 const missing=o.outside?(ru?"Вне загруженного диапазона":"Outside loaded range"):
  o.hasCandles?(ru?"Нет свечи":"No candle here"):(ru?"Нет наблюдения":"No observation");
 const summary=[title, mode, iso?fullTime:null, c?`O ${price(c.open)} · H ${price(c.high)} · L ${price(c.low)} · C ${price(c.close)} · V ${size(c.volume)}`:o.at!==null?missing:null,
   ...o.readings.map(r=>r.name+" "+(r.value===null?"—":price(r.value)))].filter(Boolean).join(" · ");
 return <div className={`native-chart-legend ${styles.frame}`} style={{paddingLeft:8+inset}} data-chart-readout={o.cursor?"cursor":"latest"} data-chart-time={iso??undefined} aria-label={summary} title={summary} role="group">
  {Boolean(title)&&<span className={styles.name}>{title}</span>}
  <div className={styles.data}>
   {c?<><span className={styles.stat} data-quote="close"><small>C</small> <b className={c.close>=c.open?styles.up:styles.down}>{price(c.close)}</b></span>
    {([["O",c.open],["H",c.high],["L",c.low]] as const).map(([k,v])=><span className={styles.secondary} key={k}><small>{k}</small> {price(v)}</span>)}
    <span className={styles.volume} data-quote="volume"><small>V</small> {size(c.volume)}</span></>:
     o.at!==null&&(o.hasCandles||!o.hasValue)&&<span className={styles.missing} data-chart-no-observation>{missing}</span>}
   {o.readings.map((r,i)=><span className={`${styles.trace} ${!o.hasCandles&&i===0?styles.primaryTrace:""}`} data-trace-readout={r.id} key={r.id}><i aria-hidden style={{backgroundColor:r.color}}/>{r.name} <b>{r.value===null?"—":price(r.value)}</b></span>)}
  </div>
  {stream&&!o.cursor&&<span data-chart-stream-badge className={styles.stream} title={ru?"Настроена подписка на сделки площадки; это не показатель свежести данных.":"Venue trade subscription configured; this does not establish freshness."}>{ru?"Поток сделок":"Trade stream"}</span>}
  {following&&!o.cursor&&<span data-chart-follow-state className="hidden shrink-0 text-[#9fb1c6]" title="The view follows the latest candle; not a feed status">Following</span>}
  {iso&&<span className={styles.stamp}><span className={styles.mode}>{mode}</span> <time dateTime={iso}><span className={styles.year}>{iso.slice(0,5)}</span>{stamp} UTC</time></span>}
 </div>;
}
