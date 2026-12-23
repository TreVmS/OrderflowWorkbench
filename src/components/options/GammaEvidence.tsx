import {useId} from 'react';
import type {GammaEvidence as Evidence,GammaInput} from '@/lib/options/gammaEvidence';
import {quoteTimeUtc} from '@/lib/options/quoteQuality';
import s from './gammaEvidence.module.css';
const fieldName:Record<GammaInput,[string,string]>={fwd:['Forward','Форвард'],iv:['Mark IV','Mark IV'],oi:['Open interest','Открытый интерес'],gamma:['Gamma','Гамма'],delta:['Delta','Дельта'],vega:['Vega','Вега'],theta:['Theta','Тета']};
const dashes='—';
export function GammaReadEvidence({e,ru}:{e:Evidence;ru:boolean}){
 const t=(en:string,ruText:string)=>ru?ruText:en;
 const title=useId(),fmt=new Intl.NumberFormat(ru?'ru-RU':'en-US'),price=new Intl.NumberFormat(ru?'ru-RU':'en-US',{maximumSignificantDigits:7});
 const count=(n:number)=>Number.isSafeInteger(n)&&n>=0?fmt.format(n):dashes;
 const utc=quoteTimeUtc(e.time)?.replace('T',' ').replace(/\.\d{3}Z$/,' UTC')??dashes;
 const freshTtl=Number.isFinite(e.ttl)&&e.ttl>0?`${e.ttl}s`:dashes;
 return <section aria-labelledby={title} className={s.wrap} data-gamma-evidence={e.version}>
  <div className={s.head}><h3 id={title}>{t('What Feed returned','Что передала Feed')}</h3>
    <span>{e.underlying} · {utc}</span></div>
  <dl className={s.stats}>
   <div><dt>{t('Active contracts received','Получено активных контрактов')}</dt><dd>{count(e.received)} <small>/ {count(e.expected)}</small></dd></div>
   <div><dt>{t('Fresh quotes at this read','Свежие при проверке')}</dt><dd>{count(e.fresh)} <small>/ {count(e.received)} · &lt;{freshTtl}</small></dd></div>
   <div><dt>{t('With every required input','Со всеми полями')}</dt><dd data-gamma-complete-inputs>{count(e.eligible)} <small>/ {count(e.received)}</small></dd></div>
  </dl>
  <div className={s.fields}>
    <div><h4>{t('Input coverage','Покрытие полей')}</h4><p>{t('One contract can lack several inputs. An ambiguous zero is not a measured zero.','У контракта могут отсутствовать сразу несколько полей. Неоднозначный ноль не считается измерением.')}</p></div>
    <table><thead><tr><th scope="col">{t('Input','Поле')}</th><th scope="col">{t('Verified','Известно')}</th><th scope="col">{t('Legacy zero¹','Старый ноль¹')}</th><th scope="col">{t('Other gaps','Прочие пропуски')}</th></tr></thead>
     <tbody>{e.fields.map(f=><tr key={f.input}><th scope="row">{fieldName[f.input][ru?1:0]}</th><td>{count(f.usable)}</td><td className={f.ambiguous?s.warn:undefined}>{count(f.ambiguous)}</td><td className={f.unavailable?s.warn:undefined}>{count(f.unavailable)}</td></tr>)}</tbody>
    </table>
    {e.fields.some(f=>f.ambiguous>0)&&<p className={s.foot}>{t('¹ This format cannot distinguish zero from an unreported value.','¹ Этот формат не отличает ноль от непереданного значения.')}</p>}
  </div>
  {e.expiries.length>0&&<details className={s.expiries}><summary>{t(`Quotes by expiry (${e.expiries.length})`,`Котировки по экспирациям (${e.expiries.length})`)}</summary>
    <p>{t('Medians of observed fresh quotes at the snapshot time, not an index or an ATM quote. The count beneath each value is its sample size. These are not GEX totals.','Медианы наблюдаемых свежих котировок снимка, не индекс и не ATM. Под значением указано число наблюдений. Это не итоговый GEX.')}</p>
    <div className={s.scroll}><table><thead><tr><th scope="col">{t('Expiry (UTC)','Экспирация (UTC)')}</th><th scope="col">{t('All inputs / rows','Все поля / строки')}</th><th scope="col">{t('Median forward','Медиана форварда')}</th><th scope="col">{t('Median mark IV','Медиана mark IV')}</th></tr></thead>
    <tbody>{e.expiries.map(g=><tr key={g.time}><th scope="row">{g.label}</th><td>{count(g.complete)} / {count(g.rows)}</td>
     <td>{g.forward===null?dashes:price.format(g.forward)}{g.observedForward>0&&<small>n={count(g.observedForward)}</small>}</td>
     <td>{g.iv===null?dashes:`${price.format(g.iv)}%`}{g.observedIv>0&&<small>n={count(g.observedIv)}</small>}</td></tr>)}</tbody></table></div>
  </details>}
 </section>;
}
