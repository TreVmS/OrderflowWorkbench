"use client";

import { useState } from "react";
import type { ExpiryPositions, Positioning } from "@/lib/options/positioning";
import { fmtDte, fmtStrike } from "@/lib/options/format";
import "./expiryBook.css";

// Older snapshots do not carry expiry-level evidence. Never infer it from the
// whole-chain count or from the subset of expiries displayed on this screen.
type Expiry = ExpiryPositions & {
  coverage?: {
    rows: number;
    known: number;
    legacy: number;
    observedUsd: number | null;
    missingOi: number;
    missingForward: number;
  };
};

const forward = (v: number) => v > 0 && Number.isFinite(v)
  ? "$" + v.toLocaleString("en-US", { maximumFractionDigits: v < 1 ? 6 : v < 100 ? 4 : 2 })
  : "—";

const money = (v: number | null) => {
  if (v == null || !Number.isFinite(v)) return "—";
  if (v > 0 && v < .01) return "<$0.01";
  return "$" + v.toLocaleString("en-US", {
    notation: v < 10000 ? "standard" : "compact",
    maximumFractionDigits: 2,
  });
};

const fraction = (n: number) => n > 0 && n < .001 ? "<0.1%" : n < 1 && n > .999 ? ">99.9%" :
  (n * 100).toFixed(Number.isInteger(n * 100) ? 0 : 1) + "%";

type Props = { pos: Positioning; ru: boolean; universeComplete: boolean };

export function ExpiryAnswer({ pos, ru, universeComplete }: Props) {
  if (!pos.rows) return ru ? "Нет контрактов" : "No contracts";
  if (!universeComplete) return <span className="text-amber-200">{ru ? "Состав не подтверждён" : "Universe unconfirmed"}</span>;
  if (pos.known !== pos.rows) return <span className="text-amber-200">
    {ru ? "Охват OI" : "OI coverage"} {pos.known}/{pos.rows}
  </span>;
  if (pos.totalUsd === 0) return "OI $0";
  if (pos.within7d == null) return "OI " + money(pos.totalUsd);
  return fraction(pos.within7d) + (ru ? " OI истекает за 7 дн." : " of OI expires in 7d");
}

function Missing({ reason }: { reason: string }) {
  return <span className="expiry-unknown" title={reason} aria-label={reason}>—</span>;
}

function Split({ call, put, max }: { call: number; put: number; max: number }) {
  if (!max) return null;
  return <span className="expiry-split" title={"Call " + money(call) + " · Put " + money(put)} aria-hidden>
    <i style={{width: (100 * call / max) + "%"}}/><i style={{width: (100 * put / max) + "%"}}/>
  </span>;
}

function evidence(row: Expiry, ru: boolean) {
  const info = row.coverage;
  if (!info) return ru ? "Нет разбивки охвата по срокам" : "No contract counts for this expiry";
  const items = [];
  if (info.missingOi) items.push((ru ? "Без OI " : "Missing OI ") + info.missingOi);
  if (info.missingForward) items.push((ru ? "Без форварда " : "Missing forward ") + info.missingForward);
  if (info.legacy && info.known < info.rows) items.push((ru ? "Старый формат " : "Legacy format ") + info.legacy);
  return items.join(" · ") || (info.known === info.rows
    ? (ru ? "OI подтверждён по всем контрактам срока" : "All contracts covered for this expiry")
    : (ru ? "Часть контрактов без подтверждённого OI в USD" : "Some contracts lack a verified USD notional"));
}

export default function ExpiryBook({ pos, ru, spot, universeComplete }: Props & { spot: number }) {
  const [choice, select] = useState<number | null>(null);
  const tx = (r: string, en: string) => ru ? r : en;
  const rows: Expiry[] = pos.expiries;
  const row = rows.find(e => e.expTs === choice) ?? rows[0];
  if (!row) return <p className="m-auto p-4 text-xs text-neon-ash">
    {tx("Нет активных экспираций в этом снимке.", "No active expiries in this snapshot.")}
  </p>;
  const combined = universeComplete && pos.known === pos.rows && pos.totalUsd != null;
  const shares = combined && pos.totalUsd !== 0;
  const cap = Math.max(0, ...rows.map(e => e.oiUsd ?? 0));
  const noShare = tx("Для долей нужен положительный OI по всей цепочке.", "Shares require a positive total for the complete chain.");
  const missing = tx("Недостаточно подтверждённых данных", "Insufficient verified inputs");
  const noForward = tx("Нет форварда", "Missing forward");
  const entry = row.coverage;
  const labels = [tx("Дата", "Expiry"), "DTE", tx("Охват", "Inputs"), "OI · USD", tx("Доля", "Share"), "P/C", "Max pain", tx("к F", "vs F")];
  return <div className="expiry-book">
    <div className="expiry-strip">
      <span>{tx("Контракты с OI в USD", "Contracts with USD OI")} <b>{pos.known}/{pos.rows}</b></span>
      {combined && <span>{tx("Всего", "Total")} <b>{money(pos.totalUsd)}</b></span>}
      <span className="expiry-legend"><i/>Call <i/>Put</span>
    </div>
    {!shares && <p className="expiry-note">{!universeComplete ?
      tx("Состав цепочки не подтверждён. Охват и суммы относятся к полученным контрактам. Доли и рейтинг скрыты.",
        "The full chain is unconfirmed. Counts and amounts cover received contracts only. Shares and rankings are withheld.")
      : !combined ?
      tx("Доли и рейтинг появятся, когда известен OI всей цепочки. По датам с неполным охватом показана только известная часть.",
         "Shares and rankings need the entire chain. Incomplete expiries show only the observed amount when available.")
      : tx("Подтверждённый OI равен нулю. Доли и рейтинг не определены.", "Verified OI is zero. Shares and rankings are undefined.")}</p>}
    <div className="expiry-scroll">
      <table aria-label={tx("Открытый интерес по экспирациям", "Open interest by expiry")}>
        <thead><tr>{labels.map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{rows.map(e => {
          const cov = e.coverage;
          const reason = evidence(e,ru);
          const incomplete = !universeComplete || (!!cov && cov.known < cov.rows);
          const share = shares && !incomplete ? e.share : null;
          const observed = incomplete ? (cov ? cov.known > 0 ? cov.observedUsd : null : e.oiUsd) : null;
          const selected = e.expTs === row.expTs;
          const vsF = universeComplete && e.maxPain != null && e.fwd > 0 ? (e.maxPain / e.fwd - 1) * 100 : null;
          return <tr key={e.expTs} data-selected={selected} onClick={() => select(e.expTs)}>
            <th scope="row"><button type="button" aria-pressed={selected} onClick={() => select(e.expTs)}>{e.label}</button></th>
            <td>{fmtDte(e.dte)}</td>
            <td title={reason} className={incomplete ? "expiry-warn" : "expiry-dim"}>
              {cov ? cov.known + "/" + cov.rows : <Missing reason={reason}/>}
            </td>
            <td>{observed != null ? <span className="expiry-warn" title={reason}>
              {tx("часть ", "partial ")}{money(observed)}</span> : incomplete || e.oiUsd == null ?
              <Missing reason={reason}/> :
              <span className="expiry-amount">{money(e.oiUsd)}
                {e.callUsd != null && e.putUsd != null && <Split call={e.callUsd} put={e.putUsd} max={cap}/>}
              </span>}
            </td>
            <td>{share == null ? <Missing reason={noShare}/> : fraction(share)}</td>
            <td>{e.pcr != null && !incomplete ? <span className={e.pcr > 1 ? "expiry-put" : e.pcr < 1 ? "expiry-call" : ""}>
              {e.pcr > 0 && e.pcr < .01 ? "<0.01" : e.pcr.toFixed(2)}</span>
              : <Missing reason={e.callUsd === 0 ? tx("OI коллов равен нулю", "Call OI is zero") : missing}/>}</td>
            <td>{!universeComplete || e.maxPain == null ? <Missing reason={missing}/> : fmtStrike(e.maxPain)}</td>
            <td className="expiry-dim">{vsF != null ? (vsF > 0 ? "+" : "") + vsF.toFixed(1) + "%" :
              <Missing reason={e.fwd > 0 ? missing : noForward}/>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <div className="expiry-readout">
      <div>
        <strong>{row.label}</strong>
        <span className="expiry-call">Call {money(row.callUsd)}</span>
        <span className="expiry-put">Put {money(row.putUsd)}</span>
        <span>F {forward(row.fwd)}</span>
      </div>
      <p className={entry && entry.known < entry.rows ? "expiry-warn" : "expiry-dim"}>
        {!universeComplete && entry && entry.rows === entry.known ?
          tx("Указаны только полученные контракты", "Received contracts only") : evidence(row,ru)}
        {entry && entry.legacy > 0 && entry.known < entry.rows &&
          tx(". Непроверенные нули скрыты.", ". Unverified zeros are omitted.")}
        {universeComplete && row.callUsd === 0 && tx(" P/C не определён при нулевом OI коллов.", " P/C is undefined with zero call OI.")}
      </p>
    </div>
    {shares && pos.topShare != null && pos.topStrikes.length > 0 && <details className="expiry-rank">
      <summary>{tx("Крупнейшие страйки по всем срокам", "Largest strikes across all expiries")} · {fraction(pos.topShare)} OI</summary>
      {pos.topStrikes.map(s => {
        const relative = spot > 0 ? (s.strike / spot - 1) * 100 : null;
        return <div key={s.strike}>
          <span>{fmtStrike(s.strike)} {relative != null && <small>{relative > 0 ? "+" : ""}{relative.toFixed(1)}%</small>}</span>
          <Split call={s.callUsd} put={s.putUsd} max={pos.topStrikes[0].totalUsd}/>
          <span>{money(s.totalUsd)}</span>
        </div>;
      })}
    </details>}
  </div>;
}
