"use client";

import { useMemo, useState } from "react";
import LineChart from "@/components/options/LineChart";
import { Panel } from "@/components/ui/AnalysisPanel";
import Surface3D, { type Grid3D } from "@/components/surface/Surface3D";
import { linearPositions, strikeMarker } from "@/components/surface/surfaceAxes";
import { Segmented } from "@/components/ui/WorkspaceControls";
import { buildSurface, smilePoints, type ChainRow, type Surface, type TermPoint } from "@/lib/options/analytics";
import { DTE_TICKS, fmtDte, fmtStrike, OPT } from "@/lib/options/format";
import { useT } from "@/i18n/LocaleProvider";

const DTE_OPTIONS = [7, 30, 90, 180, 400] as const;
const SMILE_COLORS = ["#fce2a0", "#fc9d6a", "#e85670", "#b8409a", "#7a2a9a", "#4b2ca0"];

/** Strike × expiry IV as a 3D grid; expiries are placed on a √DTE axis so the front end is not crushed. */
export function ivGrid(surface: Surface, spot: number, labels: { strike: string; days: string; iv: string }): Grid3D {
  const maxDte = Math.max(1, ...surface.expiries.map((e) => e.dte));
  return {
    xLabels: surface.strikes.map(n=>n.toLocaleString("en-US",{maximumFractionDigits:n<1?6:n<100?4:2})),
    yLabels: surface.expiries.map((e) => `${e.label} · ${fmtDte(e.dte)}`),
    xValues:surface.strikes, xPos:linearPositions(surface.strikes),
    xKeys:surface.strikes.map(String), yKeys:surface.expiries.map(e=>e.label),
    units:{x:"USD",y:"UTC",z:"%"},
    expirySpacing:"√days",
    yPos: surface.expiries.map((e) => Math.sqrt(Math.max(e.dte, 0) / maxDte)),
    z: surface.iv,
    xTitle: labels.strike,
    yTitle: labels.days,
    zTitle: labels.iv,
    zFormat: (v) => `${v.toFixed(1)}%`,
    ramp: "iv",
    xMarker: strikeMarker(surface.strikes,spot),
  };
}

type Props = { rows: ChainRow[]; spot: number; range: number | null; term: TermPoint[] };

export default function SurfacePanel({ rows, spot, range, term }: Props) {
  const t = useT();
  const [maxDte, setMaxDte] = useState<number>(90);
  const width = Math.min(range ?? 0.4, 0.6);
  const surface = useMemo(() => buildSurface(rows, spot, Math.max(width, 0.08), maxDte), [rows, spot, width, maxDte]);
  const grid = useMemo(
    () => ivGrid(surface, spot, { strike: t("op.surface.strike"), days: t("op.surface.days"), iv: t("op.surface.iv") }),
    [surface, spot, t],
  );

  const smiles = useMemo(() => {
    const picks = surface.expiries.filter((_, i, a) => a.length <= SMILE_COLORS.length || i % Math.ceil(a.length / SMILE_COLORS.length) === 0).slice(0, SMILE_COLORS.length);
    return picks.map((e, i) => ({
      id: e.label,
      label: `${e.label} · ${fmtDte(e.dte)}`,
      color: SMILE_COLORS[i],
      width: 1.4,
      points: smilePoints(rows.filter((r) => r.exp === e.label && Math.abs(r.strike / spot - 1) <= width)).map((p) => [p.strike, p.iv] as [number, number]),
    }));
  }, [surface.expiries, rows, spot, width]);

  const termSeries = useMemo(
    () => [
      { id: "atm", label: "ATM IV", color: "#fc9d6a", dots: true, points: term.filter((p) => p.atmIv != null && p.dte <= maxDte).map((p) => [p.dte, p.atmIv!] as [number, number]) },
      {
        id: "skew",
        label: "25Δ skew",
        color: OPT.zero,
        dash: "3 3",
        right: true,
        points: term.filter((p) => p.skew25 != null && p.dte <= maxDte).map((p) => [p.dte, p.skew25!] as [number, number]),
      },
    ],
    [term, maxDte],
  );

  return (
    <div className="fade-in flex min-h-0 flex-1 gap-2 overflow-hidden p-2 max-lg:flex-col max-lg:overflow-y-auto">
      <Panel
        className="min-h-[460px] min-w-0 flex-[3]"
        title={t("op.tab.surface")}
        sub={`${surface.expiries.length} expiries · ${surface.min.toFixed(1)}–${surface.max.toFixed(1)}% IV`}
        actions={<Segmented label={t("op.surface.dte")} value={maxDte} onChange={setMaxDte} options={DTE_OPTIONS.map((d) => ({ value: d, label: `${d}d` }))} />}
      >
        <Surface3D className="flex-1" grid={grid} empty={t("op.surface.empty")} />
        <div className="pointer-events-none px-3 pb-2 font-mono text-ui-xs text-neon-ash/70">{t("op.surface.hint")}</div>
      </Panel>
      <div className="flex min-h-0 min-w-0 flex-[2] flex-col gap-2">
        <Panel className="min-h-[260px] flex-1" title={t("op.smile.title", { exp: "×" + smiles.length })} sub={t("op.smile.sub")}>
          <LineChart className="flex-1" series={smiles} markers={[{ x: spot, color: OPT.spot, label: "SPOT" }]} xFormat={fmtStrike} yFormat={(v) => `${v.toFixed(0)}%`} />
        </Panel>
        <Panel className="min-h-[220px] flex-1" title={t("op.term.title")} sub={t("op.term.sub")}>
          <LineChart
            className="flex-1"
            series={termSeries}
            xScale="sqrt"
            xTicks={DTE_TICKS}
            xFormat={fmtDte}
            yFormat={(v) => `${v.toFixed(0)}%`}
            rightFormat={(v) => v.toFixed(1)}
          />
        </Panel>
      </div>
    </div>
  );
}
