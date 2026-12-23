"use client";

interface Props {
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onDoubleClick?: () => void;
  label: string;
  title?: string;
  size?: "sm" | "md";
}

/**
 * TradingView-style split: full-width hit target, hairline that lights on hover.
 * Double-click equalizes adjacent panes (when provided).
 */
export default function PaneDivider({
  onPointerDown,
  onDoubleClick,
  label,
  title,
  size = "sm",
}: Props) {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      title={title ?? label}
      className={`group relative z-0 flex w-full shrink-0 cursor-ns-resize touch-none select-none items-center ${
        size === "md" ? "h-2.5" : "h-2"
      }`}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
    >
      <span
        className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#1b1f2a] transition-colors group-hover:bg-white/35 group-active:bg-white/55"
        aria-hidden
      />
      <span
        className="absolute left-1/2 top-1/2 h-1 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#5d606b] opacity-0 transition-opacity group-hover:opacity-100 group-active:bg-white/70"
        aria-hidden
      />
    </div>
  );
}

export function beginNsResize(handle: HTMLElement, pointerId: number) {
  handle.setPointerCapture(pointerId);
  document.body.style.userSelect = "none";
  document.body.style.touchAction = "none";
  document.body.style.cursor = "ns-resize";
}

export function endNsResize(handle: HTMLElement, pointerId: number) {
  document.body.style.userSelect = "";
  document.body.style.touchAction = "";
  document.body.style.cursor = "";
  try {
    handle.releasePointerCapture(pointerId);
  } catch {
    /* already released */
  }
}
