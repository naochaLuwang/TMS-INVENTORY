"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { createMultiConversionAction } from "@/modules/inventory/actions";
import type { CatalogOption, LocationOption } from "../stock-line-fields";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  selectClass,
} from "@/components/shared/form";

type TargetClassification = "tester" | "gwp" | "sample";

type ConversionLineDraft = {
  key: string;
  variantId: string;
  batchId: string;
  toClassification: TargetClassification;
  qty: number;
};

export function MultiConversionForm({
  locations,
  catalog,
  stockByLocVariant,
}: {
  locations: LocationOption[];
  catalog: CatalogOption[];
  stockByLocVariant: Record<string, number>;
}) {
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const [defaultTarget, setDefaultTarget] =
    useState<TargetClassification>("tester");
  const [reason, setReason] = useState("");
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<ConversionLineDraft[]>([]);
  const [error, setError] = useState<{
    message?: string;
    correlationId?: string;
  }>({});
  const [pending, startTransition] = useTransition();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const catalogById = useMemo(
    () => new Map(catalog.map((c) => [c.id, c])),
    [catalog],
  );

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return catalog
      .filter(
        (item) =>
          item.productName.toLowerCase().includes(q) ||
          item.name.toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q) ||
          item.barcodes.some((b) => b.toLowerCase().includes(q)),
      )
      .slice(0, 10);
  }, [catalog, search]);

  function addItem(item: CatalogOption) {
    setError({});
    const defaultBatchId = item.trackBatches ? (item.batches[0]?.id ?? "") : "";
    setLines((prev) => {
      const existingIdx = prev.findIndex(
        (l) =>
          l.variantId === item.id &&
          l.batchId === defaultBatchId &&
          l.toClassification === defaultTarget,
      );
      if (existingIdx >= 0) {
        return prev.map((l, i) =>
          i === existingIdx ? { ...l, qty: l.qty + 1 } : l,
        );
      }
      return [
        ...prev,
        {
          key: `${item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          variantId: item.id,
          batchId: defaultBatchId,
          toClassification: defaultTarget,
          qty: 1,
        },
      ];
    });
    setSearch("");
    searchInputRef.current?.focus();
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q) return;

    const exact = catalog.find(
      (item) =>
        item.sku.toLowerCase() === q ||
        item.barcodes.some((b) => b.toLowerCase() === q),
    );
    if (exact) {
      addItem(exact);
      return;
    }
    if (matches.length === 1 && matches[0]) {
      addItem(matches[0]);
    }
  }

  function updateLine(key: string, patch: Partial<ConversionLineDraft>) {
    setLines((prev) =>
      prev.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    );
  }

  function removeLine(key: string) {
    setLines((prev) => prev.filter((l) => l.key !== key));
  }

  const totalUnits = useMemo(
    () => lines.reduce((sum, l) => sum + (l.qty > 0 ? l.qty : 0), 0),
    [lines],
  );

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError({});

    if (lines.length === 0) {
      setError({ message: "Add at least one product to convert." });
      return;
    }
    if (reason.trim().length < 3) {
      setError({ message: "Give a reason (at least 3 characters)." });
      return;
    }

    for (const line of lines) {
      const item = catalogById.get(line.variantId);
      if (item?.trackBatches && !line.batchId) {
        setError({
          message: `${item.productName} requires a batch selection.`,
        });
        return;
      }
    }

    startTransition(async () => {
      const res = await createMultiConversionAction({
        locationId,
        reason: reason.trim(),
        lines: lines.map((l) => ({
          variantId: l.variantId,
          batchId: l.batchId || undefined,
          toClassification: l.toClassification,
          qty: Math.max(1, Math.floor(l.qty)),
        })),
      });
      if (res?.error) {
        setError({
          message: res.error,
          correlationId: res.correlationId,
        });
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pb-24 lg:pb-0">
      <section className="space-y-3">
        <h3 className="text-muted-foreground text-[11px] font-medium tracking-[0.06em] uppercase">
          Document details
        </h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Location" htmlFor="conversion-location">
            <select
              id="conversion-location"
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className={selectClass}
            >
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.code} · {loc.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Default convert to" htmlFor="conversion-target">
            <select
              id="conversion-target"
              value={defaultTarget}
              onChange={(e) =>
                setDefaultTarget(e.target.value as TargetClassification)
              }
              className={selectClass}
            >
              <option value="tester">Tester</option>
              <option value="gwp">Gift with purchase</option>
              <option value="sample">Sample</option>
            </select>
          </Field>

          <Field label="Reason" htmlFor="conversion-reason">
            <input
              id="conversion-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Monthly counter testers"
              required
              maxLength={300}
              className={inputClass}
            />
          </Field>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-muted-foreground text-[11px] font-medium tracking-[0.06em] uppercase">
          Add products
        </h3>
        <div className="relative">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden
          />
          <input
            ref={searchInputRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Scan barcode or search by product name, SKU…"
            aria-label="Search products by barcode or name"
            className={`${inputClass} pl-9`}
          />

          {matches.length > 0 ? (
            <div className="bg-surface border-border shadow-card absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border">
              {matches.map((item) => {
                const avail =
                  stockByLocVariant[`${locationId}:${item.id}`] ?? 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => addItem(item)}
                    className="hover:bg-surface-muted flex w-full items-center justify-between gap-3 border-b px-3 py-2 text-left text-[12.5px] last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.productName}</p>
                      <p className="text-muted-foreground truncate font-mono text-[11px]">
                        {item.sku}
                        {item.barcodes[0] ? ` · ${item.barcodes[0]}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`text-[11.5px] tabular-nums ${
                          avail > 0 ? "text-foreground" : "text-warning"
                        }`}
                      >
                        Stock: {avail}
                      </span>
                      <Plus className="text-primary size-4" aria-hidden />
                    </div>
                  </button>
                );
              })}
            </div>
          ) : search.trim() ? (
            <p className="text-muted-foreground mt-1.5 text-[12px]">
              No matching products found.
            </p>
          ) : null}
        </div>

        {lines.length > 0 ? (
          <div className="border-border overflow-x-auto rounded-md border">
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="bg-surface-muted/60 text-muted-foreground border-b text-[11px] font-medium tracking-[0.06em] uppercase">
                  <th className="px-3 py-2">Product / SKU</th>
                  <th className="px-3 py-2 text-right">Sellable</th>
                  <th className="w-40 px-3 py-2">Batch</th>
                  <th className="w-40 px-3 py-2">Convert to</th>
                  <th className="w-24 px-3 py-2 text-right">Qty</th>
                  <th className="w-10 px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {lines.map((line) => {
                  const item = catalogById.get(line.variantId);
                  if (!item) return null;
                  const avail =
                    stockByLocVariant[`${locationId}:${item.id}`] ?? 0;
                  const overStock = line.qty > avail;

                  return (
                    <tr key={line.key}>
                      <td className="px-3 py-2">
                        <p className="font-medium">{item.productName}</p>
                        <p className="text-muted-foreground font-mono text-[11px]">
                          {item.sku}
                          {item.barcodes[0] ? ` · ${item.barcodes[0]}` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        <span
                          className={
                            overStock
                              ? "text-danger font-semibold"
                              : avail > 0
                                ? "text-foreground"
                                : "text-warning"
                          }
                        >
                          {avail}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        {item.trackBatches ? (
                          item.batches.length > 0 ? (
                            <select
                              value={line.batchId}
                              onChange={(e) =>
                                updateLine(line.key, {
                                  batchId: e.target.value,
                                })
                              }
                              aria-label={`Batch for ${item.productName}`}
                              className={`${selectClass} h-8 text-[11.5px]`}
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
                              No batch
                            </span>
                          )
                        ) : (
                          <span className="text-muted-foreground text-[11px]">
                            Non-batch
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={line.toClassification}
                          onChange={(e) =>
                            updateLine(line.key, {
                              toClassification: e.target
                                .value as TargetClassification,
                            })
                          }
                          aria-label={`Convert to for ${item.productName}`}
                          className={`${selectClass} h-8 text-[12px]`}
                        >
                          <option value="tester">Tester</option>
                          <option value="gwp">Gift with purchase</option>
                          <option value="sample">Sample</option>
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          inputMode="numeric"
                          value={line.qty}
                          onChange={(e) =>
                            updateLine(line.key, {
                              qty: Math.max(
                                1,
                                Math.floor(Number(e.target.value) || 1),
                              ),
                            })
                          }
                          aria-label={`Quantity for ${item.productName}`}
                          className={`${inputClass} h-8 text-right tabular-nums`}
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => removeLine(line.key)}
                          aria-label={`Remove ${item.productName}`}
                          className="text-muted-foreground hover:text-danger rounded p-1 transition-colors"
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="border-border text-muted-foreground rounded-md border border-dashed px-4 py-6 text-center text-[12.5px]">
            Scan a barcode or search by product name above to add items to this
            conversion.
          </p>
        )}
      </section>

      <FormError error={error.message} correlationId={error.correlationId} />

      <div className="max-lg:bg-surface max-lg:border-border max-lg:shadow-raised flex flex-wrap items-center justify-between gap-3 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-lg:z-20 max-lg:border-t max-lg:px-4 max-lg:py-2.5">
        <p className="text-muted-foreground text-[12.5px] tabular-nums">
          {lines.length} item{lines.length === 1 ? "" : "s"} · {totalUnits} unit
          {totalUnits === 1 ? "" : "s"}
        </p>
        <button
          type="submit"
          disabled={pending || lines.length === 0}
          className={`${primaryButtonClass} w-auto sm:w-auto`}
        >
          {pending ? "Submitting…" : "Submit for approval"}
        </button>
      </div>
    </form>
  );
}
