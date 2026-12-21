"use client";

import { useMemo, useState } from "react";
import { Plus, Printer, Search, Trash2 } from "lucide-react";
import type { CatalogRow } from "@/lib/catalog-view";
import { effectiveCatalogPrice } from "@/lib/catalog-view";
import { formatDate, formatMoney } from "@/lib/format";
import { BarcodeGraphic } from "@/components/ui/barcode";
import { Panel, PanelHeader } from "@/components/ui/panel";
import {
  inputClass,
  primaryButtonClass,
  selectClass,
} from "@/components/shared/form";

export type LabelFormat = "50x25" | "38x25" | "a4-24" | "a4-40";

export type LabelLine = {
  key: string;
  variantId: string;
  sku: string;
  productName: string;
  barcode: string;
  price: number | null;
  batchNo: string;
  expiryDate: string;
  qty: number;
};

const LABEL_FORMATS: { id: LabelFormat; label: string }[] = [
  { id: "50x25", label: "Thermal 50 × 25 mm" },
  { id: "38x25", label: "Thermal 38 × 25 mm" },
  { id: "a4-24", label: "A4 Sticker Sheet (24-up · 3×8)" },
  { id: "a4-40", label: "A4 Sticker Sheet (40-up · 4×10)" },
];

function labelPageCss(format: LabelFormat): string {
  switch (format) {
    case "50x25":
      return `@page { size: 50mm 25mm; margin: 1.5mm; }`;
    case "38x25":
      return `@page { size: 38mm 25mm; margin: 1.5mm; }`;
    case "a4-24":
      return `@page { size: A4 portrait; margin: 8mm; }`;
    case "a4-40":
      return `@page { size: A4 portrait; margin: 6mm; }`;
  }
}

export function LabelsBuilder({
  catalog,
  initialLines,
}: {
  catalog: CatalogRow[];
  initialLines: LabelLine[];
}) {
  const [lines, setLines] = useState<LabelLine[]>(initialLines);
  const [format, setFormat] = useState<LabelFormat>("50x25");
  const [showPrice, setShowPrice] = useState(true);
  const [showBatch, setShowBatch] = useState(true);
  const [search, setSearch] = useState("");

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return catalog
      .filter(
        (row) =>
          row.sku.toLowerCase().includes(q) ||
          row.productName.toLowerCase().includes(q) ||
          row.barcodes.some((b) => b.toLowerCase().includes(q)),
      )
      .slice(0, 8);
  }, [catalog, search]);

  function addCatalogRow(row: CatalogRow) {
    setLines((current) => [
      ...current,
      {
        key: `${row.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        variantId: row.id,
        sku: row.sku,
        productName: row.productName,
        barcode: row.barcodes[0] || row.sku,
        price: effectiveCatalogPrice(row),
        batchNo: "",
        expiryDate: "",
        qty: 1,
      },
    ]);
    setSearch("");
  }

  function updateLine(key: string, patch: Partial<LabelLine>) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function removeLine(key: string) {
    setLines((current) => current.filter((line) => line.key !== key));
  }

  const expandedLabels = useMemo(() => {
    const items: { key: string; line: LabelLine }[] = [];
    for (const line of lines) {
      const count = Math.min(200, Math.max(0, Math.trunc(line.qty) || 0));
      for (let i = 0; i < count; i += 1) {
        items.push({ key: `${line.key}-${i}`, line });
      }
    }
    return items;
  }, [lines]);

  const isThermal = format === "50x25" || format === "38x25";

  return (
    <div className="space-y-5">
      <style>{`
        ${labelPageCss(format)}
        @media print {
          aside, header, nav, .no-print {
            display: none !important;
          }
          html, body {
            background: #fff !important;
            color: #000 !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .thermal-label {
            break-after: page;
            page-break-after: always;
          }
          .thermal-label:last-child {
            break-after: auto;
            page-break-after: auto;
          }
        }
      `}</style>

      <div className="no-print grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <Panel>
          <PanelHeader
            title="Products to print"
            description={`${expandedLabels.length} label${expandedLabels.length === 1 ? "" : "s"} queued across ${lines.length} line${lines.length === 1 ? "" : "s"}.`}
          />
          <div className="border-border border-b px-4 py-3 sm:px-5">
            <div className="relative">
              <Search
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
                aria-hidden
              />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Add product by SKU, name or barcode…"
                aria-label="Add product to label queue"
                className={`${inputClass} pl-8`}
              />
              {matches.length > 0 ? (
                <ul className="border-border bg-surface shadow-raised divide-border absolute top-full right-0 left-0 z-30 mt-1 divide-y rounded-md border">
                  {matches.map((row) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => addCatalogRow(row)}
                        className="hover:bg-surface-muted flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12.5px]"
                      >
                        <span className="min-w-0 truncate">
                          <span className="font-medium">{row.productName}</span>
                          <span className="text-muted-foreground ml-2 font-mono text-[11px]">
                            {row.sku}
                          </span>
                        </span>
                        <Plus className="size-3.5 shrink-0" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>

          {lines.length === 0 ? (
            <p className="text-muted-foreground px-4 py-6 text-center text-[12.5px] sm:px-5">
              Search and add products above to queue barcode labels.
            </p>
          ) : (
            <div className="divide-border divide-y">
              {lines.map((line) => (
                <div
                  key={line.key}
                  className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_88px_96px_110px_36px] sm:items-center sm:px-5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">
                      {line.productName}
                    </p>
                    <p className="text-muted-foreground truncate font-mono text-[11px]">
                      {line.sku}
                      {line.barcode !== line.sku ? ` · ${line.barcode}` : ""}
                    </p>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    step={1}
                    value={line.qty}
                    onChange={(event) =>
                      updateLine(line.key, {
                        qty: Math.max(
                          0,
                          Math.min(200, Number(event.target.value) || 0),
                        ),
                      })
                    }
                    aria-label={`Label count for ${line.productName}`}
                    className={`${inputClass} h-8 text-right tabular-nums`}
                  />
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={line.price ?? ""}
                    placeholder="Price"
                    onChange={(event) =>
                      updateLine(line.key, {
                        price:
                          event.target.value === ""
                            ? null
                            : Number(event.target.value),
                      })
                    }
                    aria-label={`Price for ${line.productName}`}
                    className={`${inputClass} h-8 text-right tabular-nums`}
                  />
                  <input
                    type="text"
                    value={line.batchNo}
                    placeholder="Batch"
                    onChange={(event) =>
                      updateLine(line.key, { batchNo: event.target.value })
                    }
                    aria-label={`Batch for ${line.productName}`}
                    className={`${inputClass} h-8 font-mono text-[12px]`}
                  />
                  <button
                    type="button"
                    onClick={() => removeLine(line.key)}
                    aria-label={`Remove ${line.productName}`}
                    className="text-muted-foreground hover:text-danger inline-flex h-8 w-8 items-center justify-center rounded"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Label format" />
          <div className="space-y-4 px-4 py-4 sm:px-5">
            <div className="space-y-1.5">
              <label
                htmlFor="label-format"
                className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
              >
                Paper / roll size
              </label>
              <select
                id="label-format"
                value={format}
                onChange={(event) =>
                  setFormat(event.target.value as LabelFormat)
                }
                className={selectClass}
              >
                {LABEL_FORMATS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-[12.5px]">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(event) => setShowPrice(event.target.checked)}
                className="accent-accent h-4 w-4 rounded"
              />
              Show selling price
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-[12.5px]">
              <input
                type="checkbox"
                checked={showBatch}
                onChange={(event) => setShowBatch(event.target.checked)}
                className="accent-accent h-4 w-4 rounded"
              />
              Show batch &amp; expiry
            </label>

            <button
              type="button"
              disabled={expandedLabels.length === 0}
              onClick={() => window.print()}
              className={`${primaryButtonClass} w-full gap-1.5`}
            >
              <Printer className="size-4" aria-hidden />
              Print {expandedLabels.length} label
              {expandedLabels.length === 1 ? "" : "s"}
            </button>
          </div>
        </Panel>
      </div>

      {expandedLabels.length > 0 ? (
        <div
          className={
            isThermal
              ? "flex flex-wrap gap-2 print:block"
              : format === "a4-40"
                ? "grid grid-cols-2 gap-1.5 sm:grid-cols-4 print:grid-cols-4 print:gap-1"
                : "grid grid-cols-2 gap-2 sm:grid-cols-3 print:grid-cols-3 print:gap-2"
          }
        >
          {expandedLabels.map(({ key, line }) => (
            <div
              key={key}
              className={`flex flex-col justify-between rounded border border-black/25 bg-white p-1.5 text-black print:rounded-none print:border-0 ${
                isThermal
                  ? format === "38x25"
                    ? "thermal-label h-[22mm] w-[35mm]"
                    : "thermal-label h-[22mm] w-[47mm]"
                  : format === "a4-40"
                    ? "h-[26mm]"
                    : "h-[33mm]"
              }`}
            >
              <div className="min-w-0">
                <p className="truncate text-[8.5px] leading-tight font-semibold">
                  {line.productName}
                </p>
                {showBatch && (line.batchNo || line.expiryDate) ? (
                  <p className="truncate text-[7.5px] text-black/75">
                    {line.batchNo ? `B:${line.batchNo}` : ""}
                    {line.batchNo && line.expiryDate ? " · " : ""}
                    {line.expiryDate
                      ? `Exp ${formatDate(line.expiryDate)}`
                      : ""}
                  </p>
                ) : null}
              </div>

              <div className="my-0.5 overflow-hidden">
                <BarcodeGraphic value={line.barcode || line.sku} />
              </div>

              <div className="flex items-center justify-between gap-1 text-[8px]">
                <span className="truncate font-mono">{line.sku}</span>
                {showPrice && line.price != null ? (
                  <span className="shrink-0 font-bold tabular-nums">
                    {formatMoney(line.price)}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
