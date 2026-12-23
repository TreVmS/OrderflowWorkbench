"use client";

import { useT } from "@/i18n/LocaleProvider";

/** Series / distribution switch inside a pane legend — same place in both modes. */
export default function PaneViewModeToggle({
  viewMode,
  onChange,
}: {
  viewMode: "series" | "distribution";
  onChange: (mode: "series" | "distribution") => void;
}) {
  const t = useT();
  const item = (mode: "series" | "distribution", label: string, hint: string) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onChange(mode);
      }}
      aria-pressed={viewMode === mode}
      title={hint}
      className={`rounded-[4px] px-2 py-[5px] text-ui-xs font-medium leading-none transition-colors ${
        viewMode === mode ? "bg-brand-ice/15 text-brand-ice" : "text-[#6b7280] hover:text-[#e6e9ef]"
      }`}
    >
      {label}
    </button>
  );
  return (
    <span
      role="group"
      aria-label={t("chart.paneMode.distribution")}
      className="pointer-events-auto flex shrink-0 items-center gap-0.5 rounded-md border border-white/[0.06] bg-[#0f131c]/92 p-0.5 shadow-[0_2px_8px_rgba(0,0,0,0.5)]"
    >
      {item("series", t("chart.paneMode.seriesShort"), t("chart.paneMode.seriesHint"))}
      {item("distribution", t("chart.paneMode.distributionShort"), t("chart.paneMode.distributionHint"))}
    </span>
  );
}
