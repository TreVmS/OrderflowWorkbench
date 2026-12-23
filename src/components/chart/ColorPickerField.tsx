"use client";

import { CHART_PRESET_COLORS } from "@/lib/chartColors";

interface Props {
  value?: string;
  onChange: (color: string | undefined) => void;
  label?: string;
}

/** Preset swatches + native color input. */
export default function ColorPickerField({ value, onChange, label = "Цвет" }: Props) {
  const custom = value && !CHART_PRESET_COLORS.includes(value) ? value : "#58a6ff";

  return (
    <div>
      {label ? (
        <span className="mb-1.5 block text-ui-xs text-gray-600">
          {label}
        </span>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5">
        {CHART_PRESET_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            title={color}
            className={`h-5 w-5 rounded-full border transition-transform duration-150 ${
              value === color
                ? "scale-110 border-whiteout"
                : "border-transparent hover:scale-105"
            }`}
            style={{ backgroundColor: color }}
            onClick={() => onChange(color)}
          />
        ))}
        <label
          className="relative flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-graphite-light"
          title="Свой цвет"
        >
          <input
            type="color"
            value={custom}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            onChange={(e) => onChange(e.target.value)}
          />
          <span
            className="pointer-events-none h-full w-full rounded-full"
            style={{
              background:
                value && !CHART_PRESET_COLORS.includes(value)
                  ? value
                  : "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)",
            }}
          />
        </label>
        <button
          type="button"
          className="rounded border border-dashed border-graphite-light px-1.5 py-0.5 font-mono text-ui-xs text-gray-500 transition-colors hover:border-white/25 hover:text-gray-300"
          onClick={() => onChange(undefined)}
        >
          авто
        </button>
      </div>
    </div>
  );
}
