import type { Time } from "@/lib/chart/nativeMath";
type TimeScaleOptions={visible:boolean;timeVisible:boolean;secondsVisible:boolean;borderVisible:boolean;ticksVisible:boolean;minimumHeight:number;tickMarkFormatter:()=>string|null};

/** Empty bars after the last candle — 0 keeps data flush with the plot's right edge. */
export const CHART_RIGHT_OFFSET = 0;

/** Fixed right-scale gutter so plot areas share the same width across panes. */
export const CHART_PRICE_SCALE_WIDTH = 80;

/** Reserved time-scale row height so upper panes align with the bottom axis. */
export const CHART_TIME_SCALE_MIN_HEIGHT = 28;

/**
 * Time-scale options for a chart that must keep axis height for pane alignment
 * but must not draw labels (real labels live on a sibling bottom pane).
 *
 * Important: do NOT flip `timeVisible` off for this — a date-only formatter renders every
 * intraday tick as DayOfMonth, so the whole axis reads as e.g. "12" on the 12th.
 */
export function alignedHiddenTimeScaleOptions(hidden: boolean): Partial<TimeScaleOptions> {
  return {
    visible: true,
    timeVisible: true,
    secondsVisible: false,
    borderVisible: !hidden,
    ticksVisible: !hidden,
    minimumHeight: hidden ? CHART_TIME_SCALE_MIN_HEIGHT : 0,
    // "" hides labels; null keeps the library default formatter.
    tickMarkFormatter: hidden ? () => "" : () => null,
  };
}

let priceScaleWidth = CHART_PRICE_SCALE_WIDTH;
type WidthListener = (width: number) => void;
const widthListeners = new Set<WidthListener>();

export function getChartPriceScaleWidth(): number {
  return priceScaleWidth;
}

/** Main chart publishes measured right-scale width so panes share one plot gutter. */
export function setChartPriceScaleWidth(width: number): void {
  const next = Math.max(CHART_PRICE_SCALE_WIDTH, Math.round(width));
  if (next === priceScaleWidth) return;
  priceScaleWidth = next;
  for (const listener of widthListeners) listener(next);
}

export function subscribeChartPriceScaleWidth(listener: WidthListener): () => void {
  widthListeners.add(listener);
  // Sync current width after subscribe — skip if already unsubscribed.
  queueMicrotask(() => {
    if (widthListeners.has(listener)) listener(priceScaleWidth);
  });
  return () => widthListeners.delete(listener);
}

export interface VisibleTimeRange {
  from: Time;
  to: Time;
}

export interface VisibleLogicalRange {
  from: number;
  to: number;
}

type TimeListener = (range: VisibleTimeRange | null) => void;
type LogicalListener = (range: VisibleLogicalRange | null) => void;
type InteractEndListener = () => void;
type HoverListener = (at: number | null) => void;

/**
 * Sync state of one chart group: the main chart publishes its visible range, left inset and the time
 * under the pointer; the panes under it follow. A page has one default channel. A Dashboard panel
 * gets its own channel so two charts on one page do not drive each other, and the Dashboard links
 * channels of the same link group on purpose (see `lib/dashboard/linkBridge`).
 */
export class ChartSyncChannel {
  private currentRange: VisibleTimeRange | null = null;
  private currentLogicalRange: VisibleLogicalRange | null = null;
  private timeListeners = new Set<TimeListener>();
  private logicalListeners = new Set<LogicalListener>();
  private linkedListeners = new Set<TimeListener>();
  private announceListeners = new Set<TimeListener>();
  private logicalRaf: number | null = null;
  private pendingLogical: VisibleLogicalRange | null | undefined = undefined;
  private timeRaf: number | null = null;
  private pendingTime: VisibleTimeRange | null | undefined = undefined;
  private leftInset = 0;
  private insetListeners = new Set<WidthListener>();
  private hoverTime: number | null = null;
  private hoverListeners = new Set<HoverListener>();

  getVisibleTimeRange(): VisibleTimeRange | null {
    return this.currentRange;
  }

  getVisibleLogicalRange(): VisibleLogicalRange | null {
    return this.currentLogicalRange;
  }

  private flushLogical = (): void => {
    this.logicalRaf = null;
    if (this.pendingLogical === undefined) return;
    const range = this.pendingLogical;
    this.pendingLogical = undefined;
    this.currentLogicalRange = range;
    for (const listener of this.logicalListeners) listener(range);
  };

  private flushTime = (): void => {
    this.timeRaf = null;
    if (this.pendingTime === undefined) return;
    const range = this.pendingTime;
    this.pendingTime = undefined;
    this.currentRange = range;
    for (const listener of this.timeListeners) listener(range);
  };

  setVisibleTimeRange(range: VisibleTimeRange | null): void {
    this.pendingTime = range;
    if (range == null) {
      if (this.timeRaf != null) {
        cancelAnimationFrame(this.timeRaf);
        this.timeRaf = null;
      }
      this.flushTime();
      return;
    }
    if (typeof requestAnimationFrame === "undefined") {
      this.flushTime();
      return;
    }
    if (this.timeRaf != null) return;
    this.timeRaf = requestAnimationFrame(this.flushTime);
  }

  /** Live pane sync — one notify per frame while panning. */
  setVisibleLogicalRange(range: VisibleLogicalRange | null): void {
    this.pendingLogical = range;
    if (range == null) {
      if (this.logicalRaf != null) {
        cancelAnimationFrame(this.logicalRaf);
        this.logicalRaf = null;
      }
      this.flushLogical();
      return;
    }
    if (typeof requestAnimationFrame === "undefined") {
      this.flushLogical();
      return;
    }
    if (this.logicalRaf != null) return;
    this.logicalRaf = requestAnimationFrame(this.flushLogical);
  }

  subscribeVisibleTimeRange(listener: TimeListener): () => void {
    this.timeListeners.add(listener);
    if (this.currentRange) {
      queueMicrotask(() => {
        if (this.timeListeners.has(listener)) listener(this.currentRange);
      });
    }
    return () => this.timeListeners.delete(listener);
  }

  subscribeVisibleLogicalRange(listener: LogicalListener): () => void {
    this.logicalListeners.add(listener);
    if (this.currentLogicalRange) {
      queueMicrotask(() => {
        if (this.logicalListeners.has(listener)) listener(this.currentLogicalRange);
      });
    }
    return () => this.logicalListeners.delete(listener);
  }

  /**
   * A range from another linked panel. Only the publishing chart of this channel applies it; it then
   * republishes as usual so its own panes follow.
   */
  pushLinkedRange(range: VisibleTimeRange): void {
    for (const listener of this.linkedListeners) listener(range);
  }

  subscribeLinkedRange(listener: TimeListener): () => void {
    this.linkedListeners.add(listener);
    return () => this.linkedListeners.delete(listener);
  }

  /**
   * The user moved this channel's main chart (pan, zoom). Automatic moves, such as following the
   * newest bar or applying a linked range, are not announced, so linked panels never fight on load.
   */
  announceRange(range: VisibleTimeRange): void {
    for (const listener of this.announceListeners) listener(range);
  }

  subscribeAnnouncedRange(listener: TimeListener): () => void {
    this.announceListeners.add(listener);
    return () => this.announceListeners.delete(listener);
  }

  getChartLeftInset(): number {
    return this.leftInset;
  }

  setChartLeftInset(width: number): void {
    const next = Math.max(0, Math.round(width));
    if (next === this.leftInset) return;
    this.leftInset = next;
    for (const listener of this.insetListeners) listener(next);
  }

  subscribeChartLeftInset(listener: WidthListener): () => void {
    this.insetListeners.add(listener);
    return () => this.insetListeners.delete(listener);
  }

  getChartHoverTime(): number | null {
    return this.hoverTime;
  }

  setChartHoverTime(at: number | null): void {
    if (at === this.hoverTime) return;
    this.hoverTime = at;
    for (const listener of this.hoverListeners) listener(at);
  }

  subscribeChartHoverTime(listener: HoverListener): () => void {
    this.hoverListeners.add(listener);
    return () => this.hoverListeners.delete(listener);
  }
}

/** The page-wide channel used everywhere outside a Dashboard panel. */
export const defaultChartSync = new ChartSyncChannel();

const interactEndListeners = new Set<InteractEndListener>();
let interacting = false;
let interactEndTimer: ReturnType<typeof setTimeout> | null = null;

export function getVisibleTimeRange(): VisibleTimeRange | null {
  return defaultChartSync.getVisibleTimeRange();
}

export function getVisibleLogicalRange(): VisibleLogicalRange | null {
  return defaultChartSync.getVisibleLogicalRange();
}

export function isChartInteracting(): boolean {
  return interacting;
}

/** Pointer/wheel on main chart — used to defer heavy history commits, not to pause X-sync. */
export function setChartInteracting(active: boolean): void {
  if (interactEndTimer != null) {
    clearTimeout(interactEndTimer);
    interactEndTimer = null;
  }
  if (active) {
    interacting = true;
    return;
  }
  interactEndTimer = setTimeout(() => {
    interactEndTimer = null;
    if (!interacting) return;
    interacting = false;
    for (const listener of interactEndListeners) listener();
  }, 60);
}

export function subscribeChartInteractEnd(listener: InteractEndListener): () => void {
  interactEndListeners.add(listener);
  return () => interactEndListeners.delete(listener);
}

export function setVisibleTimeRange(range: VisibleTimeRange | null): void {
  defaultChartSync.setVisibleTimeRange(range);
}

/** Live pane sync — one notify per frame while panning. */
export function setVisibleLogicalRange(range: VisibleLogicalRange | null): void {
  defaultChartSync.setVisibleLogicalRange(range);
}

export function subscribeVisibleTimeRange(listener: TimeListener): () => void {
  return defaultChartSync.subscribeVisibleTimeRange(listener);
}

export function clampLogicalRange(
  range: VisibleLogicalRange,
  _barCount: number,
): VisibleLogicalRange | null {
  if (!Number.isFinite(range.from) || !Number.isFinite(range.to)) return null;
  if (range.to <= range.from) return null;
  return range;
}

export function subscribeVisibleLogicalRange(listener: LogicalListener): () => void {
  return defaultChartSync.subscribeVisibleLogicalRange(listener);
}

/**
 * Left inset of the publishing chart's plot (the drawing toolbar). Following panes reserve the same
 * strip, otherwise one timestamp lands at different x in the main chart and in the panes under it.
 */
export function getChartLeftInset(): number {
  return defaultChartSync.getChartLeftInset();
}

export function setChartLeftInset(width: number): void {
  defaultChartSync.setChartLeftInset(width);
}

export function subscribeChartLeftInset(listener: WidthListener): () => void {
  return defaultChartSync.subscribeChartLeftInset(listener);
}

/**
 * Time under the pointer in any synced chart. Every pane draws its own vertical guide there and the
 * pane that owns the time axis labels it, so the date stays readable when the main axis is hidden.
 */
export function setChartHoverTime(at: number | null): void {
  defaultChartSync.setChartHoverTime(at);
}

export function subscribeChartHoverTime(listener: HoverListener): () => void {
  return defaultChartSync.subscribeChartHoverTime(listener);
}
