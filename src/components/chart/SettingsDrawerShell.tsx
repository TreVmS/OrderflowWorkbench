"use client";

import type { ReactNode } from "react";
import { useLocale } from "@/i18n/LocaleProvider";

export interface SettingsTab {
  id: string;
  label: string;
}

/** Shared slide-in settings drawer chrome — matches dashboard / chart toolbar language. */
export function SettingsDrawerShell({
  open,
  onClose,
  eyebrow,
  title,
  description,
  children,
  doneLabel,
  tabs,
  activeTab,
  onTab,
}: {
  open: boolean;
  onClose: () => void;
  eyebrow: string;
  title: string;
  description?: string | null;
  children: ReactNode;
  doneLabel?: string;
  tabs?: SettingsTab[];
  activeTab?: string;
  onTab?: (id: string) => void;
}) {
  const { locale } = useLocale();
  const ru = locale === "ru";
  const closeLabel = ru ? "Закрыть" : "Close";
  if (!open) return null;

  return (
    <>
      <button
        type="button"
        className="settings-drawer-backdrop fixed inset-0 z-40 cursor-default bg-black/55"
        aria-label={closeLabel}
        onClick={onClose}
      />
      <aside
        className="settings-drawer-panel fixed inset-x-0 bottom-0 z-50 flex h-[min(92dvh,100%)] w-full flex-col rounded-t-lg border border-graphite-light bg-blackout shadow-2xl shadow-black/60 sm:inset-y-0 sm:right-0 sm:left-auto sm:h-full sm:w-full sm:max-w-[22rem] sm:rounded-none sm:border-l sm:border-t-0"
        role="dialog"
        aria-label={title}
      >
        <header className="shrink-0 border-b border-graphite-light/80 px-3.5 py-3">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-ui-xs text-neon-pewter">
                {eyebrow}
              </div>
              <h2 className="mt-1 truncate font-mono text-[13px] font-medium leading-none text-whiteout">
                {title}
              </h2>
              {description && (
                <p className="mt-1.5 text-[11px] leading-snug text-gray-500">{description}</p>
              )}
            </div>
            <button
              type="button"
              aria-label={closeLabel}
              className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] text-neon-ash transition-colors hover:bg-white/[0.06] hover:text-whiteout"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
          {tabs && tabs.length > 0 && onTab ? (
            <div className="mt-3 flex gap-1">
              {tabs.map((tab) => {
                const on = tab.id === activeTab;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onTab(tab.id)}
                    className={`rounded px-2 py-1 font-mono text-ui-xs uppercase tracking-wider ${
                      on
                        ? "bg-white/[0.1] text-whiteout"
                        : "text-gray-500 hover:bg-white/[0.04] hover:text-gray-300"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3.5 py-3">
          {children}
        </div>

        <footer className="shrink-0 border-t border-graphite-light/80 px-3.5 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-full items-center justify-center rounded border border-white/15 bg-white/[0.06] font-mono text-[11px] leading-none text-whiteout transition-colors hover:border-neon-glow/40 hover:bg-white/[0.1]"
          >
            {doneLabel ?? (ru ? "Готово" : "Done")}
          </button>
        </footer>
      </aside>
    </>
  );
}

export function SettingsField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="settings-field-in">
      <div className="mb-1.5 text-ui-xs text-gray-600">
        {label}
      </div>
      {children}
      {hint && (
        <p className="mt-1.5 font-mono text-ui-xs leading-snug text-gray-600">{hint}</p>
      )}
    </div>
  );
}

export function SettingsSegButton({
  active,
  onClick,
  children,
  title,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`inline-flex h-6 items-center rounded border px-2 font-mono text-ui-xs leading-none transition-colors duration-150 ${
        active
          ? "border-white/30 bg-white/[0.1] text-whiteout"
          : "border-graphite-light bg-transparent text-gray-500 hover:border-white/20 hover:text-gray-300"
      }`}
    >
      {children}
    </button>
  );
}
