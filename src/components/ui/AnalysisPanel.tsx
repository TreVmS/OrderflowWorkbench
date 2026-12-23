import type {ReactNode} from "react";

/** Presentational only: panel headings do not imply a live data source. */
export function Panel({ title, sub, actions, children, className }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`flex min-h-0 flex-col rounded-lg border border-graphite-light bg-[#050608] ${className ?? ""}`}>
      <header className="flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-graphite-light/70 px-3 py-1.5">
        <div className="min-w-0">
          <h3 className="text-[13px] font-medium leading-snug text-cloud">
            {title}
          </h3>
          {sub && <p className="mt-0.5 text-ui-xs text-neon-ash">{sub}</p>}
        </div>
        {actions && <div className="flex min-w-0 max-w-full flex-1 flex-wrap items-center justify-end gap-2">{actions}</div>}
      </header>
      {children}
    </section>
  );
}
