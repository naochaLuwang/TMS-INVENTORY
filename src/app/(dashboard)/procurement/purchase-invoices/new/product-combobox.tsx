"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { VariantOption } from "@/modules/procurement/server";
import { variantDisplayName } from "@/modules/procurement/invoice-utils";
import { formatMoney } from "@/lib/format";

export function ProductCombobox({
  id,
  inputRef,
  variants,
  selectedVariant,
  hasMoreVariants,
  invalid,
  describedBy,
  onSelect,
  onRegisterVariants,
  placeholder = "Search SKU, name or barcode…",
}: {
  id: string;
  inputRef?: (el: HTMLInputElement | null) => void;
  variants: VariantOption[];
  selectedVariant: VariantOption | undefined;
  hasMoreVariants: boolean;
  invalid?: boolean;
  describedBy?: string;
  onSelect: (variant: VariantOption | null) => void;
  onRegisterVariants?: (items: VariantOption[]) => void;
  placeholder?: string;
}) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const localInputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [remoteState, setRemoteState] = useState<{
    query: string;
    items: VariantOption[];
    loading: boolean;
  } | null>(null);

  const needle = query.trim().toLowerCase();

  const localMatches = useMemo(() => {
    if (!needle) return variants.slice(0, 12);
    return variants
      .filter((item) => {
        const hay =
          `${item.sku} ${item.productName} ${item.name} ${item.barcodes.join(" ")}`.toLowerCase();
        return hay.includes(needle);
      })
      .slice(0, 12);
  }, [needle, variants]);

  const shouldSearchRemote =
    open &&
    needle.length >= 2 &&
    (hasMoreVariants || localMatches.length === 0);

  useEffect(() => {
    if (!shouldSearchRemote) return;

    const controller = new AbortController();
    const currentNeedle = needle;
    const rawQuery = query.trim();
    const timer = window.setTimeout(async () => {
      setRemoteState({ query: currentNeedle, items: [], loading: true });
      try {
        const res = await fetch(
          `/api/v1/procurement/variants?q=${encodeURIComponent(rawQuery)}`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          setRemoteState({ query: currentNeedle, items: [], loading: false });
          return;
        }
        const json = (await res.json()) as { data?: VariantOption[] };
        const items = json.data ?? [];
        setRemoteState({ query: currentNeedle, items, loading: false });
        if (items.length > 0) onRegisterVariants?.(items);
      } catch {
        // Ignore aborted fetches or transient network glitches.
      }
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [needle, onRegisterVariants, query, shouldSearchRemote]);

  const remoteResults =
    shouldSearchRemote && remoteState?.query === needle
      ? remoteState.items
      : null;
  const loadingRemote =
    shouldSearchRemote &&
    (remoteState?.query !== needle || remoteState.loading);

  const options = useMemo(() => {
    if (!remoteResults || remoteResults.length === 0) return localMatches;
    const seen = new Set(localMatches.map((item) => item.id));
    return [
      ...localMatches,
      ...remoteResults.filter((item) => !seen.has(item.id)),
    ].slice(0, 15);
  }, [localMatches, remoteResults]);

  const safeActiveIndex =
    options.length === 0 ? 0 : Math.min(activeIndex, options.length - 1);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setQuery("");
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleOutside);
      return () => document.removeEventListener("mousedown", handleOutside);
    }
  }, [open]);

  function choose(variant: VariantOption) {
    setOpen(false);
    setQuery("");
    onSelect(variant);
  }

  const displayValue = open
    ? query
    : selectedVariant
      ? `${selectedVariant.sku} · ${variantDisplayName(selectedVariant)}`
      : query;

  return (
    <div ref={containerRef} className="relative min-w-0">
      <div className="relative flex items-center">
        <Search
          className="text-muted-foreground pointer-events-none absolute left-2.5 h-3.5 w-3.5"
          aria-hidden="true"
        />
        <input
          ref={(el) => {
            localInputRef.current = el;
            inputRef?.(el);
          }}
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          aria-activedescendant={
            open && options[safeActiveIndex]
              ? `${listboxId}-opt-${safeActiveIndex}`
              : undefined
          }
          value={displayValue}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true);
            setQuery("");
            setActiveIndex(0);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
            if (!open) setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              if (!open) {
                setOpen(true);
                return;
              }
              setActiveIndex(() =>
                options.length === 0
                  ? 0
                  : (safeActiveIndex + 1) % options.length,
              );
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex(() =>
                options.length === 0
                  ? 0
                  : (safeActiveIndex - 1 + options.length) % options.length,
              );
            } else if (event.key === "Enter") {
              if (open && options[safeActiveIndex]) {
                event.preventDefault();
                choose(options[safeActiveIndex]);
              }
            } else if (event.key === "Escape") {
              if (open) {
                event.preventDefault();
                setOpen(false);
                setQuery("");
              }
            } else if (event.key === "Tab") {
              setOpen(false);
              setQuery("");
            }
          }}
          className={`bg-surface placeholder:text-muted-foreground/70 h-8 w-full rounded-md border pr-7 pl-8 text-[12.5px] transition-colors outline-none ${
            invalid
              ? "border-danger focus:border-danger focus:ring-danger/15 focus:ring-2"
              : "border-border focus:border-accent/60 focus:ring-accent/15 focus:ring-2"
          }`}
        />
        {selectedVariant && !open ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Clear product"
            onClick={() => {
              onSelect(null);
              setQuery("");
              setOpen(true);
              localInputRef.current?.focus();
            }}
            className="text-muted-foreground hover:text-foreground absolute right-1.5 rounded p-0.5"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {open ? (
        <ul
          id={listboxId}
          role="listbox"
          className="border-border bg-surface shadow-raised absolute left-0 z-40 mt-1 max-h-64 w-full min-w-[280px] overflow-auto rounded-md border py-1"
        >
          {loadingRemote && options.length === 0 ? (
            <li className="text-muted-foreground px-3 py-2 text-[12px]">
              Searching catalogue…
            </li>
          ) : options.length === 0 ? (
            <li className="text-muted-foreground px-3 py-2 text-[12px]">
              {needle
                ? `No active product matches "${query.trim()}".`
                : "Start typing a SKU, product name or barcode."}
            </li>
          ) : (
            options.map((item, index) => {
              const isActive = index === safeActiveIndex;
              const isSelected = item.id === selectedVariant?.id;
              return (
                <li
                  key={item.id}
                  id={`${listboxId}-opt-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(event) => {
                    // Use mousedown so blur doesn't close before selection.
                    event.preventDefault();
                    choose(item);
                  }}
                  className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-[12.5px] ${
                    isActive ? "bg-surface-muted" : ""
                  } ${isSelected ? "font-medium" : ""}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate">
                      <span className="text-muted-foreground mr-1.5 font-mono text-[11px]">
                        {item.sku}
                      </span>
                      {variantDisplayName(item)}
                    </p>
                    {item.trackBatches || item.trackExpiry ? (
                      <p className="text-muted-foreground text-[10.5px]">
                        {item.trackBatches && item.trackExpiry
                          ? "Batch + expiry tracked"
                          : item.trackBatches
                            ? "Batch tracked"
                            : "Expiry tracked"}
                      </p>
                    ) : null}
                  </div>
                  {item.defaultCost != null ? (
                    <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">
                      {formatMoney(item.defaultCost)}
                    </span>
                  ) : null}
                </li>
              );
            })
          )}
          {loadingRemote && options.length > 0 ? (
            <li className="text-muted-foreground border-border border-t px-3 py-1.5 text-[11px]">
              Checking full catalogue…
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
