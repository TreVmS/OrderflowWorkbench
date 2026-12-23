"use client";

import { InfoChip } from "@/components/chart/guide/GuideLazy";

const BROWSER_H = "h-64";

export function FolderRow({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] leading-none transition-colors duration-150 ${
        active
          ? "bg-white/[0.1] text-whiteout"
          : "text-gray-400 hover:bg-white/[0.05] hover:text-gray-200"
      }`}
    >
      <span className="truncate" title={label}>
        {label}
      </span>
      <span className="shrink-0 text-ui-xs text-gray-600">›</span>
    </button>
  );
}

export function LeafRow({
  label,
  description,
  active,
  onClick,
  onInfo,
  infoLabel,
}: {
  label: string;
  description?: string | null;
  active: boolean;
  onClick: () => void;
  /** Opens the item's card; the row itself still toggles. */
  onInfo?: () => void;
  infoLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-start gap-2 px-2.5 py-1.5 text-left transition-colors duration-150 ${
        active
          ? "bg-white/[0.12] text-whiteout"
          : "text-gray-300 hover:bg-white/[0.05] hover:text-whiteout"
      }`}
    >
      <span
        className={`mt-0.5 inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-sm border text-ui-xs leading-none ${
          active
            ? "border-white/40 bg-white/[0.15] text-whiteout"
            : "border-gray-600 text-transparent"
        }`}
        aria-hidden
      >
        ✓
      </span>
      <span className="min-w-0 flex-1">
        <span className="truncate text-[11px] leading-none">{label}</span>
        {description && (
          <span className="mt-1 block line-clamp-2 text-ui-xs leading-snug text-gray-600">
            {description}
          </span>
        )}
      </span>
      {onInfo && <InfoChip onClick={onInfo} label={infoLabel ?? label} />}
    </button>
  );
}

export interface CatalogRootChoice {
  id: string;
  label: string;
}

export interface CatalogLeaf {
  id: string;
  label: string;
  description?: string | null;
}

export interface CatalogSearchHit {
  id: string;
  label: string;
  path: string;
}

interface Props {
  roots: CatalogRootChoice[];
  root: string | null;
  onSelectRoot: (id: string) => void;
  families: string[];
  family: string | null;
  onSelectFamily: (id: string) => void;
  familyLabel: (id: string) => string;
  leaves: CatalogLeaf[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onSelectAll?: () => void;
  searching: boolean;
  searchHits: CatalogSearchHit[];
  onToggleSearchHit: (id: string) => void;
  loading?: boolean;
  selectAllLabel: string;
  emptySearchLabel: string;
  pickRootLabel: string;
  pickFamilyLabel: string;
  loadingLabel?: string;
  onInfo?: (id: string) => void;
  infoLabel?: string;
}

/** Compact folder picker: root tabs + family/leaf columns. No empty “—” grid. */
export default function CatalogFolderBrowser({
  roots,
  root,
  onSelectRoot,
  families,
  family,
  onSelectFamily,
  familyLabel,
  leaves,
  selectedIds,
  onToggle,
  onSelectAll,
  searching,
  searchHits,
  onToggleSearchHit,
  loading = false,
  selectAllLabel,
  emptySearchLabel,
  pickRootLabel,
  pickFamilyLabel,
  loadingLabel,
  onInfo,
  infoLabel,
}: Props) {
  const showRootTabs = roots.length > 1;

  if (searching) {
    return (
      <div className={`${BROWSER_H} overflow-y-auto py-0.5`}>
        {searchHits.length === 0 ? (
          <p className="px-3 py-3 text-ui-xs text-gray-600">{emptySearchLabel}</p>
        ) : (
          searchHits.map((hit) => {
            const active = selectedIds.includes(hit.id);
            return (
              <button
                key={`${hit.path}-${hit.id}`}
                type="button"
                onClick={() => onToggleSearchHit(hit.id)}
                className={`flex w-full items-start gap-2 px-3 py-1.5 text-left transition-colors ${
                  active ? "bg-white/[0.1] text-whiteout" : "text-gray-300 hover:bg-white/[0.05]"
                }`}
              >
                <span
                  className={`mt-0.5 inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-sm border text-ui-xs leading-none ${
                    active
                      ? "border-white/40 bg-white/[0.15] text-whiteout"
                      : "border-gray-600 text-transparent"
                  }`}
                  aria-hidden
                >
                  ✓
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] leading-none">{hit.label}</span>
                  <span className="mt-0.5 block truncate font-mono text-ui-xs leading-none text-gray-600">
                    {hit.path}
                  </span>
                </span>
                {onInfo && <InfoChip onClick={() => onInfo(hit.id)} label={infoLabel ?? hit.label} />}
              </button>
            );
          })
        )}
      </div>
    );
  }

  return (
    <div className={`flex ${BROWSER_H} min-h-0 flex-col overflow-hidden`}>
      {showRootTabs && (
        <div className="flex shrink-0 border-b border-surface-border/50 px-1">
          {roots.map((item) => {
            const on = root === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectRoot(item.id)}
                className={`relative px-3 py-2 font-mono text-ui-xs uppercase tracking-wider transition-colors ${
                  on ? "text-whiteout" : "text-gray-500 hover:text-gray-300"
                }`}
              >
                {item.label}
                {on && (
                  <span className="absolute inset-x-2 bottom-0 h-px bg-white/50" aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      )}

      {!root ? (
        <p className="flex flex-1 items-center justify-center px-4 text-center text-[11px] text-gray-600">
          {pickRootLabel}
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="flex w-[10.5rem] shrink-0 flex-col border-r border-surface-border/50 bg-[#0c1018]">
            <div className="min-h-0 flex-1 overflow-y-auto py-0.5">
              {families.length === 0 ? (
                <p className="px-2.5 py-2 text-ui-xs text-gray-600">
                  {loading ? (loadingLabel ?? "…") : pickFamilyLabel}
                </p>
              ) : (
                families.map((name) => (
                  <FolderRow
                    key={name}
                    label={familyLabel(name)}
                    active={family === name}
                    onClick={() => onSelectFamily(name)}
                  />
                ))
              )}
            </div>
          </div>

          <div className="flex min-w-0 flex-1 flex-col bg-[#0a0e14]">
            <div className="flex h-[22px] shrink-0 items-center justify-between gap-2 border-b border-surface-border/40 px-2.5">
              <span className="truncate text-ui-xs tracking-wider text-gray-600">
                {family ? familyLabel(family) : "\u00a0"}
              </span>
              {family && leaves.length > 0 && onSelectAll && (
                <button
                  type="button"
                  onClick={onSelectAll}
                  className="shrink-0 text-ui-xs leading-none text-gray-500 hover:text-gray-300"
                >
                  {selectAllLabel}
                </button>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto py-0.5">
              {!family ? (
                <p className="px-3 py-3 text-ui-xs text-gray-600">{pickFamilyLabel}</p>
              ) : leaves.length === 0 ? (
                <p className="px-3 py-3 text-ui-xs text-gray-600">
                  {loading ? (loadingLabel ?? "…") : "—"}
                </p>
              ) : (
                leaves.map((item) => (
                  <LeafRow
                    key={item.id}
                    label={item.label}
                    description={item.description}
                    active={selectedIds.includes(item.id)}
                    onClick={() => onToggle(item.id)}
                    onInfo={onInfo ? () => onInfo(item.id) : undefined}
                    infoLabel={infoLabel}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
