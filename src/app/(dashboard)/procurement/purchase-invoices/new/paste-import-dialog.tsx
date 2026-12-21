"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import type { VariantOption } from "@/modules/procurement/server";
import {
  parseInvoicePaste,
  variantDisplayName,
  type ParsedPasteRow,
} from "@/modules/procurement/invoice-utils";
import { formatMoney } from "@/lib/format";
import {
  primaryButtonClass,
  secondaryButtonClass,
  textareaClass,
} from "@/components/shared/form";

export function PasteImportDialog({
  open,
  variants,
  onClose,
  onImport,
}: {
  open: boolean;
  variants: VariantOption[];
  onClose: () => void;
  onImport: (rows: ParsedPasteRow[]) => void;
}) {
  const [text, setText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    textareaRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const parsed = useMemo(
    () => (text.trim() ? parseInvoicePaste(text, variants) : null),
    [text, variants],
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="paste-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="bg-surface border-border shadow-raised flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border">
        <div className="border-border flex items-start justify-between gap-3 border-b px-5 py-3.5">
          <div>
            <h2
              id="paste-dialog-title"
              className="text-[14px] font-semibold tracking-tight"
            >
              Paste rows from Excel or CSV
            </h2>
            <p className="text-muted-foreground mt-0.5 text-[12px]">
              Paste tab- or comma-separated columns:{" "}
              <span className="font-mono text-[11.5px]">
                SKU/Barcode | Qty | Cost | Batch | Expiry | Damaged | Mfg
              </span>
              . Headers are detected automatically; dates accept{" "}
              <span className="font-mono">YYYY-MM-DD</span> or{" "}
              <span className="font-mono">DD/MM/YYYY</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close paste dialog"
            className="text-muted-foreground hover:text-foreground rounded p-1"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={7}
            placeholder={`SKU\tQty\tCost\tBatch\tExpiry\nMUS-001\t12\t195.50\tLOT-9\t31/12/2028\n8901234567890\t6\t120\t\t`}
            className={`${textareaClass} font-mono text-[12px]`}
          />

          {parsed ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-[12px]">
                <span className="border-success/30 bg-success-soft text-success rounded-md border px-2 py-0.5 font-medium tabular-nums">
                  {parsed.matched.length} matched
                </span>
                {parsed.issues.length > 0 ? (
                  <span className="border-warning/30 bg-warning-soft text-warning rounded-md border px-2 py-0.5 font-medium tabular-nums">
                    {parsed.issues.length} skipped
                  </span>
                ) : null}
              </div>

              {parsed.matched.length > 0 ? (
                <div className="border-border max-h-48 overflow-auto rounded-md border">
                  <table className="w-full border-collapse text-[12px]">
                    <thead className="bg-surface-muted sticky top-0">
                      <tr className="border-border border-b text-left text-[10.5px] font-medium tracking-[0.06em] uppercase">
                        <th className="text-muted-foreground px-2.5 py-1.5">
                          Product
                        </th>
                        <th className="text-muted-foreground px-2 py-1.5 text-right">
                          Qty
                        </th>
                        <th className="text-muted-foreground px-2 py-1.5 text-right">
                          Cost
                        </th>
                        <th className="text-muted-foreground px-2 py-1.5">
                          Batch / Exp
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsed.matched.map((row) => (
                        <tr
                          key={`${row.rowNumber}-${row.variant.id}`}
                          className="border-border border-b last:border-b-0"
                        >
                          <td className="px-2.5 py-1.5">
                            <span className="text-muted-foreground mr-1.5 font-mono text-[11px]">
                              {row.variant.sku}
                            </span>
                            {variantDisplayName(row.variant)}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {row.qty}
                            {row.damagedQty > 0 ? (
                              <span className="text-warning ml-1 text-[11px]">
                                ({row.damagedQty} dmg)
                              </span>
                            ) : null}
                          </td>
                          <td className="px-2 py-1.5 text-right tabular-nums">
                            {row.unitCost != null
                              ? formatMoney(row.unitCost)
                              : "—"}
                          </td>
                          <td className="text-muted-foreground px-2 py-1.5 font-mono text-[11px]">
                            {[row.batchNo, row.expiryDate]
                              .filter(Boolean)
                              .join(" · ") || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {parsed.issues.length > 0 ? (
                <div className="border-warning/30 bg-warning-soft rounded-md border p-3">
                  <p className="text-warning text-[12px] font-medium">
                    Rows that will not be imported
                  </p>
                  <ul className="mt-1.5 max-h-32 space-y-1 overflow-auto text-[11.5px]">
                    {parsed.issues.map((issue) => (
                      <li key={issue.rowNumber}>
                        <span className="font-mono font-medium">
                          Row {issue.rowNumber}:
                        </span>{" "}
                        {issue.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="border-border bg-surface-muted/50 flex items-center justify-end gap-2 border-t px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className={secondaryButtonClass}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!parsed || parsed.matched.length === 0}
            onClick={() => {
              if (!parsed || parsed.matched.length === 0) return;
              onImport(parsed.matched);
              setText("");
              onClose();
            }}
            className={primaryButtonClass}
          >
            Import {parsed?.matched.length ?? 0} row
            {parsed?.matched.length === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </div>
  );
}
