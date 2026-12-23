"use client";

import { useMemo } from "react";
import { Panel } from "@/components/ui/AnalysisPanel";
export { Panel } from "@/components/ui/AnalysisPanel";
import GexChart, { type GexMode, type GexOrientation } from "@/components/options/GexChart";
import LineChart from "@/components/options/LineChart";
import { Segmented } from "@/components/ui/WorkspaceControls";
import type { ChainSummary, StrikeExposure, TermPoint } from "@/lib/options/analytics";
import { compactUsd, DTE_TICKS, fmtDte, fmtPct, fmtStrike, fmtUsdSigned, OPT } from "@/lib/options/format";
import { fmtQty, fmtUsd } from "@/lib/orderflow/format";
import { useT } from "@/i18n/LocaleProvider";

type Props = {
  underlying: string;
  summary: ChainSummary;
  visible: StrikeExposure[];
  term: TermPoint[];
  gexMode: GexMode;
  onGexMode: (m: GexMode) => void;
  cumulative: boolean;
  onCumulative: (v: boolean) => void;
  orientation: GexOrientation;
  onOrientation: (o: GexOrientation) => void;
};

function distPct(level: number | null, spot: number): string | null {
  if (level == null || !(spot > 0)) return null;
  return fmtPct((level / spot - 1) * 100);
}

function LevelCard({ label, value, delta, tone }: { label: string; value: number | null; delta: string | null; tone: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
      <span className="text-ui-xs text-neon-ash">{label}</span>
      <span className={`font-mono text-[22px] leading-none tabular-nums ${tone}`}>{value != null ? fmtStrike(value) : "—"}</span>
      <span className="font-mono text-ui-xs tabular-nums text-neon-ash">{delta ?? " "}</span>
    </div>
  );
}

function Metric({ label, value, sub, tone = "text-whiteout" }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 px-3 py-2.5">
      <span className="truncate text-ui-xs text-neon-ash">{label}</span>
      <span className={`truncate font-mono text-[15px] tabular-nums ${tone}`}>{value}</span>
      {sub && <span className="truncate text-ui-xs text-neon-ash/80">{sub}</span>}
    </div>
  );
}

function RegimeGauge({ summary }: { summary: ChainSummary }) {
  const { spot, putWall, callWall, zeroGamma } = summary;
  const pts = [spot, putWall, callWall, zeroGamma].filter((v): v is number => v != null && v > 0);
  if (pts.length < 2) return <div className="h-10" />;
  const lo = Math.min(...pts) * 0.995;
  const hi = Math.max(...pts) * 1.005;
  const pos = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const zg = zeroGamma ?? lo;
  return (
    <div className="relative mt-3 h-12">
      <div className="absolute inset-x-0 top-4 h-2 overflow-hidden rounded-full bg-graphite-deep">
        <div className="absolute inset-0 bg-white/10" />
      </div>
      {putWall != null && <Tick at={pos(putWall)} color={OPT.putText} label={fmtStrike(putWall)} below />}
      {callWall != null && <Tick at={pos(callWall)} color={OPT.callText} label={fmtStrike(callWall)} below />}
      {zeroGamma != null && <Tick at={pos(zeroGamma)} color={OPT.zero} label="γ0" />}
      {spot > 0 && (
        <div className="absolute top-2 h-6 w-[3px] -translate-x-1/2 rounded bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)]" style={{ left: pos(spot) }} />
      )}
    </div>
  );
}

function Tick({ at, color, label, below }: { at: string; color: string; label: string; below?: boolean }) {
  return (
    <div className="absolute top-3 -translate-x-1/2" style={{ left: at }}>
      <div className="mx-auto h-4 w-px" style={{ background: color }} />
      <div className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-ui-xs ${below ? "top-5" : "-top-4"}`} style={{ color }}>
        {label}
      </div>
    </div>
  );
}

export default function OverviewPanel({ underlying, summary, visible, term, gexMode, onGexMode, cumulative, onCumulative, orientation, onOrientation }: Props) {
  const t = useT();
  const { spot, totals, regime } = summary;
  const cover=(key:keyof typeof summary.coverage.measured)=>`${summary.coverage.measured[key]}/${summary.coverage.rows}`;
  const qty=(n:number|null)=>n===null?"—":fmtQty(n);
  const profileSeries = useMemo(
    () => [{ id: "gex", label: "GEX", color: "#f5f4f9", width: 1.6, points: summary.profile.map((p) => [p.spot, p.gex] as [number, number]) }],
    [summary.profile],
  );
  const termSeries = useMemo(
    () => [
      { id: "atm", label: "ATM IV", color: "#fc9d6a", dots: true, points: term.filter((p) => p.atmIv != null).map((p) => [p.dte, p.atmIv!] as [number, number]) },
      {
        id: "skew",
        label: "25Δ skew",
        color: OPT.zero,
        dash: "3 3",
        right: true,
        points: term.filter((p) => p.skew25 != null).map((p) => [p.dte, p.skew25!] as [number, number]),
      },
    ],
    [term],
  );
  const regimeTone = regime === "dampened" ? "text-of-buy-text border-of-buy/50 bg-of-buy/10" : "text-of-sell-text border-of-sell/50 bg-of-sell/10";

  return (
    <div className="fade-in flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
      <div className="grid shrink-0 gap-2 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section
          className={`relative overflow-hidden rounded-lg border bg-[#050608] px-4 py-3 ${regime===null?"border-graphite-light":regime==="amplified"?"border-of-sell/40":"border-of-buy/40"}`}
        >
          <div className={`absolute inset-y-0 left-0 w-[3px] ${regime===null?"bg-neon-ash/40":regime==="amplified"?"bg-of-sell":"bg-of-buy"}`} />
          <div className="flex items-center justify-between gap-3">
            <span className="text-ui-xs text-neon-ash">{t("op.regime.title")}</span>
            {regime && (
              <span className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] ${regimeTone}`}>
                {t(regime === "dampened" ? "op.regime.dampened" : "op.regime.amplified")}
              </span>
            )}
          </div>
          <RegimeGauge summary={summary} />
          <p className="mt-3 max-w-[70ch] text-[12.5px] leading-relaxed text-cloud">
            {regime ? t(regime === "dampened" ? "op.regime.dampenedText" : "op.regime.amplifiedText") : "—"}
          </p>
          <p className="mt-1.5 text-ui-xs text-neon-ash">{t("op.regime.caveat")}</p>
        </section>
        <div className="grid grid-cols-3 divide-x divide-graphite-light/70 rounded-lg border border-graphite-light bg-[#050608]">
          <LevelCard label={t("op.card.zero")} value={summary.zeroGamma} delta={distPct(summary.zeroGamma, spot)} tone="text-[#ffb020]" />
          <LevelCard label={t("op.card.callWall")} value={summary.callWall} delta={distPct(summary.callWall, spot)} tone="text-of-buy-text" />
          <LevelCard label={t("op.card.putWall")} value={summary.putWall} delta={distPct(summary.putWall, spot)} tone="text-of-sell-text" />
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-2 divide-graphite-light/70 rounded-lg border border-graphite-light bg-[#050608] sm:grid-cols-4 sm:divide-x xl:grid-cols-8">
        <Metric label={t("op.card.dex")} value={fmtUsdSigned(totals.dex)} sub={cover("dex")+" · "+t("op.card.dexSub")} tone={totals.dex===null?"text-neon-ash":totals.dex >= 0 ? "text-of-buy-text" : "text-of-sell-text"} />
        <Metric label={t("op.card.vex")} value={fmtUsdSigned(totals.vex)} sub={cover("vex")+" · "+t("op.card.vexSub")} tone={totals.vex===null?"text-neon-ash":totals.vex >= 0 ? "text-of-buy-text" : "text-of-sell-text"} />
        <Metric label={t("op.card.theta")} value={fmtUsdSigned(totals.theta)} sub={cover("theta")+" · "+t("op.card.thetaSub")} tone="text-of-sell-text" />
        <Metric label={t("op.card.charm")} value={fmtUsdSigned(totals.charm)} sub={cover("charm")+" · "+t("op.card.charmSub")} tone={totals.charm===null?"text-neon-ash":totals.charm >= 0 ? "text-of-buy-text" : "text-of-sell-text"} />
        <Metric label={t("op.card.pcr")} value={totals.pcr != null ? totals.pcr.toFixed(2) : "—"} sub={`${qty(totals.putOi)} / ${qty(totals.callOi)}`} />
        <Metric
          label={t("op.card.skew")}
          value={summary.skew25 != null ? `${summary.skew25 > 0 ? "+" : ""}${summary.skew25.toFixed(2)}` : "—"}
          sub={t("op.card.skewSub")}
          tone={summary.skew25 != null && summary.skew25 > 0 ? "text-of-sell-text" : "text-of-buy-text"}
        />
        <Metric
          label={t("op.card.atm")}
          value={summary.atmIv != null ? `${summary.atmIv.toFixed(2)}%` : "—"}
          sub={summary.front ? t("op.card.atmSub", { exp: summary.front.label }) : undefined}
          tone="text-[#fc9d6a]"
        />
        <Metric label={t("op.card.oi")} value={totals.notional===null?"—":fmtUsd(totals.notional)} sub={`${cover("notional")} · ${qty(totals.callOi!==null&&totals.putOi!==null?totals.callOi+totals.putOi:null)} ${underlying}`} />
      </div>

      <Panel
        className="min-h-[380px] flex-[3]"
        title={t("op.gex.title")}
        sub={`${fmtUsdSigned(totals.gex)} / 1% · ${visible.length} strikes · ${cover("gex")} contracts`}
        actions={
          <>
            <Segmented
              value={gexMode}
              onChange={onGexMode}
              options={[
                { value: "net", label: t("op.gex.net") },
                { value: "split", label: t("op.gex.split") },
              ]}
            />
            <button
              type="button"
              onClick={() => onCumulative(!cumulative)}
              className={`h-[26px] rounded-md border px-2.5 text-ui-xs transition-colors ${
                cumulative ? "border-accent/50 bg-accent/[0.12] text-whiteout" : "border-graphite-light text-neon-ash hover:text-whiteout"
              }`}
            >
              {t("op.gex.cum")}
            </button>
            <Segmented
              value={orientation}
              onChange={onOrientation}
              options={[
                { value: "horizontal", label: t("op.gex.horizontal") },
                { value: "upright", label: t("op.gex.upright") },
              ]}
            />
          </>
        }
      >
        <GexChart
          className="flex-1"
          strikes={visible}
          spot={spot}
          zeroGamma={summary.zeroGamma}
          callWall={summary.callWall}
          putWall={summary.putWall}
          mode={gexMode}
          cumulative={cumulative}
          orientation={orientation}
        />
      </Panel>

      <div className="grid min-h-[240px] shrink-0 gap-2 lg:grid-cols-2">
        <Panel title={t("op.profile.title")} sub={t("op.profile.sub")} className="h-[260px]">
          <LineChart
            className="flex-1"
            series={profileSeries}
            zeroLine
            signFill={{ pos: "rgba(38,119,254,0.22)", neg: "rgba(240,70,90,0.22)" }}
            markers={[
              { x: spot, color: OPT.spot, label: "F" },
              ...(summary.zeroGamma != null ? [{ x: summary.zeroGamma, color: OPT.zero, label: "γ0", dash: "2 3" }] : []),
            ]}
            xFormat={fmtStrike}
            yFormat={compactUsd}
          />
        </Panel>
        <Panel title={t("op.term.title")} sub={t("op.term.sub")} className="h-[260px]">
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
