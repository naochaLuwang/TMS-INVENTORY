"use client";

import { useState, useTransition } from "react";
import * as XLSX from "xlsx";
import { Download, Plus, Trash2 } from "lucide-react";
import { importRowSchema } from "@/modules/catalog/schemas";
import { importCatalogAction } from "@/modules/catalog/actions";
import type { ImportResult } from "@/modules/catalog/server";
import { firstIssue } from "@/lib/validation/common";
import {
  buttonClass,
  inputClass,
  secondaryButtonSmClass,
} from "@/components/shared/form";

type PreviewRow = {
  rowNumber: number;
  productName: string;
  sku: string;
  variantName: string;
  batchNo: string;
  error?: string;
  payload?: Record<string, unknown>;
};

const headerMap: Record<string, string> = {
  product_name: "productName",
  product: "productName",
  brand_name: "brandName",
  brand: "brandName",
  track_batches: "trackBatches",
  track_expiry: "trackExpiry",
  sku: "sku",
  variant_name: "variantName",
  variant: "variantName",
  shade: "shade",
  size: "size",
  mrp: "mrp",
  selling_price: "sellingPrice",
  sellingprice: "sellingPrice",
  barcode: "barcode",
  batch_no: "batchNo",
  batch: "batchNo",
  expiry_date: "expiryDate",
  expiry: "expiryDate",
};

const TEMPLATE_COLUMNS = [
  { key: "product_name", label: "Product name", type: "text" },
  { key: "brand_name", label: "Brand name", type: "text" },
  { key: "track_batches", label: "Track batches", type: "text" },
  { key: "track_expiry", label: "Track expiry", type: "text" },
  { key: "sku", label: "SKU", type: "text" },
  { key: "variant_name", label: "Variant name", type: "text" },
  { key: "shade", label: "Shade", type: "text" },
  { key: "size", label: "Size", type: "text" },
  { key: "mrp", label: "MRP", type: "number" },
  { key: "selling_price", label: "Selling price", type: "number" },
  { key: "barcode", label: "Barcode", type: "text" },
  { key: "batch_no", label: "Batch no.", type: "text" },
  { key: "expiry_date", label: "Expiry date", type: "date" },
] as const;

const EXAMPLE_ROWS: Record<string, string>[] = [
  {
    product_name: "Rose Lip Balm",
    brand_name: "The Makeup Store",
    track_batches: "yes",
    track_expiry: "yes",
    sku: "TMS-LIP-001",
    variant_name: "Rose Lip Balm",
    shade: "Rose",
    size: "4 g",
    mrp: "499",
    selling_price: "449",
    barcode: "890000000001",
    batch_no: "B-2401",
    expiry_date: "2027-12-31",
  },
  {
    product_name: "Matte Foundation",
    brand_name: "The Makeup Store",
    track_batches: "yes",
    track_expiry: "yes",
    sku: "TMS-FDN-002",
    variant_name: "Matte Foundation",
    shade: "Medium",
    size: "30 ml",
    mrp: "1299",
    selling_price: "1099",
    barcode: "890000000002",
    batch_no: "F-2402",
    expiry_date: "2028-06-30",
  },
  {
    product_name: "Makeup Sponge",
    brand_name: "The Makeup Store",
    track_batches: "no",
    track_expiry: "no",
    sku: "TMS-SPG-003",
    variant_name: "Makeup Sponge",
    shade: "",
    size: "1 pc",
    mrp: "199",
    selling_price: "149",
    barcode: "890000000003",
    batch_no: "",
    expiry_date: "",
  },
];

function emptyDraftRow(): Record<string, string> {
  return Object.fromEntries(TEMPLATE_COLUMNS.map((column) => [column.key, ""]));
}

function toPreviewRows(rawRows: Record<string, unknown>[]): PreviewRow[] {
  const seenSku = new Set<string>();
  const seenBarcode = new Set<string>();

  return rawRows.map((raw, index) => {
    const mapped: Record<string, unknown> = {};
    for (const [header, value] of Object.entries(raw)) {
      const key =
        headerMap[
          header
            .trim()
            .toLowerCase()
            .replace(/[\s-]+/g, "_")
        ];
      if (!key) continue;
      if (value instanceof Date) {
        mapped[key] =
          `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
      } else if (key === "expiryDate" && typeof value === "number") {
        const date = XLSX.SSF.parse_date_code(value);
        mapped[key] = date
          ? `${date.y}-${String(date.m).padStart(2, "0")}-${String(date.d).padStart(2, "0")}`
          : value;
      } else {
        mapped[key] = value;
      }
    }
    mapped.rowNumber = index + 2;

    const parsed = importRowSchema.safeParse(mapped);
    let error: string | undefined;
    if (!parsed.success) {
      error = firstIssue(parsed.error);
    } else {
      if (seenSku.has(parsed.data.sku)) error = "Duplicate SKU in file.";
      if (parsed.data.barcode && seenBarcode.has(parsed.data.barcode)) {
        error = "Duplicate barcode in file.";
      }
      seenSku.add(parsed.data.sku);
      if (parsed.data.barcode) seenBarcode.add(parsed.data.barcode);
    }

    return {
      rowNumber: index + 2,
      productName: String(mapped.productName ?? ""),
      sku: String(mapped.sku ?? ""),
      variantName: String(mapped.variantName ?? ""),
      batchNo: String(mapped.batchNo ?? ""),
      error,
      payload: error ? undefined : mapped,
    };
  });
}

export function CatalogImport() {
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [fileError, setFileError] = useState<string>();
  const [results, setResults] = useState<ImportResult[]>();
  const [draftRows, setDraftRows] = useState<Record<string, string>[]>(() =>
    EXAMPLE_ROWS.map((row) => ({ ...row })),
  );
  const [pending, startTransition] = useTransition();

  async function handleFile(file: File) {
    setRows([]);
    setResults(undefined);
    setFileError(undefined);

    try {
      const workbook = XLSX.read(await file.arrayBuffer(), {
        cellDates: true,
      });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
        raw: true,
      });

      if (rawRows.length === 0) {
        setFileError("No data rows found. The first row must be headers.");
        return;
      }
      if (rawRows.length > 200) {
        setFileError("Import is limited to 200 rows at a time.");
        return;
      }

      setRows(toPreviewRows(rawRows));
    } catch {
      setFileError("Could not read that file. Upload a CSV or XLSX file.");
    }
  }

  function downloadCsv() {
    const headers = TEMPLATE_COLUMNS.map((column) => column.key);
    const escape = (value: string) =>
      /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
    const csv = [
      headers.join(","),
      ...EXAMPLE_ROWS.map((row) =>
        headers.map((key) => escape(row[key] ?? "")).join(","),
      ),
    ].join("\n");
    const url = URL.createObjectURL(
      new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "catalogue-import-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function downloadXlsx() {
    const sheet = XLSX.utils.json_to_sheet(EXAMPLE_ROWS, {
      header: TEMPLATE_COLUMNS.map((column) => column.key),
    });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Catalogue");
    XLSX.writeFile(workbook, "catalogue-import-template.xlsx");
  }

  function updateDraft(rowIndex: number, key: string, value: string) {
    setDraftRows((current) =>
      current.map((row, index) =>
        index === rowIndex ? { ...row, [key]: value } : row,
      ),
    );
  }

  function previewDraft() {
    if (draftRows.length > 200) {
      setFileError("Import is limited to 200 rows at a time.");
      return;
    }
    setFileError(undefined);
    setResults(undefined);
    setRows(toPreviewRows(draftRows));
  }

  const ready = rows.filter((row) => row.payload);
  const created =
    results?.filter((result) => result.status === "created") ?? [];
  const failed = results?.filter((result) => result.status === "failed") ?? [];

  return (
    <div className="space-y-5">
      <div className="space-y-2 text-sm">
        <p className="text-muted-foreground">
          Upload a CSV or XLSX file. The first row must be headers. Supported
          columns: product_name, brand_name, track_batches, track_expiry, sku,
          shade, size, mrp, selling_price, barcode, batch_no, expiry_date
          (YYYY-MM-DD). Each row creates its own product; existing product
          names, SKUs and barcodes are rejected.
        </p>
        <input
          type="file"
          accept=".csv,.xlsx,.xls"
          aria-label="Catalogue file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void handleFile(file);
          }}
          className="block text-sm"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadCsv}
            className={secondaryButtonSmClass}
          >
            <Download className="size-3.5" aria-hidden />
            Download CSV example
          </button>
          <button
            type="button"
            onClick={downloadXlsx}
            className={secondaryButtonSmClass}
          >
            <Download className="size-3.5" aria-hidden />
            Download XLSX example
          </button>
        </div>
      </div>

      {fileError ? (
        <p role="alert" className="text-danger text-sm">
          {fileError}
        </p>
      ) : null}

      <section className="border-border rounded-md border">
        <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            <p className="text-[13px] font-medium">Interactive sheet</p>
            <p className="text-muted-foreground mt-0.5 text-[12px]">
              Edit these example rows, add more, then preview them below.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                setDraftRows((current) => [...current, emptyDraftRow()])
              }
              className={secondaryButtonSmClass}
            >
              <Plus className="size-3.5" aria-hidden />
              Add row
            </button>
            <button
              type="button"
              onClick={() =>
                setDraftRows(EXAMPLE_ROWS.map((row) => ({ ...row })))
              }
              className={secondaryButtonSmClass}
            >
              Reset example
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-border border-b">
                <th className="text-muted-foreground px-2 py-1.5 text-left text-[10px] font-medium tracking-[0.08em] uppercase">
                  #
                </th>
                {TEMPLATE_COLUMNS.map((column) => (
                  <th
                    key={column.key}
                    className="text-muted-foreground min-w-28 px-2 py-1.5 text-left text-[10px] font-medium tracking-[0.08em] uppercase"
                  >
                    {column.label}
                  </th>
                ))}
                <th className="w-9" />
              </tr>
            </thead>
            <tbody>
              {draftRows.map((row, rowIndex) => (
                <tr
                  key={rowIndex}
                  className="border-border border-b last:border-0"
                >
                  <td className="text-muted-foreground px-2 py-1.5 tabular-nums">
                    {rowIndex + 1}
                  </td>
                  {TEMPLATE_COLUMNS.map((column) => (
                    <td key={column.key} className="px-2 py-1.5">
                      <input
                        type={column.type === "text" ? "text" : column.type}
                        value={row[column.key] ?? ""}
                        onChange={(event) =>
                          updateDraft(rowIndex, column.key, event.target.value)
                        }
                        aria-label={`${column.label}, row ${rowIndex + 1}`}
                        placeholder={
                          column.key === "track_batches" ||
                          column.key === "track_expiry"
                            ? "yes / no"
                            : undefined
                        }
                        className={`${inputClass} h-8 min-w-24`}
                      />
                    </td>
                  ))}
                  <td className="px-2 py-1.5">
                    <button
                      type="button"
                      aria-label={`Remove row ${rowIndex + 1}`}
                      onClick={() =>
                        setDraftRows((current) =>
                          current.filter((_, index) => index !== rowIndex),
                        )
                      }
                      className="text-muted-foreground hover:text-danger rounded p-1"
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-border flex items-center justify-between gap-2 border-t px-4 py-2.5">
          <p className="text-muted-foreground text-[11.5px]">
            {draftRows.length} row{draftRows.length === 1 ? "" : "s"}
          </p>
          <button
            type="button"
            onClick={previewDraft}
            disabled={draftRows.length === 0}
            className={secondaryButtonSmClass}
          >
            Preview rows
          </button>
        </div>
      </section>

      {rows.length > 0 ? (
        <>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">Row</th>
                  <th className="px-4 py-2 font-medium">Product</th>
                  <th className="px-4 py-2 font-medium">SKU</th>
                  <th className="px-4 py-2 font-medium">Batch</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className="border-border border-b last:border-0"
                  >
                    <td className="px-4 py-2.5 tabular-nums">
                      {row.rowNumber}
                    </td>
                    <td className="px-4 py-2.5">{row.productName || "—"}</td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {row.sku || "—"}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {row.batchNo || "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {row.error ? (
                        <span className="text-danger">{row.error}</span>
                      ) : (
                        <span className="text-success">Ready</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            disabled={pending || ready.length === 0}
            onClick={() => {
              startTransition(async () => {
                const response = await importCatalogAction(
                  ready.map((row) => row.payload as Record<string, unknown>),
                );
                setResults(response);
              });
            }}
            className={buttonClass}
          >
            {pending ? "Importing..." : `Import ${ready.length} row(s)`}
          </button>
        </>
      ) : null}

      {results ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">
            Imported {created.length} row(s)
            {failed.length > 0 ? `, ${failed.length} failed` : ""}.
          </p>
          {failed.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {failed.map((result, index) => (
                <li key={`${result.rowNumber}-${index}`}>
                  Row {result.rowNumber}
                  {result.sku ? ` (${result.sku})` : ""}: {result.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
