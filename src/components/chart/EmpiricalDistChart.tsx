"use client";

/** Empirical distribution (KDE + histogram) from real history — not a fitted normal. */

export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  const t = pos - lo;
  return sorted[lo]! * (1 - t) + sorted[hi]! * t;
}

export function kdeBandwidth(pts: number[]): number {
  const n = pts.length;
  if (n < 2) return 1;
  const mean = pts.reduce((a, b) => a + b, 0) / n;
  const variance = pts.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1);
  const std = Math.sqrt(Math.max(variance, 0));
  const sorted = [...pts].sort((a, b) => a - b);
  const iqr = quantile(sorted, 0.75) - quantile(sorted, 0.25);
  const sigma = Math.min(std, iqr > 0 ? iqr / 1.34 : std) || std || 1e-6;
  return Math.max(1.06 * sigma * Math.pow(n, -0.2), Math.abs(sigma) * 0.05, 1e-9);
}

export function kdeAt(x: number, pts: number[], h: number): number {
  let s = 0;
  const inv = 1 / (h * Math.SQRT2 * Math.sqrt(Math.PI));
  for (let i = 0; i < pts.length; i++) {
    const u = (x - pts[i]!) / h;
    s += Math.exp(-0.5 * u * u);
  }
  return (s * inv) / pts.length;
}

export type DistRegime = "typical" | "elevated" | "low" | "extreme_high" | "extreme_low";

export function classifyCurrent(
  current: number,
  sorted: number[],
): { regime: DistRegime; percentile: number } {
  if (sorted.length === 0) return { regime: "typical", percentile: 0.5 };
  let below = 0;
  for (const v of sorted) {
    if (v < current) below += 1;
    else break;
  }
  let equal = 0;
  for (const v of sorted) {
    if (v === current) equal += 1;
  }
  const percentile = (below + equal * 0.5) / sorted.length;
  const p10 = quantile(sorted, 0.1);
  const p25 = quantile(sorted, 0.25);
  const p75 = quantile(sorted, 0.75);
  const p90 = quantile(sorted, 0.9);

  let regime: DistRegime = "typical";
  if (current < p10) regime = "extreme_low";
  else if (current > p90) regime = "extreme_high";
  else if (current < p25) regime = "low";
  else if (current > p75) regime = "elevated";
  return { regime, percentile };
}

export function regimeLabel(regime: DistRegime): string {
  switch (regime) {
    case "typical":
      return "typical (IQR)";
    case "elevated":
      return "elevated";
    case "low":
      return "low";
    case "extreme_high":
      return "extreme high";
    case "extreme_low":
      return "extreme low";
  }
}

export function regimeClass(regime: DistRegime): string {
  switch (regime) {
    case "typical":
      return "text-neon-ash";
    case "elevated":
    case "low":
      return "text-amber-400/90";
    case "extreme_high":
    case "extreme_low":
      return "text-rose-400/90";
  }
}

function regimeFill(regime: DistRegime): string {
  switch (regime) {
    case "typical":
      return "#797d86";
    case "elevated":
    case "low":
      return "#fbbf24";
    case "extreme_high":
    case "extreme_low":
      return "#fb7185";
  }
}

/**
 * All labels live inside the SVG — no HTML footer that parent popovers clip.
 * `compact` only tightens padding for narrow panes.
 */
export default function EmpiricalDistChart({
  values,
  current,
  width = 280,
  height = 100,
  className = "",
  compact = false,
}: {
  values: number[];
  current: number | null;
  width?: number;
  height?: number;
  className?: string;
  compact?: boolean;
}) {
  const pts = values.filter((v) => Number.isFinite(v));
  if (pts.length < 5) {
    return (
      <div
        className={`flex items-center justify-center font-mono text-ui-xs text-gray-600 ${className}`}
        style={{ width, height }}
      >
        Need ≥5 bars of history
      </div>
    );
  }

  const sorted = [...pts].sort((a, b) => a - b);
  const p02 = quantile(sorted, 0.02);
  const p98 = quantile(sorted, 0.98);
  const p25 = quantile(sorted, 0.25);
  const p50 = quantile(sorted, 0.5);
  const p75 = quantile(sorted, 0.75);
  const dataMin = sorted[0]!;
  const dataMax = sorted[sorted.length - 1]!;
  const spanRaw = Math.max(p98 - p02, dataMax - dataMin, 1e-12);
  const pad = spanRaw * 0.08;
  const xMin = Math.min(dataMin, p02) - pad;
  const xMax = Math.max(dataMax, p98) + pad;
  const xSpan = xMax - xMin || 1;

  const h = kdeBandwidth(pts);
  const padX = compact ? 4 : 8;
  const padTop = compact ? 2 : 6;
  // Compact: one overlay line; keep plot on the pane floor (no empty strip).
  const padBottom = compact ? 12 : 22;
  const plotW = Math.max(1, width - padX * 2);
  const plotH = Math.max(1, height - padTop - padBottom);

  const steps = 72;
  const densities: { x: number; d: number }[] = [];
  let peak = 0;
  for (let i = 0; i <= steps; i++) {
    const x = xMin + (i / steps) * xSpan;
    const d = kdeAt(x, pts, h);
    densities.push({ x, d });
    if (d > peak) peak = d;
  }
  if (peak <= 0) peak = 1;

  const bins = Math.min(18, Math.max(8, Math.round(Math.sqrt(pts.length))));
  const binW = xSpan / bins;
  const counts = new Array(bins).fill(0) as number[];
  for (const v of pts) {
    let bi = Math.floor(((v - xMin) / xSpan) * bins);
    if (bi < 0) bi = 0;
    if (bi >= bins) bi = bins - 1;
    counts[bi]! += 1;
  }
  const maxCount = Math.max(...counts, 1);

  const toX = (x: number) => padX + ((x - xMin) / xSpan) * plotW;
  const toY = (d: number) => padTop + plotH - (d / peak) * plotH;
  const baselineY = padTop + plotH;

  const curve = densities
    .map((p, i) => `${i === 0 ? "M" : "L"}${toX(p.x).toFixed(1)} ${toY(p.d).toFixed(1)}`)
    .join(" ");

  const lastDens = densities[densities.length - 1];
  const firstDens = densities[0];
  const areaFill =
    firstDens && lastDens
      ? `${curve} L${toX(lastDens.x).toFixed(1)} ${baselineY.toFixed(1)} L${toX(firstDens.x).toFixed(1)} ${baselineY.toFixed(1)} Z`
      : "";

  const iqrLeft = toX(p25);
  const iqrWidth = Math.max(0, toX(p75) - iqrLeft);

  const cur = current != null && Number.isFinite(current) ? current : null;
  const curClamped = cur != null ? Math.min(xMax, Math.max(xMin, cur)) : null;
  const curX = curClamped != null ? toX(curClamped) : null;
  const curY = curClamped != null ? toY(kdeAt(curClamped, pts, h)) : null;
  const { regime, percentile } =
    cur != null ? classifyCurrent(cur, sorted) : { regime: "typical" as DistRegime, percentile: 0.5 };

  const metaY = height - (compact ? 5 : 16);
  const regimeY = height - 5;

  return (
    <div className={`h-full w-full ${className}`.trim()} style={{ width, height }}>
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="block"
        aria-hidden
      >
        {iqrWidth > 0 && (
          <rect
            x={iqrLeft}
            y={padTop}
            width={iqrWidth}
            height={plotH}
            fill="currentColor"
            className="text-white/[0.04]"
          />
        )}

        {counts.map((c, i) => {
          const x0 = xMin + i * binW;
          const barH = (c / maxCount) * plotH * 0.38;
          return (
            <rect
              key={i}
              x={toX(x0)}
              y={baselineY - barH}
              width={Math.max(1, (binW / xSpan) * plotW - 0.8)}
              height={barH}
              fill="currentColor"
              className="text-white/[0.1]"
            />
          );
        })}

        {areaFill && (
          <path d={areaFill} fill="currentColor" className="text-neon-ash/[0.14]" />
        )}

        <path
          d={curve}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-neon-ash"
          vectorEffect="non-scaling-stroke"
        />

        <line
          x1={toX(p50)}
          y1={padTop}
          x2={toX(p50)}
          y2={baselineY}
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="2 3"
          className="text-gray-500"
          vectorEffect="non-scaling-stroke"
        />

        {curX != null && curY != null && (
          <>
            <line
              x1={curX}
              y1={padTop}
              x2={curX}
              y2={baselineY}
              stroke="currentColor"
              strokeWidth="1.35"
              className="text-neon-glow/85"
              vectorEffect="non-scaling-stroke"
            />
            <circle cx={curX} cy={curY} r={3.2} fill="currentColor" className="text-neon-glow" />
          </>
        )}

        {compact ? (
          <>
            <text x={padX} y={metaY} className="fill-gray-500 font-mono" style={{ fontSize: 10 }}>
              {`${regimeLabel(regime)} · med ${p50.toPrecision(3)}`}
            </text>
            {cur != null && (
              <text
                x={width - padX}
                y={metaY}
                textAnchor="end"
                className="fill-gray-400 font-mono"
                style={{ fontSize: 10 }}
              >
                {`percentile ${(percentile * 100).toFixed(0)}`}
              </text>
            )}
          </>
        ) : (
          <>
            <text x={padX} y={metaY} className="fill-gray-500 font-mono" style={{ fontSize: 10 }}>
              {`n=${pts.length} · med ${p50.toPrecision(3)}`}
            </text>
            {cur != null && (
              <>
                <text
                  x={padX}
                  y={regimeY}
                  className="font-mono"
                  style={{ fontSize: 10, fill: regimeFill(regime) }}
                >
                  {regimeLabel(regime)}
                </text>
                <text
                  x={width - padX}
                  y={regimeY}
                  textAnchor="end"
                  className="fill-gray-400 font-mono"
                  style={{ fontSize: 10 }}
                >
                  {`percentile ${(percentile * 100).toFixed(0)}`}
                </text>
              </>
            )}
          </>
        )}
      </svg>
    </div>
  );
}
