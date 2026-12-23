"use client";

import { useId } from "react";
import { completeVarHistogram, namedVarLevel, varMoney, varPercentagePoints, varProbability } from "@/lib/labs/varEvidence";
import type { VarHorizon } from "@/lib/labs/types";
import { LabEmpty, LabNote, LabPanel } from "./LabsWorkspace";
import { C, Chart, GridX, GridY, Legend, linear, ticks } from "./viz/kit";

const ROW = 66;
const TOP = 16;
const valid = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value);
const count = new Intl.NumberFormat("en-US");
const paths = (value: number) => Number.isSafeInteger(value) && value > 0 ? count.format(value) : "—";

/** P&L stays on a signed % axis. The optional budget does not change the viewing
 * scale or masquerade as a modeled quantile. */
export function TailRidge({ rows, budgetPct, ru }: { rows: VarHorizon[]; budgetPct: number | null; ru: boolean }) {
  const namespace = useId();
  const entries = rows.map((row) => ({ row, histogram: completeVarHistogram(row) }));
  const present = entries.flatMap(({ row, histogram }) => histogram ? [{ row, histogram }] : []);
  if (!present.length) return <LabEmpty>{ru ? "Полные распределения не получены." : "No complete P&L distributions were returned."}</LabEmpty>;
  const lo = Math.min(0, ...present.map(({ histogram }) => histogram.edges[0]));
  const hi = Math.max(0, ...present.map(({ histogram }) => histogram.edges.at(-1)!));
  const budgetLine = budgetPct === null ? null : -budgetPct;
  const budgetVisible = budgetLine !== null && budgetLine >= lo && budgetLine <= hi;
  const chartBottom = TOP + rows.length * ROW + 8;
  const displayed = new Set<string>();
  const prepared = entries.map(({ row, histogram }) => {
    const tail95 = namedVarLevel(row, 0.95), tail99 = namedVarLevel(row, 0.99);
    const from = histogram?.edges[0], to = histogram?.edges.at(-1);
    const mark = (v: number | undefined) => valid(v) && from !== undefined && to !== undefined && -v >= from && -v <= to ? -v : null;
    const v95 = mark(tail95?.var_pct), v99 = mark(tail99?.var_pct), es99 = mark(tail99?.es_pct);
    if (v95 !== null) displayed.add("95");
    if (v99 !== null) displayed.add("99");
    if (es99 !== null) displayed.add("es");
    return { row, histogram, v95, v99, es99 };
  });
  return <>
    <Chart height={chartBottom + 23} label={ru ? "Распределения P&L по горизонтам" : "P&L distributions by horizon"}>
      {(w) => {
        const left = 104, right = 18;
        const x = linear([lo, hi], [left, w - right]);
        const tk = ticks(lo, hi, Math.max(3, Math.floor((w - left - right) / 88)));
        return <>
          <GridX scale={x} values={tk} y0={TOP} y1={chartBottom} format={varPercentagePoints} labelY={chartBottom + 15} />
          <line x1={x(0)} x2={x(0)} y1={TOP} y2={chartBottom} stroke={C.axis} />
          {prepared.map(({ row, histogram, v95, v99, es99 }, i) => {
            const base = TOP + (i + 1) * ROW;
            const area = histogram && (() => {
              const { counts, edges } = histogram;
              const peak = Math.max(1, ...counts);
              const ridge = counts.map((n, k) => `${x((edges[k] + edges[k + 1]) / 2)},${base - (n / peak) * 41}`);
              return `M${x(edges[0])},${base} L${ridge.join(" L")} L${x(edges.at(-1)!)},${base} Z`;
            })();
            const clip = `${namespace}-tail-${i}`;
            return <g key={row.horizon} data-var-ridge={row.horizon}>
              <text x={8} y={base - 37} fill={C.white} fontSize={12}>{row.horizon}</text>
              <text x={8} y={base - 21} fill={C.label} fontSize={10}>{ru ? "P(убыток)" : "P(loss)"} {varProbability(row.p_loss)}</text>
              <text x={8} y={base - 7} fill={C.label} fontSize={10}>{paths(row.paths)} {ru ? "путей" : "paths"}</text>
              <line x1={left} x2={w - right} y1={base} y2={base} stroke={C.axis} />
              {area ? <>
                <path d={area} fill="rgba(38,119,254,.18)" stroke={C.up} strokeOpacity={0.65} />
                {v95 !== null && <>
                  <defs><clipPath id={clip}><rect x={left} y={base - 49} width={Math.max(0, x(v95) - left)} height={50} /></clipPath></defs>
                  <path d={area} fill="rgba(240,70,90,.32)" stroke={C.down} clipPath={`url(#${clip})`} />
                  <line data-var-marker="var95" x1={x(v95)} x2={x(v95)} y1={base - 48} y2={base} stroke={C.downText} strokeDasharray="3 3" />
                </>}
                {v99 !== null && <line data-var-marker="var99" x1={x(v99)} x2={x(v99)} y1={base - 49} y2={base} stroke={C.down} strokeWidth={1.5} />}
                {es99 !== null && <path data-var-marker="es99" d={`M${x(es99)},${base - 2} l-4,6 h8 Z`} fill={C.downText} />}
              </> : <text x={left + 6} y={base - 20} fill={C.label} fontSize={11}>{ru ? "Распределение недоступно" : "Distribution unavailable"}</text>}
            </g>;
          })}
          {budgetVisible && <line data-var-budget-marker="true" x1={x(budgetLine)} x2={x(budgetLine)} y1={TOP - 3} y2={chartBottom} stroke={C.warn} strokeDasharray="6 3" strokeWidth={1.5} />}
        </>;
      }}
    </Chart>
    <Legend items={[
      ...(displayed.has("95") ? [{ color: C.downText, label: ru ? "VaR 95% и хвост левее" : "VaR 95% and its lower tail", dash: true }] : []),
      ...(displayed.has("99") ? [{ color: C.down, label: "VaR 99%" }] : []),
      ...(displayed.has("es") ? [{ color: C.downText, label: "△ ES 99%" }] : []),
      ...(budgetVisible ? [{ color: C.warn, label: ru ? "Бюджет убытка" : "Loss budget", dash: true }] : []),
    ]} />
    {!budgetVisible && budgetLine !== null && <LabNote tone="text-amber-200">{ru ? "Линия бюджета вне показанного диапазона P&L." : "The loss budget is outside the plotted P&L range."}</LabNote>}
  </>;
}

/** Missing points break the line; no zero-valued origin is passed off as an estimate. */
export function VarTermStructure({ rows, ru }: { rows: VarHorizon[]; ru: boolean }) {
  const sorted = rows.filter((r) => Number.isFinite(r.steps) && r.steps > 0).sort((a, b) => a.steps - b.steps);
  const series = [
    { key: "v95", color: C.downText, dash: true, get: (r: VarHorizon) => namedVarLevel(r, 0.95)?.var_pct, label: "VaR 95%" },
    { key: "v99", color: C.down, dash: false, get: (r: VarHorizon) => namedVarLevel(r, 0.99)?.var_pct, label: "VaR 99%" },
    { key: "es99", color: "#ff5c9a", dash: false, get: (r: VarHorizon) => namedVarLevel(r, 0.99)?.es_pct, label: "ES 99%" },
    { key: "intra", color: C.warn, dash: true, get: (r: VarHorizon) => namedVarLevel(r, 0.95)?.intrahorizon_var_pct, label: ru ? "VaR 95% внутри" : "Intra-horizon VaR 95%" },
  ].filter((s) => sorted.some((r) => valid(s.get(r))));
  if (!series.length) return <LabEmpty>{ru ? "Оценки риска не получены." : "No matching risk levels were returned."}</LabEmpty>;
  const values = sorted.flatMap((r) => series.map((s) => s.get(r)).filter(valid));
  const min = Math.min(0, ...values), max = Math.max(0, ...values), pad = Math.max(0.1, (max - min) * .08);
  const start = Math.sqrt(sorted[0].steps), end = Math.sqrt(sorted.at(-1)!.steps);
  return <>
    <Chart height={170} label={ru ? "VaR и ES по горизонтам" : "VaR and ES by horizon"}>
      {(w) => {
        const x = linear([start < end ? start : 0, end], [42, w - 24]);
        const y = linear([min - pad, max + pad], [146, 12]);
        return <>
          <GridY scale={y} values={ticks(min - pad, max + pad, 4)} x0={42} x1={w - 24} format={varPercentagePoints} labelX={37} />
          {sorted.map((r) => <text key={r.horizon} x={x(Math.sqrt(r.steps))} y={163} fill={C.label} fontSize={10} textAnchor="middle">{r.horizon}</text>)}
          {series.map((s) => {
            let previous: string | null = null;
            const line: string[] = [];
            const marks = sorted.map((r) => {
              const value = s.get(r);
              if (!valid(value)) { previous = null; return null; }
              const cx = x(Math.sqrt(r.steps)), cy = y(value), here = `${cx},${cy}`;
              line.push(previous === null ? `M${here}` : `L${here}`);
              previous = here;
              return <circle key={r.horizon} data-var-level={s.key} data-var-horizon={r.horizon} cx={cx} cy={cy} r={2.5} fill={s.color} />;
            });
            return <g key={s.key}><path d={line.join(" ")} fill="none" stroke={s.color} strokeWidth={1.6} strokeDasharray={s.dash ? "4 3" : undefined} />{marks}</g>;
          })}
        </>;
      }}
    </Chart>
    <Legend items={series} />
  </>;
}

export function VarRiskSummary({ rows, ru }: { rows: VarHorizon[]; ru: boolean }) {
  if (!rows.length) return <LabEmpty>—</LabEmpty>;
  return <div className="divide-y divide-graphite-light/70">
    {rows.map((row) => {
      const lower = namedVarLevel(row, 0.95), higher = namedVarLevel(row, 0.99);
      const values = [["VaR 95%", lower?.var, lower?.var_pct], ["ES 95%", lower?.es, lower?.es_pct], ["VaR 99%", higher?.var, higher?.var_pct], ["ES 99%", higher?.es, higher?.es_pct]] as const;
      return <section key={row.horizon} data-var-summary-horizon={row.horizon} className="px-3 py-2">
        <h4 className="flex flex-wrap justify-between gap-x-3 font-mono text-[12px] text-cloud"><span>{row.horizon}</span><span className="text-[11px] text-neon-ash">{paths(row.paths)} {ru ? "путей" : "paths"}</span></h4>
        <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
          {values.map(([label, money, share]) => <div key={label} className="min-w-0">
            <dt className="text-[11px] text-neon-ash">{label}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-1.5 font-mono text-[12px] tabular-nums text-cloud"><span>{varMoney(money)}</span><span className="text-[10px] text-neon-ash">{varPercentagePoints(share)}</span></dd>
          </div>)}
        </dl>
        <p className="mt-2 border-t border-graphite-light/50 pt-1.5 text-[11px] text-neon-ash">
          {ru ? "VaR 95% в худшей точке" : "Intra-horizon VaR 95%"} <span className="ml-1 font-mono tabular-nums text-amber-200">{varMoney(lower?.intrahorizon_var)} / {varPercentagePoints(lower?.intrahorizon_var_pct)}</span>
        </p>
      </section>;
    })}
  </div>;
}

export function VarBudgetSummary({ rows, budget, share, ru }: { rows: VarHorizon[]; budget: number; share: number; ru: boolean }) {
  return <LabPanel title={ru ? "Превышение бюджета убытка" : "Loss budget breach"} sub={`${varMoney(budget)} · ${varPercentagePoints(share)} ${ru ? "от размера сценария" : "of scenario size"}`}>
    <table className="analysis-table">
      <thead><tr><th>{ru ? "Горизонт" : "Horizon"}</th><th>{ru ? "На закрытии" : "At close"}</th><th>{ru ? "В любой момент" : "Any time"}</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.horizon}>
        <td>{row.horizon}</td><td>{varProbability(row.p_budget_breach_close)}</td><td>{varProbability(row.p_budget_breach_any_time)}</td>
      </tr>)}</tbody>
    </table>
    <LabNote>{ru ? "Доли модельных путей относительно введённой суммы, не VaR или ES." : "Shares of simulated paths that meet or exceed the entered amount, not VaR or expected shortfall."}</LabNote>
  </LabPanel>;
}
