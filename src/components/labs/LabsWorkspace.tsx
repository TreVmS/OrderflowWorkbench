"use client";
import type {ReactNode} from "react";
import {Panel} from "@/components/ui/AnalysisPanel";
import {INPUT_CLASS} from "@/components/ui/kit";
export {Panel as LabPanel};
export type LabStat = { label: string; value: ReactNode; tone?: string; title?: string };
export type LabState = "idle" | "loading" | "ok" | "error";

export function LabStatCell({ label, value, tone = "text-whiteout", title }: LabStat) {
  return (
    <div className="flex min-w-0 shrink-0 flex-col justify-center gap-0.5 px-3" title={title}>
      <span className="text-ui-xs text-neon-ash/80">{label}</span>
      <span className={`truncate font-mono text-ui tabular-nums ${tone}`}>{value}</span>
    </div>
  );
}

/** Grid of labelled numbers inside a panel. */
export function LabTiles({ items, cols = 2 }: { items: LabStat[]; cols?: 2 | 3 | 4 }) {
  const grid = cols === 4 ? "grid-cols-2 sm:grid-cols-4" : cols === 3 ? "grid-cols-3" : "grid-cols-2";
  return (
    <div className={`grid gap-px bg-graphite-light/40 ${grid}`}>
      {items.map((s) => (
        <div key={s.label} className="min-w-0 bg-[#050608] px-3 py-2" title={s.title}>
          <div className="text-ui-xs text-neon-ash">{s.label}</div>
          <div className={`mt-0.5 truncate font-mono text-ui tabular-nums ${s.tone ?? "text-whiteout"}`}>{s.value}</div>
        </div>
      ))}
    </div>
  );
}

export function LabNote({ children, tone = "text-neon-ash" }: { children: ReactNode; tone?: string }) {
  return <p className={`px-3 py-2 text-ui-xs leading-relaxed ${tone}`}>{children}</p>;
}

export function LabEmpty({ children }: { children: ReactNode }) {
  return <div className="flex min-h-[160px] flex-1 items-center justify-center px-4 text-center text-ui-sm text-neon-ash">{children}</div>;
}

/** Number input in the controls bar. */
export function LabNumber({ label, value, onChange, width = "w-24", suffix, placeholder, min, max, step, title }: {
  label: string; value: number | ""; onChange: (v: number | "") => void; width?: string; suffix?: string; placeholder?: string; min?: number; max?: number; step?: number; title?: string;
}) {
  return (
    <label className="flex shrink-0 items-center gap-1.5" title={title}>
      <span className="text-ui-xs text-neon-ash">{label}</span>
      <input type="number" inputMode="decimal" value={value} placeholder={placeholder} min={min} max={max} step={step}
        onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        className={`${INPUT_CLASS} ${width} font-mono tabular-nums`} />
      {suffix && <span className="font-mono text-ui-xs text-neon-ash">{suffix}</span>}
    </label>
  );
}

/** Primary action of a model, the same button on every workspace. */
export function LabRunButton({ onRun, pending, ru, disabled = false, label }: { onRun: () => void; pending: boolean; ru: boolean; disabled?: boolean; label?: string }) {
  return (
    <button type="button" disabled={pending || disabled} onClick={onRun}
      className="relative h-7 shrink-0 overflow-hidden rounded-md bg-accent px-4 text-ui-sm font-medium text-white transition-colors hover:bg-accent/90 disabled:opacity-50">
      {pending && <span className="absolute inset-y-0 left-0 w-1/3 animate-pulse bg-white/20" />}
      <span className="relative">{pending ? (ru ? "Считаем…" : "Running…") : (label ?? (ru ? "Рассчитать" : "Run"))}</span>
    </button>
  );
}

/**
 * Common workspace of a Labs model, laid out like the liquidation map:
 * title and review on top, controls, a strip of key numbers, the main chart
 * with a results rail on the right, and a hint line at the bottom.
 */
