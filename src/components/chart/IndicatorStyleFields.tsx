"use client";

import { useState } from "react";
import type { LineStyle } from "@/lib/layout";
import ColorPickerField from "@/components/chart/ColorPickerField";
import { SettingsField, SettingsSegButton } from "@/components/chart/SettingsDrawerShell";
import type { CustomMetricParamDef } from "@/lib/customMetrics/schema";
import { customOptionLabel, customParamLabel } from "@/lib/customMetrics/schema";

/**
 * Style and input controls shared by the metric and model settings drawers, so every indicator
 * on the chart is tuned with the same fields in the same order.
 */

const LINE_STYLES: { id: LineStyle; ru: string; en: string; dash: string }[] = [
  { id: "solid", ru: "Сплошная", en: "Solid", dash: "" },
  { id: "dashed", ru: "Штрих", en: "Dashed", dash: "5 3" },
  { id: "dotted", ru: "Точки", en: "Dotted", dash: "1.5 2.5" },
];

export function LineStyleFields({
  ru,
  color,
  opacity,
  lineWidth,
  lineStyle,
  showLine = true,
  onChange,
}: {
  ru: boolean;
  color?: string;
  opacity?: number;
  lineWidth?: number;
  lineStyle?: LineStyle;
  /** Histograms have no line width or dash. */
  showLine?: boolean;
  onChange: (patch: { color?: string; opacity?: number; lineWidth?: number; lineStyle?: LineStyle }) => void;
}) {
  const width = lineWidth ?? (showLine ? 1.3 : 1);
  const op = Math.round((opacity ?? 1) * 100);
  return (
    <>
      <SettingsField label={ru ? "Цвет" : "Colour"}>
        <ColorPickerField value={color} onChange={(c) => onChange({ color: c })} label="" />
      </SettingsField>
      {showLine && (
        <>
          <SettingsField label={ru ? "Толщина" : "Line width"}>
            <div className="flex flex-wrap gap-1">
              {[1, 1.5, 2, 3, 4].map((w) => (
                <SettingsSegButton
                  key={w}
                  active={Math.abs(width - w) < 0.26}
                  onClick={() => onChange({ lineWidth: w })}
                  title={`${w}px`}
                >
                  <svg width="22" height="8" viewBox="0 0 22 8" aria-hidden="true">
                    <line x1="1" y1="4" x2="21" y2="4" stroke="currentColor" strokeWidth={w} strokeLinecap="round" />
                  </svg>
                </SettingsSegButton>
              ))}
            </div>
          </SettingsField>
          <SettingsField label={ru ? "Линия" : "Line style"}>
            <div className="flex flex-wrap gap-1">
              {LINE_STYLES.map((s) => (
                <SettingsSegButton
                  key={s.id}
                  active={(lineStyle ?? "solid") === s.id}
                  onClick={() => onChange({ lineStyle: s.id })}
                  title={ru ? s.ru : s.en}
                >
                  <svg width="22" height="8" viewBox="0 0 22 8" className="mr-1" aria-hidden="true">
                    <line x1="1" y1="4" x2="21" y2="4" stroke="currentColor" strokeWidth="1.6" strokeDasharray={s.dash} />
                  </svg>
                  {ru ? s.ru : s.en}
                </SettingsSegButton>
              ))}
            </div>
          </SettingsField>
        </>
      )}
      <SettingsField label={`${ru ? "Прозрачность" : "Opacity"} · ${op}%`}>
        <input
          type="range"
          min={20}
          max={100}
          value={op}
          aria-label={ru ? "Прозрачность" : "Opacity"}
          className="w-full accent-[var(--color-neon-glow)]"
          onChange={(e) => onChange({ opacity: Number(e.target.value) / 100 })}
        />
      </SettingsField>
    </>
  );
}

/** One custom-indicator input: a slider with a number box, or option buttons for a choice. */
export function ParamField({
  param,
  value,
  ru,
  onChange,
}: {
  param: CustomMetricParamDef;
  value: number;
  ru: boolean;
  onChange: (v: number) => void;
}) {
  const label = customParamLabel(param, ru ? "ru" : "en");
  if (param.type === "choice" && param.options) {
    const many = param.options.length > 3;
    return (
      <SettingsField label={label}>
        {many ? (
          <select
            aria-label={label}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            className="h-7 w-full rounded border border-graphite-light bg-graphite-deep px-2 font-mono text-[11px] text-whiteout"
          >
            {param.options.map((o) => (
              <option key={o.value} value={o.value}>
                {customOptionLabel(o, ru ? "ru" : "en")}
              </option>
            ))}
          </select>
        ) : (
          <div className="flex flex-wrap gap-1">
            {param.options.map((o) => (
              <SettingsSegButton key={o.value} active={value === o.value} onClick={() => onChange(o.value)}>
                {customOptionLabel(o, ru ? "ru" : "en")}
              </SettingsSegButton>
            ))}
          </div>
        )}
      </SettingsField>
    );
  }
  // A slider over thousands of bars is too coarse; it stops at a sensible range and the box takes the rest.
  const sliderMax = Math.min(param.max, Math.max(param.default * 4, param.min + 20));
  return (
    <SettingsField label={label} hint={value !== param.default ? `${ru ? "По умолчанию" : "Default"}: ${param.default}` : undefined}>
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={param.min}
          max={sliderMax}
          step={param.step}
          value={Math.min(value, sliderMax)}
          aria-label={label}
          className="min-w-0 flex-1 accent-[var(--color-neon-glow)]"
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <input
          type="number"
          min={param.min}
          max={param.max}
          step={param.step}
          value={value}
          aria-label={label}
          className="h-7 w-16 shrink-0 rounded border border-graphite-light bg-graphite-deep px-1.5 text-right font-mono text-[11px] text-whiteout"
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
    </SettingsField>
  );
}

/** Horizontal guide levels with an optional zone tint between the outer ones. */
export function LevelsField({
  ru,
  levels,
  isDefault,
  fill,
  onChange,
  onReset,
  onFill,
}: {
  ru: boolean;
  levels: number[];
  isDefault: boolean;
  fill: boolean;
  onChange: (levels: number[]) => void;
  onReset: () => void;
  onFill: (on: boolean) => void;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const n = Number(draft.replace(",", "."));
    if (!Number.isFinite(n) || levels.includes(n) || levels.length >= 6) return;
    onChange([...levels, n].sort((a, b) => b - a));
    setDraft("");
  };
  return (
    <SettingsField
      label={ru ? "Уровни" : "Levels"}
      hint={ru ? "Пунктирные линии в панели индикатора. Пустой список скрывает их." : "Dashed lines in the indicator pane. An empty list hides them."}
    >
      <div className="flex flex-wrap items-center gap-1">
        {levels.map((l) => (
          <span key={l} className="inline-flex h-6 items-center gap-1 rounded border border-graphite-light bg-graphite-deep pl-2 pr-1 font-mono text-ui-xs text-whiteout">
            {l}
            <button
              type="button"
              aria-label={`${ru ? "Убрать уровень" : "Remove level"} ${l}`}
              onClick={() => onChange(levels.filter((x) => x !== l))}
              className="px-0.5 text-gray-500 hover:text-bear"
            >
              ×
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
          }}
          inputMode="decimal"
          placeholder={ru ? "+ уровень" : "+ level"}
          aria-label={ru ? "Новый уровень" : "New level"}
          className="h-6 w-20 rounded border border-dashed border-graphite-light bg-transparent px-1.5 font-mono text-ui-xs text-whiteout placeholder:text-gray-600 focus:border-white/30 focus:outline-none"
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        <SettingsSegButton active={fill} onClick={() => onFill(!fill)}>
          {ru ? "Заливка зоны" : "Zone fill"}
        </SettingsSegButton>
        {!isDefault && (
          <SettingsSegButton active={false} onClick={onReset}>
            {ru ? "Уровни по умолчанию" : "Default levels"}
          </SettingsSegButton>
        )}
      </div>
    </SettingsField>
  );
}
