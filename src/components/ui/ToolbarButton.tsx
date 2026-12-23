import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

/** Fixed 24px chrome — matches TF chips in the workspace toolbar. */
export const TOOLBAR_BTN =
  "terminal-tool box-border inline-flex h-6 min-h-6 max-h-6 shrink-0 items-center justify-center px-2 text-ui-xs font-normal leading-none";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
}

export const ToolbarButton = forwardRef<HTMLButtonElement, Props>(
  function ToolbarButton({ children, className = "", style, ...rest }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        className={`${TOOLBAR_BTN} ${className}`.trim()}
        style={{
          height: 24,
          minHeight: 24,
          maxHeight: 24,
          lineHeight: 1,
          paddingTop: 0,
          paddingBottom: 0,
          ...style,
        }}
        {...rest}
      >
        <span className="inline-flex h-full items-center leading-none">{children}</span>
      </button>
    );
  },
);
