"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Segmented control with a thumb that slides to the selected option. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  const index = options.findIndex((o) => o.value === value);

  useIsoLayoutEffect(() => {
    const el = track.current?.querySelectorAll<HTMLButtonElement>("button")[index];
    if (!el) {
      setThumb(null);
      return;
    }
    setThumb({ x: el.offsetLeft, w: el.offsetWidth });
  }, [index, options.length]);

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {label && <span className="font-ui text-ui-xs text-neon-ash">{label}</span>}
      <div ref={track} role="radiogroup" className="relative flex rounded-[7px] border border-graphite-light bg-graphite-deep p-0.5">
        {thumb && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0.5 left-0 rounded-[5px] bg-accent/[0.18] shadow-[inset_0_0_0_1px_rgba(38,119,254,0.5),0_0_14px_-4px_rgba(38,119,254,0.8)] transition-[transform,width] duration-300 ease-out-expo motion-reduce:transition-none"
            style={{ transform: `translateX(${thumb.x}px)`, width: thumb.w }}
          />
        )}
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            className={`relative z-[1] rounded-[5px] px-2 py-[4px] font-mono text-ui-xs leading-none transition-colors duration-200 ${
              o.value === value ? "text-whiteout" : "text-neon-ash hover:text-cloud"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Popover({
  label,
  children,
  badge,
  width = 280,
  align = "left",
  trigger,
  className = "",
}: {
  label: string;
  children: ReactNode | ((close: () => void) => ReactNode);
  badge?: string;
  width?: number;
  align?: "left" | "right";
  /** Custom trigger content; the button keeps the popover semantics. */
  trigger?: (open: boolean) => ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ top: number; left: number; maxH: number; origin: string } | null>(null);
  const close = useCallback(() => setOpen(false), []);

  const place = useCallback(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const margin = 8;
    let left = align === "right" ? r.right - width : r.left;
    if (left + width > window.innerWidth - margin) left = r.right - width;
    left = Math.max(margin, Math.min(left, window.innerWidth - margin - width));
    const top = r.bottom + 6;
    setBox({ top, left, maxH: Math.max(160, window.innerHeight - top - margin), origin: align === "right" ? "top right" : "top left" });
  }, [width, align]);

  useEffect(() => {
    if (!open) return;
    place();
    const onDoc = (e: MouseEvent) => {
      const node = e.target as Node;
      if (btnRef.current?.contains(node) || menuRef.current?.contains(node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  return (
    <div className={`relative shrink-0 ${className}`}>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={trigger ? label : undefined}
        className={
          trigger
            ? "flex items-center"
            : `flex h-[26px] items-center gap-1.5 rounded-[7px] border px-2.5 font-mono text-ui-xs transition-colors duration-200 ${
                open ? "border-accent/60 bg-accent/10 text-whiteout" : "border-graphite-light bg-graphite-deep text-neon-ash hover:border-white/15 hover:text-whiteout"
              }`
        }
        aria-expanded={open}
      >
        {trigger ? (
          trigger(open)
        ) : (
          <>
            {label}
            {badge && <span className="rounded bg-white/5 px-1 text-ui-xs text-neon-pewter">{badge}</span>}
            <span className={`text-ui-xs transition-transform duration-300 ease-out-expo ${open ? "rotate-180" : ""}`}>▼</span>
          </>
        )}
      </button>
      {open &&
        box &&
        createPortal(
          <div
            ref={menuRef}
            className="fp-popover ws-popover overflow-y-auto p-2"
            style={{ position: "fixed", top: box.top, left: box.left, width, maxHeight: box.maxH, zIndex: 80, transformOrigin: box.origin }}
          >
            {typeof children === "function" ? children(close) : children}
          </div>,
          document.body,
        )}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-[12px] text-cloud transition-colors hover:bg-white/[0.04]"
    >
      <span>{label}</span>
      <span className={`relative h-[14px] w-[26px] shrink-0 rounded-full transition-colors duration-300 ${checked ? "bg-accent shadow-[0_0_10px_-2px_rgba(38,119,254,0.9)]" : "bg-graphite-light"}`}>
        <span
          className={`absolute top-[2px] h-[10px] w-[10px] rounded-full bg-white shadow transition-transform duration-300 ease-out-expo ${
            checked ? "translate-x-[14px]" : "translate-x-[2px]"
          }`}
        />
      </span>
    </button>
  );
}

export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-2 py-1.5 text-[12px] text-cloud">
      <span>{label}</span>
      {children}
    </div>
  );
}
