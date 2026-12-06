"use client";

import { useState, useTransition } from "react";
import * as XLSX from "xlsx";
import { importRowSchema } from "@/modules/catalog/schemas";
import { importCatalogAction } from "@/modules/catalog/actions";
import type { ImportResult } from "@/modules/catalog/server";
import { firstIssue } from "@/lib/validation/common";
import { buttonClass } from "@/components/shared/form";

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
  barcode: "barcode",
  batch_no: "batchNo",
  batch: "batchNo",
  expiry_date: "expiryDate",
  expiry: "expiryDate",
};

export function CatalogImport() {
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [fileError, setFileError] = useState<string>();
  const [results, setResults] = useState<ImportResult[]>();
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

      const seenSku = new Set<string>();
      const seenBarcode = new Set<string>();

      setRows(
        rawRows.map((raw, index) => {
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
        }),
      );
    } catch {
      setFileError("Could not read that file. Upload a CSV or XLSX file.");
    }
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
          variant_name, shade, size, mrp, barcode, batch_no, expiry_date
          (YYYY-MM-DD). Existing products are matched by exact product name;
          existing SKUs and barcodes are rejected.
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
      </div>

      {fileError ? (
        <p role="alert" className="text-danger text-sm">
          {fileError}
        </p>
      ) : null}

      {rows.length > 0 ? (
        <>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">Row</th>
                  <th className="px-4 py-2 font-medium">Product</th>
                  <th className="px-4 py-2 font-medium">SKU</th>
                  <th className="px-4 py-2 font-medium">Variant</th>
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
                    <td className="px-4 py-2.5">{row.variantName || "—"}</td>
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
