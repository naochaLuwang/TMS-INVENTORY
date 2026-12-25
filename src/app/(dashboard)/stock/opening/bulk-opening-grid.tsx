"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Lock, Search } from "lucide-react";
import {
  postBulkOpeningAction,
  type BulkOpeningResult,
} from "@/modules/inventory/actions";
import type { CatalogOption, LocationOption } from "../stock-line-fields";
import {
  inputClass,
  primaryButtonClass,
  selectClass,
} from "@/components/shared/form";

type DraftEntry = {
  qty: string;
  unitCost: string;
  batchId: string;
};

export function BulkOpeningGrid({
  locations,
  catalog,
  stockByLocVariant,
}: {
  locations: LocationOption[];
  catalog: CatalogOption[];
  stockByLocVariant: Record<string, number>;
}) {
  const router = useRouter();
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const [referenceNo, setReferenceNo] = useState("");
  const [search, setSearch] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "zero" | "edited">(
    "all",
  );
  const [drafts, setDrafts] = useState<Record<string, DraftEntry>>({});
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<BulkOpeningResult | null>(null);

  const editedCount = useMemo(
    () =>
      Object.entries(drafts).filter(([variantId, d]) => {
        const currentQty = stockByLocVariant[`${locationId}:${variantId}`] ?? 0;
        if (currentQty > 0) return false;
        const q = Number(d.qty);
        return Number.isFinite(q) && q > 0;
      }).length,
    [drafts, locationId, stockByLocVariant],
  );

  const totalUnits = useMemo(
    () =>
      Object.entries(drafts).reduce((sum, [variantId, d]) => {
        const currentQty = stockByLocVariant[`${locationId}:${variantId}`] ?? 0;
        if (currentQty > 0) return sum;
        const q = Number(d.qty);
        return sum + (Number.isFinite(q) && q > 0 ? Math.floor(q) : 0);
      }, 0),
    [drafts, locationId, stockByLocVariant],
  );

  const brands = useMemo(() => {
    const set = new Set<string>();
    for (const item of catalog) {
      const b = item.brandName?.trim();
      if (b) set.add(b);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [catalog]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (brandFilter && (item.brandName?.trim() ?? "") !== brandFilter) {
        return false;
      }
      const currentQty = stockByLocVariant[`${locationId}:${item.id}`] ?? 0;
      const draftQty = Number(drafts[item.id]?.qty ?? 0);
      if (filterMode === "zero" && currentQty > 0) return false;
      if (filterMode === "edited" && !(draftQty > 0)) return false;
      if (!q) return true;
      return (
        item.productName.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        (item.brandName ?? "").toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.barcodes.some((b) => b.toLowerCase().includes(q))
      );
    });
  }, [
    catalog,
    brandFilter,
    search,
    filterMode,
    locationId,
    stockByLocVariant,
    drafts,
  ]);

  function updateDraft(variantId: string, patch: Partial<DraftEntry>) {
    setDrafts((prev) => {
      const cur = prev[variantId] ?? { qty: "", unitCost: "0", batchId: "" };
      return { ...prev, [variantId]: { ...cur, ...patch } };
    });
  }

  function handleSaveAll() {
    const rows = catalog
      .map((item) => {
        const currentQty = stockByLocVariant[`${locationId}:${item.id}`] ?? 0;
        if (currentQty > 0) return null;
        const d = drafts[item.id];
        const qty = Math.floor(Number(d?.qty ?? 0));
        if (!d || !Number.isFinite(qty) || qty <= 0) return null;
        const unitCost = Number(d.unitCost || 0);
        return {
          variantId: item.id,
          sku: item.sku,
          qty,
          unitCost: Number.isFinite(unitCost) && unitCost >= 0 ? unitCost : 0,
          batchId: d.batchId || null,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (rows.length === 0) return;

    setResult(null);
    startTransition(async () => {
      const res = await postBulkOpeningAction({
        locationId,
        referenceNo: referenceNo.trim() || undefined,
        rows,
      });
      setResult(res);
      if (res.postedCount && res.postedCount > 0) {
        const failedSkus = new Set((res.failed ?? []).map((f) => f.sku));
        setDrafts((prev) => {
          const next: Record<string, DraftEntry> = {};
          for (const item of catalog) {
            if (failedSkus.has(item.sku) && prev[item.id]) {
              next[item.id] = prev[item.id];
            }
          }
          return next;
        });
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="bg-surface shadow-card grid gap-3 rounded-lg border p-4 sm:grid-cols-4">
        <div className="space-y-1">
          <label
            htmlFor="bulk-opening-loc"
            className="text-muted-foreground text-[10.5px] font-medium tracking-[0.06em] uppercase"
          >
            Location
          </label>
          <select
            id="bulk-opening-loc"
            value={locationId}
            onChange={(e) => {
              setLocationId(e.target.value);
              setResult(null);
            }}
            className={selectClass}
          >
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.code} · {loc.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1 sm:col-span-2">
          <label
            htmlFor="bulk-opening-search"
            className="text-muted-foreground text-[10.5px] font-medium tracking-[0.06em] uppercase"
          >
            Search SKU / Product / Barcode
          </label>
          <div className="relative">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
              aria-hidden
            />
            <input
              id="bulk-opening-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter products, SKU or scan barcode…"
              className={`${inputClass} pl-8`}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="bulk-opening-brand"
            className="text-muted-foreground text-[10.5px] font-medium tracking-[0.06em] uppercase"
          >
            Brand
          </label>
          <select
            id="bulk-opening-brand"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className={selectClass}
          >
            <option value="">All brands</option>
            {brands.map((brand) => (
              <option key={brand} value={brand}>
                {brand}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="bulk-opening-ref"
            className="text-muted-foreground text-[10.5px] font-medium tracking-[0.06em] uppercase"
          >
            Reference (optional)
          </label>
          <input
            id="bulk-opening-ref"
            value={referenceNo}
            onChange={(e) => setReferenceNo(e.target.value)}
            placeholder="e.g. OPENING-DEC"
            maxLength={64}
            className={inputClass}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "all" as const, label: `All (${catalog.length})` },
            { key: "zero" as const, label: "Zero stock only" },
            { key: "edited" as const, label: `Entered (${editedCount})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterMode(tab.key)}
              className={`rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                filterMode === tab.key
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-surface text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={pending || editedCount === 0}
          onClick={handleSaveAll}
          className={primaryButtonClass}
        >
          <Check className="size-4" aria-hidden />
          {pending
            ? "Posting…"
            : `Post ${editedCount} item${editedCount === 1 ? "" : "s"} (${totalUnits} units)`}
        </button>
      </div>

      {result?.error ? (
        <p className="border-danger/30 bg-danger/10 text-danger rounded-md border px-3 py-2 text-[12.5px]">
          {result.error}
        </p>
      ) : null}

      {result?.postedCount ? (
        <div className="border-success/30 bg-success-soft text-success rounded-md border px-3 py-2 text-[12.5px]">
          Posted opening stock for {result.postedCount} item
          {result.postedCount === 1 ? "" : "s"}.
        </div>
      ) : null}

      {result?.failed && result.failed.length > 0 ? (
        <div className="border-warning/30 bg-warning-soft/50 text-warning rounded-md border px-3 py-2 text-[12px]">
          <p className="font-semibold">Some items could not be posted:</p>
          <ul className="mt-1 list-disc pl-4">
            {result.failed.map((f) => (
              <li key={f.sku}>
                <span className="font-mono">{f.sku}</span>: {f.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="bg-surface shadow-card overflow-x-auto rounded-lg border">
        <table className="w-full border-collapse text-left text-[12.5px]">
          <thead>
            <tr className="border-border bg-surface-muted/60 text-muted-foreground border-b text-[11px] font-medium tracking-[0.06em] uppercase">
              <th className="px-3 py-2.5">Product / SKU / Barcode</th>
              <th className="px-3 py-2.5 text-right">Current stock</th>
              <th className="w-32 px-3 py-2.5 text-right">Opening qty</th>
              <th className="w-32 px-3 py-2.5 text-right">Unit cost (₹)</th>
              <th className="w-44 px-3 py-2.5">Batch (if tracked)</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="text-muted-foreground px-4 py-8 text-center"
                >
                  No matching products.
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const currentQty =
                  stockByLocVariant[`${locationId}:${item.id}`] ?? 0;
                const isLocked = currentQty > 0;
                const d = drafts[item.id] ?? {
                  qty: "",
                  unitCost: "0",
                  batchId: item.batches[0]?.id ?? "",
                };
                const hasValue = !isLocked && Number(d.qty) > 0;
                return (
                  <tr
                    key={item.id}
                    className={
                      isLocked
                        ? "bg-surface-muted/30 text-muted-foreground"
                        : hasValue
                          ? "bg-primary/5"
                          : "hover:bg-surface-muted/40 transition-colors"
                    }
                  >
                    <td className="px-3 py-2">
                      <p className="text-foreground font-medium">
                        {item.productName}
                      </p>
                      <p className="text-muted-foreground font-mono text-[11px]">
                        {item.sku}
                        {item.barcodes[0] ? ` · ${item.barcodes[0]}` : ""}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <span
                        className={
                          currentQty > 0
                            ? "text-foreground font-medium"
                            : "text-muted-foreground"
                        }
                      >
                        {currentQty.toLocaleString("en-IN")}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {isLocked ? (
                        <span
                          className="text-muted-foreground inline-flex w-full items-center justify-end gap-1 text-[11px]"
                          title="Stock already exists at this location. Use Stock Adjustment to modify."
                        >
                          <Lock className="size-3" aria-hidden />
                          Locked
                        </span>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          value={d.qty}
                          onChange={(e) =>
                            updateDraft(item.id, { qty: e.target.value })
                          }
                          placeholder="0"
                          aria-label={`Opening qty for ${item.productName}`}
                          className={`${inputClass} h-8 text-right tabular-nums`}
                        />
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        inputMode="decimal"
                        disabled={isLocked}
                        value={isLocked ? "" : d.unitCost}
                        onChange={(e) =>
                          updateDraft(item.id, { unitCost: e.target.value })
                        }
                        placeholder={isLocked ? "—" : "0"}
                        aria-label={`Unit cost for ${item.productName}`}
                        className={`${inputClass} h-8 text-right tabular-nums disabled:opacity-50`}
                      />
                    </td>
                    <td className="px-3 py-2">
                      {item.trackBatches ? (
                        item.batches.length > 0 ? (
                          <select
                            disabled={isLocked}
                            value={d.batchId}
                            onChange={(e) =>
                              updateDraft(item.id, { batchId: e.target.value })
                            }
                            aria-label={`Batch for ${item.productName}`}
                            className={`${selectClass} h-8 text-[11.5px] disabled:opacity-50`}
                          >
                            {item.batches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.batchNo}
                                {b.expiryDate ? ` (${b.expiryDate})` : ""}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-warning text-[11px]">
                            No batch yet
                          </span>
                        )
                      ) : (
                        <span className="text-muted-foreground text-[11px]">
                          Non-batch
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
