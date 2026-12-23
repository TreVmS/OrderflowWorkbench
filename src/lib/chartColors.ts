export const CHART_PRESET_COLORS = [
  "#2f81f7",
  "#26a69a",
  "#ef5350",
  "#d29922",
  "#a371f7",
  "#f778ba",
  "#58a6ff",
];

/** Apply opacity to #RRGGBB hex for Workbench chart series colors. */
export function resolveSeriesColor(baseColor: string, opacity = 1): string {
  const alpha = Math.min(1, Math.max(0, opacity));
  if (alpha >= 0.999) return baseColor;
  if (baseColor.startsWith("#") && baseColor.length === 7) {
    const a = Math.round(alpha * 255)
      .toString(16)
      .padStart(2, "0");
    return `${baseColor}${a}`;
  }
  if (baseColor.startsWith("#") && baseColor.length === 9) {
    const a = Math.round(alpha * 255)
      .toString(16)
      .padStart(2, "0");
    return `${baseColor.slice(0, 7)}${a}`;
  }
  return baseColor;
}

export function areaFillColors(baseColor: string, opacity = 1) {
  const line = resolveSeriesColor(baseColor, opacity);
  const hex = line.slice(0, 7);
  return {
    lineColor: line,
    topColor: resolveSeriesColor(hex, opacity * 0.35),
    bottomColor: resolveSeriesColor(hex, 0.04),
  };
}
