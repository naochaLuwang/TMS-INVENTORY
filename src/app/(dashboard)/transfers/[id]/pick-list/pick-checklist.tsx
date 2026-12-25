"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { formatDate } from "@/lib/format";
import { secondaryButtonClass } from "@/components/shared/form";

export type PickLineItem = {
  id: string;
  sku: string;
  productName: string;
  variantName: string;
  batchNo: string | null;
  expiryDate: string | null;
  requestedQty: number;
};

export function PickChecklist({ lines }: { lines: PickLineItem[] }) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const pickedCount = lines.filter((line) => checked[line.id]).length;

  function toggle(id: string) {
    setChecked((current) => ({ ...current, [id]: !current[id] }));
  }

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-[12.5px] tabular-nums">
          <strong className="text-foreground">{pickedCount}</strong> of{" "}
          {lines.length} line{lines.length === 1 ? "" : "s"} picked
        </p>
        <div className="flex items-center gap-2">
          {pickedCount > 0 ? (
            <button
              type="button"
              onClick={() => setChecked({})}
              className="text-muted-foreground hover:text-foreground text-[12px]"
            >
              Reset ticks
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => window.print()}
            className={`${secondaryButtonClass} gap-1.5`}
          >
            <Printer className="size-3.5" aria-hidden />
            Print pick list
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-border border-y">
              <th className="bg-surface-muted w-9 py-2 pl-2 text-center text-[10px] font-medium tracking-[0.08em] uppercase">
                Pick
              </th>
              <th className="text-muted-foreground bg-surface-muted py-2 text-left text-[10px] font-medium tracking-[0.08em] uppercase">
                Product
              </th>
              <th className="text-muted-foreground bg-surface-muted py-2 text-left text-[10px] font-medium tracking-[0.08em] uppercase">
                Batch
              </th>
              <th className="text-muted-foreground bg-surface-muted py-2 text-left text-[10px] font-medium tracking-[0.08em] uppercase">
                Expiry
              </th>
              <th className="text-muted-foreground bg-surface-muted py-2 pr-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                Qty
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              const isPicked = Boolean(checked[line.id]);
              return (
                <tr
                  key={line.id}
                  className={`border-border border-b ${
                    isPicked ? "bg-surface-muted/50 opacity-65" : ""
                  }`}
                >
                  <td className="py-2.5 pl-2 text-center">
                    <input
                      type="checkbox"
                      checked={isPicked}
                      onChange={() => toggle(line.id)}
                      aria-label={`Mark ${line.sku} picked`}
                      className="accent-accent h-4 w-4 rounded"
                    />
                  </td>
                  <td className="py-2.5 pr-2">
                    <p
                      className={
                        isPicked ? "font-medium line-through" : "font-medium"
                      }
                    >
                      {line.productName}
                      {line.variantName && line.variantName !== line.productName
                        ? ` · ${line.variantName}`
                        : ""}
                    </p>
                    <p className="text-muted-foreground font-mono text-[11px]">
                      {line.sku}
                    </p>
                  </td>
                  <td className="py-2.5 font-mono text-[12px]">
                    {line.batchNo ?? "FEFO"}
                  </td>
                  <td className="text-muted-foreground py-2.5 text-[12px]">
                    {line.expiryDate ? formatDate(line.expiryDate) : "—"}
                  </td>
                  <td className="py-2.5 pr-2 text-right font-semibold tabular-nums">
                    {line.requestedQty}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
