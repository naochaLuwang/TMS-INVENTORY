"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Download,
  MoreHorizontal,
  Plus,
  Printer,
  SlidersHorizontal,
  Tag,
  Upload,
  X,
} from "lucide-react";
import {
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/shared/form";
import { CatalogueSearch } from "./catalogue-search";
import { OnlineSyncButtons } from "./online-sync-buttons";

function MobileSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="bg-foreground/30 fixed inset-0 z-50 flex items-end lg:hidden"
    >
      <button
        type="button"
        aria-label={`Close ${title.toLowerCase()}`}
        onClick={onClose}
        className="absolute inset-0"
      />
      <div className="bg-surface relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t shadow-xl">
        <div className="border-border bg-surface flex shrink-0 items-center justify-between border-b px-4 py-3">
          <h2 id={titleId} className="text-[15px] font-semibold">
            {title}
          </h2>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label={`Close ${title.toLowerCase()}`}
            className="text-muted-foreground hover:text-foreground grid size-9 place-items-center rounded-full transition-colors"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const actionLinkClass =
  "hover:bg-surface-muted flex min-h-12 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors";

export function CatalogueMobileHeader({
  canWrite,
  autoPushEnabled,
  exportCsvHref,
  exportXlsxHref,
}: {
  canWrite: boolean;
  autoPushEnabled: boolean;
  exportCsvHref: string;
  exportXlsxHref: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="flex items-center justify-between gap-3 lg:hidden">
        <h1 className="text-[24px] leading-tight font-semibold tracking-tight">
          Catalogue
        </h1>
        <div className="flex items-center gap-2">
          {canWrite ? (
            <Link
              href="/catalogue/new"
              aria-label="Add product"
              className="bg-primary text-primary-foreground grid size-11 place-items-center rounded-full"
            >
              <Plus className="size-5" aria-hidden />
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open catalogue actions"
            aria-expanded={open}
            className="border-border bg-surface text-muted-foreground hover:text-foreground grid size-11 place-items-center rounded-full border transition-colors"
          >
            <MoreHorizontal className="size-5" aria-hidden />
          </button>
        </div>
      </div>

      <MobileSheet open={open} onClose={() => setOpen(false)} title="Actions">
        <div className="overflow-y-auto p-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
          <Link
            href="/catalogue/labels"
            onClick={() => setOpen(false)}
            className={actionLinkClass}
          >
            <Printer className="text-muted-foreground size-4" aria-hidden />
            Print labels
          </Link>
          {canWrite ? (
            <>
              <Link
                href="/catalogue/import"
                onClick={() => setOpen(false)}
                className={actionLinkClass}
              >
                <Upload className="text-muted-foreground size-4" aria-hidden />
                Import products
              </Link>
              <Link
                href="/catalogue/presets"
                onClick={() => setOpen(false)}
                className={actionLinkClass}
              >
                <Tag className="text-muted-foreground size-4" aria-hidden />
                Preset discounts
              </Link>
            </>
          ) : null}
          <a href={exportCsvHref} className={actionLinkClass}>
            <Download className="text-muted-foreground size-4" aria-hidden />
            Export CSV
          </a>
          <a href={exportXlsxHref} className={actionLinkClass}>
            <Download className="text-muted-foreground size-4" aria-hidden />
            Export XLSX
          </a>

          {canWrite ? (
            <div className="border-border mt-2 border-t px-2 pt-3 pb-2">
              <p className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase">
                Online store
              </p>
              <div className="mt-2">
                <OnlineSyncButtons autoPushEnabled={autoPushEnabled} />
              </div>
            </div>
          ) : null}
        </div>
      </MobileSheet>
    </>
  );
}

export function CatalogueMobileBar({
  q,
  filterCount,
  hasFilters,
  resetHref,
  preservedFields,
  filterFields,
}: {
  q: string;
  filterCount: number;
  hasFilters: boolean;
  resetHref: string;
  preservedFields: ReactNode;
  filterFields: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <form action="/catalogue" method="get" className="lg:hidden">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <CatalogueSearch
            defaultValue={q}
            id="catalogue-search-mobile"
            compact
          />
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open catalogue filters"
          aria-expanded={open}
          className="border-border bg-surface text-muted-foreground hover:text-foreground relative grid size-11 shrink-0 place-items-center rounded-lg border transition-colors"
        >
          <SlidersHorizontal className="size-[18px]" aria-hidden />
          {filterCount > 0 ? (
            <span className="bg-accent text-primary-foreground absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-semibold tabular-nums">
              {filterCount}
            </span>
          ) : null}
        </button>
      </div>

      {!open ? preservedFields : null}

      <MobileSheet open={open} onClose={() => setOpen(false)} title="Filters">
        <div className="overflow-y-auto px-4 py-4 [&_select]:min-h-11">
          {filterFields}
        </div>
        <div className="border-border bg-surface flex shrink-0 gap-2 border-t px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
          <button
            type="submit"
            className={`${primaryButtonClass} min-h-11 flex-1`}
          >
            Apply
          </button>
          {hasFilters ? (
            <Link
              href={resetHref}
              onClick={() => setOpen(false)}
              className={`${secondaryButtonClass} min-h-11`}
            >
              Clear
            </Link>
          ) : null}
        </div>
      </MobileSheet>
    </form>
  );
}
