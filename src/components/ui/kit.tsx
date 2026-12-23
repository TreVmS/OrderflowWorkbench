"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Terminal UI kit (stage В2): the one set of pieces every section is built from.
 *
 * Type scale (app text never below 11px): text-ui-xs 11 · text-ui-sm 12 · text-ui 13 ·
 * text-ui-md 15 · text-ui-lg 20 · text-ui-xl 28. Monospace capitals only for panel titles and
 * chart axes; numbers use font-mono with tabular figures. Colors stay Workbench: black surfaces,
 * brand blue accent, blue up / red down.
 */

export type DataState = "ready" | "partial" | "stale";

const STATE_LABEL: Record<DataState, string> = { ready: "Live", partial: "Partial", stale: "Stale" };
const STATE_DOT: Record<DataState, string> = {
  ready: "bg-accent shadow-[0_0_6px_rgb(var(--tv-accent)/0.8)]",
  partial: "bg-[#e3b341]",
  stale: "bg-bear",
};

/** Three states for any data source: ready, partial (some inputs missing or warming), stale. */
export function DataStatus({ state, label, title, className = "" }: { state: DataState; label?: ReactNode; title?: string; className?: string }) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 text-ui-xs text-neon-pewter ${className}`} title={title}>
      <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATE_DOT[state]}`} />
      <span className="truncate">{label ?? STATE_LABEL[state]}</span>
    </span>
  );
}

/** Abbreviation with its meaning on hover: OI, APR, bp, CVD. */
export function Term({ title, children }: { title: string; children: ReactNode }) {
  return (
    <abbr title={title} className="cursor-help no-underline decoration-white/25 decoration-dotted underline-offset-2 hover:underline">
      {children}
    </abbr>
  );
}

/**
 * Panel: title (monospace capitals), one line on what it shows, actions on the right,
 * optional footer for source and data age.
 */
export function Panel({
  title,
  hint,
  right,
  footer,
  children,
  className = "",
  bodyClassName = "",
  as: Tag = "section",
}: {
  title?: ReactNode;
  hint?: ReactNode;
  right?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  as?: "section" | "div";
}) {
  return (
    <Tag className={`ui-panel flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border ${className}`}>
      {(title || hint || right) && (
        <header className="flex min-h-9 shrink-0 items-center gap-3 border-b border-white/[0.06] px-3 py-1.5">
          {title && <h3 className="shrink-0 font-mono text-ui-xs uppercase tracking-[0.12em] text-neon-ash">{title}</h3>}
          {hint && <p className="min-w-0 flex-1 truncate text-ui-sm text-neon-pewter">{hint}</p>}
          {right && <div className={`flex shrink-0 items-center gap-2 ${hint ? "" : "ml-auto"}`}>{right}</div>}
        </header>
      )}
      {bodyClassName ? <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div> : children}
      {footer && <PanelFooter>{footer}</PanelFooter>}
    </Tag>
  );
}

export function PanelFooter({ children }: { children: ReactNode }) {
  return (
    <footer className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.06] px-3 py-1.5 text-ui-xs text-neon-pewter">
      {children}
    </footer>
  );
}

export interface SegmentItem<T extends string> {
  id: T;
  label: ReactNode;
  hint?: string;
}

/**
 * Segmented control: one choice out of a few views. Same look as the workspace toolbars
 * (components/ui/WorkspaceControls): an accent thumb slides to the chosen item.
 */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
  size = "md",
  className = "",
}: {
  items: SegmentItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  const index = items.findIndex((it) => it.id === value);
  useIsoLayoutEffect(() => {
    const el = track.current?.querySelectorAll<HTMLButtonElement>("button[role=tab]")[index];
    setThumb(el ? { x: el.offsetLeft, w: el.offsetWidth } : null);
  }, [index, items.length]);
  const h = size === "sm" ? "h-6 px-2 text-ui-xs" : "h-7 px-2.5 text-ui-sm";
  return (
    <div
      ref={track}
      role="tablist"
      aria-label={label}
      className={`ui-segmented relative inline-flex max-w-full shrink-0 items-center overflow-x-auto rounded-[7px] border border-graphite-light bg-graphite-deep p-0.5 ${className}`}
    >
      {thumb && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0.5 left-0 rounded-[5px] bg-accent/[0.18] shadow-[inset_0_0_0_1px_rgba(38,119,254,0.5)] transition-[transform,width] duration-300 ease-out-expo motion-reduce:transition-none"
          style={{ transform: `translateX(${thumb.x}px)`, width: thumb.w }}
        />
      )}
      {items.map((it) => {
        const active = it.id === value;
        return (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={it.hint}
            onClick={() => onChange(it.id)}
            className={`${h} relative z-[1] shrink-0 whitespace-nowrap rounded-[5px] transition-colors duration-200 ${active ? "text-whiteout" : "text-neon-ash hover:text-cloud"}`}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

/** Filter chip: on/off, several can be on. */
export function Chip({ active = false, className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      {...rest}
      className={`inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 text-ui-xs transition-colors disabled:opacity-40 ${
        active ? "border-accent/50 bg-accent/[0.12] text-whiteout" : "border-white/[0.08] text-neon-ash hover:border-white/20 hover:text-whiteout"
      } ${className}`}
    >
      {children}
    </button>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost";
const BUTTON: Record<ButtonVariant, string> = {
  primary: "bg-accent text-white hover:bg-accent/90",
  secondary: "border border-white/[0.12] text-whiteout hover:border-white/25 hover:bg-white/[0.04]",
  ghost: "text-neon-ash hover:bg-white/[0.05] hover:text-whiteout",
};

/** Buttons: primary (one per view), secondary, ghost. */
export function Button({ variant = "secondary", size = "md", className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm" | "md" }) {
  const s = size === "sm" ? "h-6 px-2 text-ui-xs" : "h-7 px-3 text-ui-sm";
  return (
    <button type="button" {...rest} className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:opacity-40 ${s} ${BUTTON[variant]} ${className}`}>
      {children}
    </button>
  );
}

/** Metric tile: a plain label, one number, one line of context. */
export function Metric({
  label,
  value,
  sub,
  title,
  valueClass = "text-whiteout",
  className = "",
  text = false,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  title?: string;
  valueClass?: string;
  className?: string;
  /** The value is words, not a number: sans-serif, smaller, may wrap to two lines. */
  text?: boolean;
}) {
  return (
    <div className={`ui-panel desk-card min-w-0 rounded-lg border px-3 py-2.5 ${className}`} title={title}>
      <div className="truncate text-ui-sm text-neon-ash">{label}</div>
      <div className={`mt-1 ${text ? "line-clamp-2 min-h-[26px] text-ui-md font-medium leading-tight" : "truncate font-mono text-ui-lg font-medium tabular-nums"} ${valueClass}`}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-ui-xs text-neon-pewter">{sub}</div>}
    </div>
  );
}

/** Text input and select look the same everywhere. */
export const INPUT_CLASS =
  "h-7 rounded-md border border-white/[0.08] bg-[#07090d] px-2 text-ui-sm text-whiteout placeholder:text-neon-pewter transition-colors hover:border-white/15 focus:border-accent/60 focus:outline-none";

/** Empty or not-yet state inside a panel: what is missing and when it comes. */
export function EmptyState({ title, children, className = "" }: { title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={`flex min-h-[120px] flex-1 flex-col items-center justify-center gap-1 px-6 py-8 text-center ${className}`}>
      <div className="text-ui text-whiteout">{title}</div>
      {children && <div className="max-w-md text-ui-sm text-neon-pewter">{children}</div>}
    </div>
  );
}
