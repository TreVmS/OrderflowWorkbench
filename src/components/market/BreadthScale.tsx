import type { Breadth } from "@/lib/marketBoard";
import type { MarketCopy } from "./marketCopy";
import css from "./Breadth.module.css";

/** Lengths use the whole board; a missing return is never painted as a zero or a decline. */
export function BreadthScale({ b, c }: { b: Breadth; c: MarketCopy }) {
  if (b.total === 0) return null;
  const missing = b.universe - b.total;
  return <span className={css.scale} role="img" title={c("breadthScale")}
    aria-label={c("breadthDetail", { up: b.up, flat: b.flat, down: b.down, missing })} data-breadth-scale="">
    {([["up", b.up], ["flat", b.flat], ["down", b.down], ["unreported", missing]] as const)
      .map(([kind,count]) => count > 0 && <i key={kind} data-segment={kind} style={{flexGrow:count}}/>)}
  </span>;
}
