"use client";
import {GammaReadEvidence} from "./GammaEvidence";
import {observedFieldCounts} from "@/lib/options/observations";
import {useMemo,type ReactNode} from "react";
import {optionRequestProblem} from "@/lib/options/requestState";
import type {OptionsFeed} from "@/hooks/useOptions";
import {chainQuality,inspectQuotes,qualityText,quoteTimeUtc} from "@/lib/options/quoteQuality";

const textTime=(ms:number)=>quoteTimeUtc(ms)?.replace("T"," ").replace(/\.\d{3}Z$/," UTC") ?? "—";
export function ChainNotice({feed, ru, problem, retained = false}: {
  feed: OptionsFeed; ru: boolean; problem: string; retained?: boolean;
}) {
  const copy = (r: string, e: string) => ru ? r : e;
  const reasons: Record<string, string> = {
    time: copy("Не все котировки свежие", "Quote freshness check failed"),
    fields: copy("Не хватает полей для GEX", "Missing GEX inputs"),
    incomplete: copy("Ожидаем остальные контракты", "Waiting for the complete chain"),
    legacy: copy("Старый формат котировок", "Legacy quote format"),
    order: copy("Пришёл более ранний снимок", "Older snapshot received"),
    source: copy("Не удалось сверить контракты", "Contract check failed"),
  };
  const issue = feed.snapshotIssue?.issue;
  const evidence = feed.snapshotIssue?.evidence;
  const heading = (issue && reasons[issue]) || copy("Нет нового снимка", "No new snapshot");
  const state = retained ? copy("На экране последний подтверждённый снимок", "Showing the last confirmed snapshot")
    + " · " + textTime(feed.updated) : copy("Для GEX нужны подтверждённые значения по всей цепочке.",
      "GEX requires verified inputs across the entire chain.");
  const retry = <button type="button" onClick={feed.refetch} disabled={feed.refreshing}
    className="shrink-0 rounded border border-[#39506f] px-3 py-1.5 text-xs font-medium text-cloud hover:border-accent focus-visible:outline-accent disabled:opacity-50">
    {feed.refreshing ? copy("Обновление…", "Refreshing…") : copy("Повторить", "Retry")}
  </button>;
  if (retained) return <div role="status" data-chain-issue={issue}
    className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs">
    <div><p className="font-medium text-amber-200">{state}</p>
      <p className="mt-0.5 text-neon-pewter">{heading} · {problem}</p>
    </div>{retry}
    {evidence && <details className="w-full"><summary className="cursor-pointer text-cloud">{copy("Последняя проверка", "Latest read details")}</summary><GammaReadEvidence e={evidence} ru={ru}/></details>}
  </div>;
  return <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
    <section data-chain-issue={issue} role="status" className="mx-auto w-full max-w-3xl rounded-md border border-graphite-light bg-[#090e16] p-4 sm:p-5">
      <p className="font-mono text-[11px] text-amber-200">Dealer Gamma · {copy("Снимок не принят", "Snapshot not accepted")}</p>
      <h2 className="mt-2 text-base font-medium text-whiteout">{heading}</h2>
      <p className="mt-1 text-sm leading-relaxed text-cloud">{problem}</p>
      <p className="mb-4 mt-2 text-xs leading-relaxed text-neon-ash">{state}</p>
      {retry}
      {evidence && <GammaReadEvidence e={evidence} ru={ru}/>}
    </section>
  </div>;
}

export default function QuoteCoverage({feed,now,ru,compact=false,explanation}:{explanation?:ReactNode;feed:OptionsFeed;now:number;ru:boolean;compact?:boolean}){
  const counts=useMemo(()=>inspectQuotes(feed.rows,now,feed.staleThresholdSeconds),[feed.rows,now,feed.staleThresholdSeconds]);
  const fields=useMemo(()=>observedFieldCounts(feed.rows),[feed.rows]);
  const state=chainQuality(feed,counts), words=qualityText(state,ru);
  const tone=state==="inWindow"?"text-of-buy-text":state==="unavailable"||state==="outdated"?"text-of-sell-text":state==="partial"||state==="retained"||state==="unknown"?"text-amber-300":"text-neon-ash";
  const l=(a:string,b:string)=>ru?b:a, source=feed.source==="—"?l("not reported","не указан"):feed.source;
  const transport=feed.streamStatus==="live"?l("connected","подключён"):feed.streamStatus==="reconnecting"?l("reconnecting","переподключение"):feed.streamStatus==="connecting"?l("connecting","подключение"):l("unavailable","недоступен");
  return <details className="group shrink-0 border-b border-graphite-light bg-graphite-deep/35" data-quote-quality={state}>
    <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-1.5 text-[11px] marker:hidden focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent">
      <span className="font-medium text-cloud">{l("Option-chain quality","Качество цепочки")}</span>
      <span className={tone}>{words.heading}</span>
      {counts.total>0&&<span className="font-mono tabular-nums text-neon-ash">{counts.fresh}/{counts.total} · &lt;{feed.staleThresholdSeconds}s</span>}
      {fields.rows>0 && fields.oi < fields.rows && <span className="font-mono text-amber-200">
        {l("OI inputs", "Данные OI")} {fields.oi}/{fields.rows}
      </span>}
      {!compact&&<span className="font-mono text-neon-ash">{feed.snapshotMode ? textTime(feed.updated) : "WS " + transport}</span>}
      <span className="ml-auto text-neon-ash group-open:hidden">{l("Details","Подробнее")} ↓</span><span className="ml-auto hidden text-neon-ash group-open:inline">{l("Close","Закрыть")} ↑</span>
    </summary>
    <div className="max-h-52 overflow-auto border-t border-graphite-light/50 px-3 py-2 text-[11px] leading-relaxed text-neon-ash">
      <p className="mb-1.5 text-cloud">{state==="unavailable"&&feed.chainErrorStatus!==null?optionRequestProblem(feed.chainErrorStatus,ru):words.explanation}</p>
      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1">
        {[[l("Reported source","Источник"),source],
          [l("Snapshot time","Время снимка"),textTime(feed.updated)],
          [l("Newest eligible quote","Новая достоверная метка"),textTime(counts.latest??0)],
          [l("Observed rows","Наблюдаемые строки"),counts.total?l(`${counts.fresh} in window · ${counts.old} old · ${counts.future} future · ${counts.unknown} missing time · ${counts.expired} expired`,`${counts.fresh} в окне · ${counts.old} устарели · ${counts.future} в будущем · ${counts.unknown} без времени · ${counts.expired} истекли`):"—"],
          [l("Fields observed","Доступные поля"),fields.rows?`IV ${fields.iv}/${fields.rows} · OI ${fields.oi}/${fields.rows} · Δ ${fields.delta}/${fields.rows} · Mark ${fields.mark}/${fields.rows}`:"—"],
          [l("Source status","Статус источника"),`${feed.loading||feed.availability==="unavailable"?"—":feed.stateStatus}${feed.snapshotMode ? "" : " · WS " + transport}`],
          [l("Source initialized","Инициализировано"),feed.expectedContracts>0?`${feed.initializedContracts}/${feed.expectedContracts}`:"—"]
        ].map(([label,value])=><div className="contents" key={label}><dt>{label}</dt><dd className="break-words font-mono text-cloud">{value}</dd></div>)}
      </dl>
      {fields.legacy>0&&<p className="mt-1.5 text-amber-300">{l(`${fields.legacy} legacy-format rows: zeros whose origin cannot be verified are shown as missing.`,`Строк старого формата: ${fields.legacy}. Нули с неизвестным происхождением показаны как пропуски.`)}</p>}
      <p className="mt-1.5">{l("A connected WebSocket is not a fresh quote. Field counts mean observed at least once, not independently timestamped or executable. Counts refer to displayed contracts, not historical observations or filled orders.","Подключённый WebSocket не гарантирует свежую котировку. Число полей означает наличие наблюдения, не отдельную метку времени или исполнимость. Здесь считаются контракты снимка, а не история или исполненные заявки.")}</p>
      {explanation}
    </div>
  </details>;
}
