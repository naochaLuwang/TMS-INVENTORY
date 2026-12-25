"use client";

import { useActionState, useMemo, useState } from "react";
import {
  createTransferAction,
  requestTransferAction,
  type FormState,
} from "@/modules/transfers/actions";
import type {
  BranchStockLocation,
  BranchStockMatrixRow,
} from "@/modules/transfers/server";
import {
  FormError,
  inputClass,
  primaryButtonClass,
  selectClass,
} from "@/components/shared/form";
import { EmptyState } from "@/components/ui/empty-state";

const initialState: FormState = {};

function RebalanceRowAction({
  row,
  locations,
  mode,
}: {
  row: BranchStockMatrixRow;
  locations: BranchStockLocation[];
  mode: "request" | "create";
}) {
  const [sourceId, setSourceId] = useState(
    row.suggestedSourceId ?? locations[0]?.id ?? "",
  );
  const [destId, setDestId] = useState(
    row.suggestedDestinationId ??
      locations.find((l) => l.id !== row.suggestedSourceId)?.id ??
      "",
  );
  const [qty, setQty] = useState(row.suggestedQty);

  const actionFn =
    mode === "create" ? createTransferAction : requestTransferAction;
  const [state, action, pending] = useActionState(actionFn, initialState);

  const maxAvail = row.byLocation[sourceId] ?? 0;
  const valid =
    sourceId && destId && sourceId !== destId && qty >= 1 && qty <= maxAvail;

  const linesJson = useMemo(
    () => JSON.stringify([{ variantId: row.variantId, qty }]),
    [row.variantId, qty],
  );

  return (
    <form action={action} className="space-y-1.5">
      <input type="hidden" name="sourceLocationId" value={sourceId} />
      <input type="hidden" name="destinationLocationId" value={destId} />
      <input
        type="hidden"
        name="notes"
        value={`Rebalance ${row.sku} (${qty} units)`}
      />
      <input type="hidden" name="lines" value={linesJson} />

      <div className="flex flex-wrap items-center gap-1.5">
        <select
          aria-label="From location"
          value={sourceId}
          onChange={(e) => setSourceId(e.target.value)}
          className={`${selectClass} h-8 w-24 text-[12px]`}
        >
          {locations.map((loc) => (
            <option key={loc.id} value={loc.id}>
              {loc.code} ({row.byLocation[loc.id] ?? 0})
            </option>
          ))}
        </select>
        <span className="text-muted-foreground text-[12px]">→</span>
        <select
          aria-label="To location"
          value={destId}
          onChange={(e) => setDestId(e.target.value)}
          className={`${selectClass} h-8 w-24 text-[12px]`}
        >
          {locations.map((loc) => (
            <option key={loc.id} value={loc.id}>
              {loc.code} ({row.byLocation[loc.id] ?? 0})
            </option>
          ))}
        </select>
        <input
          type="number"
          min={1}
          max={Math.max(1, maxAvail)}
          value={qty}
          onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
          aria-label="Quantity"
          className={`${inputClass} h-8 w-16 text-right text-[12px] tabular-nums`}
        />
        <button
          type="submit"
          disabled={pending || !valid}
          className={`${primaryButtonClass} h-8 px-2.5 text-[12px]`}
        >
          {pending ? "Creating…" : mode === "create" ? "Transfer" : "Request"}
        </button>
      </div>
      <FormError error={state.error} correlationId={state.correlationId} />
    </form>
  );
}

export function RebalanceTable({
  locations,
  rows,
  mode,
}: {
  locations: BranchStockLocation[];
  rows: BranchStockMatrixRow[];
  mode: "request" | "create";
}) {
  const [query, setQuery] = useState("");
  const [onlyImbalanced, setOnlyImbalanced] = useState(true);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyImbalanced && !r.imbalanced) return false;
      if (!q) return true;
      return (
        r.productName.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        (r.brand?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [onlyImbalanced, query, rows]);

  if (locations.length < 2) {
    return (
      <EmptyState
        title="Need at least two locations"
        description="Add a second branch or warehouse to compare stock and rebalance."
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by product, SKU, or brand…"
          className={`${inputClass} sm:max-w-xs`}
        />
        <label className="flex items-center gap-2 text-[12.5px]">
          <input
            type="checkbox"
            checked={onlyImbalanced}
            onChange={(e) => setOnlyImbalanced(e.target.checked)}
            className="border-border accent-accent size-4 rounded"
          />
          <span>Imbalanced only (≥4 at one, ≤1 at another)</span>
        </label>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching SKUs"
          description={
            onlyImbalanced
              ? "No stock imbalances detected right now. Uncheck 'Imbalanced only' to browse all SKUs."
              : "No active sellable stock found across branches."
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead className="border-border bg-surface-muted/60 text-muted-foreground border-b text-[11px] uppercase">
              <tr>
                <th className="px-4 py-2.5 font-medium sm:px-5">Product</th>
                {locations.map((loc) => (
                  <th
                    key={loc.id}
                    className="px-3 py-2.5 text-right font-medium"
                  >
                    {loc.code}
                  </th>
                ))}
                <th className="px-4 py-2.5 font-medium sm:px-5">
                  One-click rebalance
                </th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {filtered.slice(0, 100).map((row) => (
                <tr key={row.variantId} className="hover:bg-surface-muted/30">
                  <td className="px-4 py-2.5 sm:px-5">
                    <p className="font-medium">{row.productName}</p>
                    <p className="text-muted-foreground font-mono text-[11px]">
                      {row.sku}
                      {row.brand ? ` · ${row.brand}` : ""}
                    </p>
                  </td>
                  {locations.map((loc) => {
                    const qty = row.byLocation[loc.id] ?? 0;
                    const isLow = qty <= 1;
                    const isHigh = qty >= 4;
                    return (
                      <td
                        key={loc.id}
                        className={`px-3 py-2.5 text-right font-medium tabular-nums ${
                          isLow
                            ? "text-danger"
                            : isHigh
                              ? "text-success"
                              : "text-foreground"
                        }`}
                      >
                        {qty}
                      </td>
                    );
                  })}
                  <td className="px-4 py-2.5 sm:px-5">
                    <RebalanceRowAction
                      row={row}
                      locations={locations}
                      mode={mode}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
