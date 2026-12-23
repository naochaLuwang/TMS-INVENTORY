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

type Tab = "products" | "brands" | "categories";

function effectivePreset(row: CatalogPresetProductRow): {
  percent: number;
  source: "SKU" | "Product" | "Category" | "Brand" | "None";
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

export function PresetsWorkspace({
  brands,
  categories,
  products,
}: {
  brands: CatalogPresetDiscountRow[];
  categories: CatalogPresetDiscountRow[];
  products: CatalogPresetProductRow[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("products");
  const [search, setSearch] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [overrideFilter, setOverrideFilter] = useState<
    "all" | "custom" | "inherited"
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
      if (categoryFilter && p.categoryId !== categoryFilter) return false;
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
  }, [brandFilter, categoryFilter, overrideFilter, products, search]);

  const filteredBrands = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return brands;
    return brands.filter((b) => b.name.toLowerCase().includes(q));
  }, [brands, search]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, search]);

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
              { id: "products", label: `Products (${products.length})` },
              { id: "brands", label: `Brands (${brands.length})` },
              { id: "categories", label: `Categories (${categories.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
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
                : `Filter ${tab}…`
            }
            className={`${inputClass} h-9 pl-8 text-[12.5px]`}
          />
        </div>
      </div>

      {tab === "products" ? (
        <Panel>
          <PanelHeader
            title="Product & SKU overrides"
            description="Filter by brand or category to give specific products a higher or lower discount than their brand/category default."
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
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className={`${selectClass} h-8 w-auto min-w-[150px] text-[12px]`}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.presetDiscountPercent != null
                    ? ` (${c.presetDiscountPercent}%)`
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
                          {row.categoryName ? (
                            <span>· {row.categoryName}</span>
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
                              eff.source === "SKU" || eff.source === "Product"
                                ? "bg-accent-soft text-accent"
                                : eff.percent > 0
                                  ? "bg-success-soft/60 text-success"
                                  : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {eff.percent > 0
                              ? `${eff.percent}% active (${eff.source})`
                              : eff.source === "SKU" || eff.source === "Product"
                                ? "0% disabled (Override)"
                                : "No discount"}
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
            description="Applies to all products of this brand unless overridden at the product, category or SKU level."
          />
          {filteredBrands.length === 0 ? (
            <p className="text-muted-foreground border-border border-t px-4 py-5 text-[12.5px] sm:px-5">
              No brands match your search.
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
                          ? "0% (disabled)"
                          : `${row.presetDiscountPercent}% off selling price`}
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

      {tab === "categories" ? (
        <Panel>
          <PanelHeader
            title="Category presets"
            description="Applies to products in this category unless overridden at the product or SKU level."
          />
          {filteredCategories.length === 0 ? (
            <p className="text-muted-foreground border-border border-t px-4 py-5 text-[12.5px] sm:px-5">
              No categories match your search.
            </p>
          ) : (
            <ul className="divide-border border-border divide-y border-t">
              {filteredCategories.map((row) => (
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
                          ? "0% (disabled)"
                          : `${row.presetDiscountPercent}% off selling price`}
                    </p>
                  </div>
                  <PresetDiscountForm
                    key={`${row.id}:${row.presetDiscountPercent ?? "x"}`}
                    entity="category"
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
