import { useMemo } from "react";
import { terminalPriceHistogram, type FanPriceRange } from "@/lib/monteCarloFanEvidence";

const number = new Intl.NumberFormat("en-US");
const percentage = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 });
const price = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 8 });

function Count({ label, count, usable }: { label: string; count: number; usable: number }) {
  const fraction = count / usable;
  return <div className="min-w-0 px-3 py-1.5">
    <dt className="text-[11px] leading-snug text-neon-ash">{label}</dt>
    <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 font-mono tabular-nums">
      <span className="text-[13px] text-whiteout">{number.format(count)}</span>
      <span className="text-[11px] text-neon-ash">{fraction > 0 && fraction < 0.0001 ? "<0.01%" : percentage.format(fraction)}</span>
    </dd>
  </div>;
}

/** A count of simulated ending prices. The plot is zoomed to the fan's price range,
 * with exact counts in both tails, rather than silently trimming the sample. */
export default function TerminalOutcomeDistribution({ values, range, median, symbol, ru }: {
  values: readonly number[]; range: FanPriceRange; median: number; symbol: string; ru: boolean;
}) {
  const h = useMemo(() => terminalPriceHistogram(values, range), [values, range]);
  const title = ru ? "Распределение цен в конце горизонта" : "Ending-price distribution";
  const quote = symbol.match(/(?:USDT|USDC|USD)$/i)?.[0].toUpperCase();
  const peak = Math.max(1, ...h.bins);
  const medianX = Number.isFinite(median) && median >= range.min && median <= range.max
    ? 320 * (median - range.min) / (range.max - range.min) : null;

  return <figure aria-label={title} className="m-0 min-w-0 shrink-0 border-t border-graphite-light/70 bg-graphite-deep/30">
    <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-1.5">
      <span className="text-[12px] font-medium text-cloud">{title}</span>
      {h.usable > 0 && <span className="font-mono text-[11px] tabular-nums text-neon-ash">
        {number.format(h.usable)} {ru ? "исходов" : "outcomes"}{quote ? ` · ${quote}` : ""}
      </span>}
    </figcaption>
    {h.usable === 0 ? <p className="px-3 pb-2 text-[12px] text-neon-ash">
      {ru ? "Нет корректных цен в конце горизонта." : "No usable ending prices were returned."}
    </p> : <>
      {h.inside > 0 ? <div className="px-3 pb-1.5">
        <div className="mb-0.5 flex flex-wrap justify-between gap-x-2 font-mono text-[10px] text-neon-ash">
          <span>{ru ? "Число исходов в ценовом интервале" : "Outcomes per price bin"}</span>
          {medianX !== null && <span className="text-cloud">P50 {price.format(median)}</span>}
        </div>
        <svg aria-hidden="true" focusable="false" viewBox="0 0 320 32" preserveAspectRatio="none" className="block h-8 w-full">
          <line x1="0" x2="320" y1="31.5" y2="31.5" stroke="currentColor" className="text-graphite-light" />
          {h.bins.map((count, i) => count > 0 && <rect key={i} x={i * 10 + 0.5} y={31 - 29 * count / peak} width="9" height={29 * count / peak} fill="currentColor" className="text-accent/65" />)}
          {medianX !== null && <line x1={medianX} x2={medianX} y1="0" y2="31" stroke="currentColor" vectorEffect="non-scaling-stroke" className="text-whiteout" />}
        </svg>
        <div className="flex justify-between gap-2 font-mono text-[10px] tabular-nums text-neon-ash" aria-label={ru ? "Диапазон цен графика" : "Plotted price range"}>
          <span>{price.format(range.min)}</span><span>{price.format(range.max)}</span>
        </div>
      </div> : <p className="px-3 pb-1.5 text-[11px] text-neon-ash">
        {ru ? "Все цены находятся вне диапазона графика." : "All ending prices are outside the plotted range."}
      </p>}
      <dl className="grid grid-cols-3 divide-x divide-graphite-light/60 border-t border-graphite-light/60">
        <Count label={ru ? "Ниже диапазона" : "Below plot range"} count={h.below} usable={h.usable} />
        <Count label={ru ? "В диапазоне" : "In plot range"} count={h.inside} usable={h.usable} />
        <Count label={ru ? "Выше диапазона" : "Above plot range"} count={h.above} usable={h.usable} />
      </dl>
    </>}
    {h.unavailable > 0 && <p className="px-3 pb-1.5 text-[11px] text-amber-300">
      {number.format(h.unavailable)} {ru ? "некорректных значений не включено" : "unusable values not counted"}
    </p>}
  </figure>;
}
