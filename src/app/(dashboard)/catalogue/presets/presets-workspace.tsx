"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import type {
  CatalogPresetDiscountRow,
  CatalogPresetProductRow,
} from "@/modules/catalog/server";
import { bulkSetCatalogPresetDiscountAction } from "@/modules/catalog/actions";
import { formatMoney } from "@/lib/format";
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  selectClass,
} from "@/components/shared/form";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { PresetDiscountForm } from "./preset-discount-form";

type Tab = "brands" | "products";

const SOURCE_LABELS = {
  SKU: "SKU override",
  Product: "Product default",
  Category: "Category preset",
  Brand: "Brand default",
} as const;

function effectivePreset(row: CatalogPresetProductRow): {
  percent: number;
  source: keyof typeof SOURCE_LABELS | "None";
} {
  if (row.variantPreset != null) {
    return { percent: row.variantPreset, source: "SKU" };
  }
  if (row.productPreset != null) {
    return { percent: row.productPreset, source: "Product" };
  }
  if (row.categoryPreset != null) {
    return { percent: row.categoryPreset, source: "Category" };
  }
  if (row.brandPreset != null) {
    return { percent: row.brandPreset, source: "Brand" };
  }
  return { percent: 0, source: "None" };
}

function effectiveDiscountLabel(
  eff: ReturnType<typeof effectivePreset>,
): string {
  if (eff.source === "None") return "Not set";
  if (eff.percent === 0) return "0% · Disabled";
  return `${eff.percent}% · ${SOURCE_LABELS[eff.source]}`;
}

export function PresetsWorkspace({
  brands,
  products,
}: {
  brands: CatalogPresetDiscountRow[];
  products: CatalogPresetProductRow[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("brands");
  const [search, setSearch] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [overrideFilter, setOverrideFilter] = useState<
    "all" | "custom" | "inherited"
  >("all");
  const [brandStatusFilter, setBrandStatusFilter] = useState<
    "all" | "set" | "unset"
  >("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkPercent, setBulkPercent] = useState("");
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);
  const [bulkErr, setBulkErr] = useState<string | null>(null);
  const [bulkPending, startBulk] = useTransition();

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (brandFilter && p.brandId !== brandFilter) return false;
      if (overrideFilter === "custom" && p.variantPreset == null) return false;
      if (overrideFilter === "inherited" && p.variantPreset != null)
        return false;
      if (!q) return true;
      return (
        p.productName.toLowerCase().includes(q) ||
        p.variantName.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcodes.some((b) => b.toLowerCase().includes(q))
      );
    });
  }, [brandFilter, overrideFilter, products, search]);

  const filteredBrands = useMemo(() => {
    const q = search.trim().toLowerCase();
    return brands.filter((b) => {
      if (brandStatusFilter === "set" && b.presetDiscountPercent == null) {
        return false;
      }
      if (brandStatusFilter === "unset" && b.presetDiscountPercent != null) {
        return false;
      }
      return !q || b.name.toLowerCase().includes(q);
    });
  }, [brands, brandStatusFilter, search]);

  const brandsSetCount = brands.filter(
    (brand) => brand.presetDiscountPercent != null,
  ).length;

  const visibleProducts = filteredProducts.slice(0, 150);
  const allVisibleSelected =
    visibleProducts.length > 0 &&
    visibleProducts.every((p) => selectedIds.has(p.variantId));

  function toggleSelectAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const p of visibleProducts) next.delete(p.variantId);
      } else {
        for (const p of visibleProducts) next.add(p.variantId);
      }
      return next;
    });
  }

  function runBulkApply(pct: number | null) {
    setBulkMsg(null);
    setBulkErr(null);
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    startBulk(async () => {
      const res = await bulkSetCatalogPresetDiscountAction({
        entity: "variant",
        ids,
        presetDiscountPercent: pct,
      });
      if (res.error) {
        setBulkErr(res.error);
      } else {
        setBulkMsg(
          pct == null
            ? `Cleared custom override on ${res.updated ?? ids.length} item(s).`
            : `Applied ${pct}% to ${res.updated ?? ids.length} item(s).`,
        );
        setSelectedIds(new Set());
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="border-border bg-surface-muted inline-flex rounded-lg border p-0.5 text-[12.5px] font-medium">
          {(
            [
              { id: "brands", label: `Brands (${brands.length})` },
              { id: "products", label: `SKU overrides (${products.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`rounded-md px-3 py-1.5 transition-colors ${
                tab === item.id
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === "products"
                ? "Search product, SKU, barcode…"
                : "Search brands…"
            }
            className={`${inputClass} h-9 pl-8 text-[12.5px]`}
          />
        </div>
      </div>

      {tab === "products" ? (
        <Panel>
          <PanelHeader
            title="SKU overrides"
            description="Set per-SKU exceptions. Blank inherits the applicable preset; 0% disables the discount."
          />

          <div className="border-border flex flex-wrap items-center gap-2 border-t px-4 py-3 sm:px-5">
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              aria-label="Filter by brand"
              className={`${selectClass} h-8 w-auto min-w-[150px] text-[12px]`}
            >
              <option value="">All brands</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.presetDiscountPercent != null
                    ? ` (${b.presetDiscountPercent}%)`
                    : ""}
                </option>
              ))}
            </select>

            <select
              value={overrideFilter}
              onChange={(e) =>
                setOverrideFilter(
                  e.target.value as "all" | "custom" | "inherited",
                )
              }
              aria-label="Filter by override status"
              className={`${selectClass} h-8 w-auto text-[12px]`}
            >
              <option value="all">All items</option>
              <option value="custom">Custom override only</option>
              <option value="inherited">Inherited only</option>
            </select>

            <span className="text-muted-foreground ml-auto text-[11.5px]">
              Showing {visibleProducts.length} of {filteredProducts.length}
              {filteredProducts.length > visibleProducts.length
                ? " (first 150)"
                : ""}
            </span>
          </div>

          {selectedIds.size > 0 ? (
            <div className="bg-accent-soft/40 border-border flex flex-wrap items-center gap-2 border-t px-4 py-2.5 sm:px-5">
              <span className="text-[12.5px] font-semibold">
                {selectedIds.size} selected
              </span>
              {[10, 15, 20, 25, 30].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={bulkPending}
                  onClick={() => runBulkApply(pct)}
                  className={`${secondaryButtonClass} h-7 px-2 text-[11.5px]`}
                >
                  Set {pct}%
                </button>
              ))}
              <button
                type="button"
                disabled={bulkPending}
                onClick={() => runBulkApply(null)}
                className={`${secondaryButtonClass} h-7 px-2 text-[11.5px]`}
              >
                Clear overrides
              </button>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={bulkPercent}
                  onChange={(e) => setBulkPercent(e.target.value)}
                  placeholder="Custom %"
                  className={`${inputClass} h-7 w-24 text-right text-[12px]`}
                />
                <button
                  type="button"
                  disabled={bulkPending || bulkPercent.trim() === ""}
                  onClick={() => {
                    const n = Number(bulkPercent);
                    if (Number.isFinite(n) && n >= 0 && n <= 100) {
                      runBulkApply(Math.round(n * 100) / 100);
                    }
                  }}
                  className={`${primaryButtonClass} h-7 px-2.5 text-[11.5px]`}
                >
                  Apply
                </button>
              </div>
            </div>
          ) : null}

          {bulkMsg ? (
            <p className="text-success border-border border-t px-4 py-2 text-[12px] sm:px-5">
              {bulkMsg}
            </p>
          ) : null}
          {bulkErr ? (
            <p className="text-danger border-border border-t px-4 py-2 text-[12px] sm:px-5">
              {bulkErr}
            </p>
          ) : null}

          {visibleProducts.length === 0 ? (
            <p className="text-muted-foreground border-border border-t px-4 py-6 text-[12.5px] sm:px-5">
              No products match these filters.
            </p>
          ) : (
            <div className="border-border divide-border divide-y border-t">
              <div className="bg-muted/30 flex items-center gap-3 px-4 py-2 text-[11.5px] font-medium sm:px-5">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  aria-label="Select all visible products"
                  className="border-border accent-accent size-4 rounded"
                />
                <span className="text-muted-foreground">
                  Select all visible ({visibleProducts.length})
                </span>
              </div>

              {visibleProducts.map((row) => {
                const eff = effectivePreset(row);
                const discountedPrice =
                  row.sellingPrice != null && eff.percent > 0
                    ? Math.round(
                        row.sellingPrice * (1 - eff.percent / 100) * 100,
                      ) / 100
                    : row.sellingPrice;

                return (
                  <div
                    key={row.variantId}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(row.variantId)}
                        onChange={() => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(row.variantId))
                              next.delete(row.variantId);
                            else next.add(row.variantId);
                            return next;
                          });
                        }}
                        aria-label={`Select ${row.productName}`}
                        className="border-border accent-accent mt-1 size-4 rounded"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium">
                          {row.productName}
                          {row.variantName !== "Default"
                            ? ` · ${row.variantName}`
                            : ""}
                        </p>
                        <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]">
                          <span className="font-mono">{row.sku}</span>
                          {row.brandName ? (
                            <span>· {row.brandName}</span>
                          ) : null}
                          {row.sellingPrice != null ? (
                            <span className="text-foreground font-medium">
                              ·{" "}
                              {eff.percent > 0 ? (
                                <>
                                  <span className="text-muted-foreground line-through">
                                    {formatMoney(row.sellingPrice)}
                                  </span>{" "}
                                  <span className="text-success">
                                    {formatMoney(discountedPrice ?? 0)}
                                  </span>
                                </>
                              ) : (
                                formatMoney(row.sellingPrice)
                              )}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1">
                          <span
                            className={`inline-block rounded px-1.5 py-0.5 text-[10.5px] font-medium ${
                              (eff.source === "SKU" ||
                                eff.source === "Product") &&
                              eff.percent > 0
                                ? "bg-accent-soft text-accent"
                                : eff.percent > 0
                                  ? "bg-success-soft/60 text-success"
                                  : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {effectiveDiscountLabel(eff)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <PresetDiscountForm
                      key={`${row.variantId}:${row.variantPreset ?? "x"}`}
                      entity="variant"
                      id={row.variantId}
                      name={row.productName}
                      currentPercent={row.variantPreset}
                      onSaved={() => router.refresh()}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      ) : null}

      {tab === "brands" ? (
        <Panel>
          <PanelHeader
            title="Brand presets"
            description={`${brands.length} brands · ${brandsSetCount} with preset · ${brands.length - brandsSetCount} not set`}
          />
          <div className="border-border flex flex-wrap items-center gap-2 border-t px-4 py-3 sm:px-5">
            <select
              value={brandStatusFilter}
              onChange={(e) =>
                setBrandStatusFilter(e.target.value as "all" | "set" | "unset")
              }
              aria-label="Filter brands by preset status"
              className={`${selectClass} h-8 w-auto text-[12px]`}
            >
              <option value="all">All brands</option>
              <option value="unset">Not set only</option>
              <option value="set">Preset set</option>
            </select>
            <span className="text-muted-foreground ml-auto text-[11.5px]">
              Showing {filteredBrands.length} of {brands.length}
            </span>
          </div>
          {filteredBrands.length === 0 ? (
            <p className="text-muted-foreground border-border border-t px-4 py-5 text-[12.5px] sm:px-5">
              No brands match these filters.
            </p>
          ) : (
            <ul className="divide-border border-border divide-y border-t">
              {filteredBrands.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">
                      {row.name}
                    </p>
                    <p className="text-muted-foreground text-[11.5px]">
                      {row.presetDiscountPercent === null
                        ? "Not set"
                        : row.presetDiscountPercent === 0
                          ? "0% · Disabled"
                          : `${row.presetDiscountPercent}% · Active preset`}
                    </p>
                  </div>
                  <PresetDiscountForm
                    key={`${row.id}:${row.presetDiscountPercent ?? "x"}`}
                    entity="brand"
                    id={row.id}
                    name={row.name}
                    currentPercent={row.presetDiscountPercent}
                    onSaved={() => router.refresh()}
                  />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ) : null}
    </div>
  );
}
