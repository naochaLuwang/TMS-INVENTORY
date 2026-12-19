"use client";

import { useActionState, useState, useTransition } from "react";
import {
  requestTransferAction,
  searchAvailabilityAction,
  type FormState,
} from "@/modules/transfers/actions";
import type {
  NetworkAvailabilityRow,
  NetworkLocation,
} from "@/modules/transfers/server";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  secondaryButtonSmClass,
  selectClass,
} from "@/components/shared/form";

type Line = {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  available: number;
  qty: number;
};

const initialState: FormState = {};

export function RequestForm({
  sources,
  destinations,
}: {
  sources: NetworkLocation[];
  destinations: NetworkLocation[];
}) {
  const [state, action, pending] = useActionState(
    requestTransferAction,
    initialState,
  );
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? "");
  const [destinationId, setDestinationId] = useState(destinations[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<NetworkAvailabilityRow[]>([]);
  const [searching, startSearch] = useTransition();
  const [searchError, setSearchError] = useState<string>();
  const [searched, setSearched] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);

  const sameLocation = sourceId !== "" && sourceId === destinationId;

  function changeSource(id: string) {
    setSourceId(id);
    setRows([]);
    setLines([]);
    setSearched(false);
    setSearchError(undefined);
  }

  function runSearch() {
    if (!sourceId) return;
    setSearchError(undefined);
    startSearch(async () => {
      const result = await searchAvailabilityAction({
        sourceLocationId: sourceId,
        query,
      });
      setRows(result.rows);
      setSearchError(result.error);
      setSearched(true);
    });
  }

  function addLine(row: NetworkAvailabilityRow) {
    if (lines.some((line) => line.variantId === row.variantId)) return;
    setLines((current) => [
      ...current,
      {
        variantId: row.variantId,
        sku: row.sku,
        productName: row.productName,
        variantName: row.variantName,
        available: row.available,
        qty: 1,
      },
    ]);
  }

  function changeQty(variantId: string, value: number) {
    setLines((current) =>
      current.map((line) =>
        line.variantId === variantId
          ? { ...line, qty: Number.isFinite(value) ? value : 1 }
          : line,
      ),
    );
  }

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Request from" htmlFor="sourceLocationId">
          <select
            id="sourceLocationId"
            name="sourceLocationId"
            required
            className={selectClass}
            value={sourceId}
            onChange={(event) => changeSource(event.target.value)}
          >
            {sources.map((location) => (
              <option key={location.id} value={location.id}>
                {location.code} · {location.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Deliver to" htmlFor="destinationLocationId">
          <select
            id="destinationLocationId"
            name="destinationLocationId"
            required
            className={selectClass}
            value={destinationId}
            onChange={(event) => setDestinationId(event.target.value)}
          >
            {destinations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.code} · {location.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {sameLocation ? (
        <p role="alert" className="text-danger text-[12.5px]">
          Choose a source different from the destination.
        </p>
      ) : null}

      <Field label="Reason" htmlFor="reason">
        <input
          id="reason"
          name="reason"
          required
          minLength={3}
          maxLength={300}
          placeholder="Why this stock is needed"
          className={inputClass}
        />
      </Field>

      <div className="space-y-2">
        <p className="text-[13px] font-medium">Find stock at the source</p>
        <div className="flex gap-2">
          <input
            name="query"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                runSearch();
              }
            }}
            placeholder="SKU, product or shade"
            className={inputClass}
            aria-label="Search stock at the source"
          />
          <button
            type="button"
            onClick={runSearch}
            disabled={searching || !sourceId}
            className={secondaryButtonSmClass}
          >
            {searching ? "Searching…" : "Search"}
          </button>
        </div>

        {searchError ? (
          <p role="alert" className="text-danger text-[12.5px]">
            {searchError}
          </p>
        ) : null}

        {searched && rows.length === 0 && !searchError ? (
          <p className="text-muted-foreground text-[12.5px]">
            Nothing sellable matches at this source.
          </p>
        ) : null}

        {rows.length > 0 ? (
          <ul
            className="divide-border border-border divide-y rounded-md border"
            aria-label="Available stock"
          >
            {rows.map((row) => {
              const added = lines.some(
                (line) => line.variantId === row.variantId,
              );
              return (
                <li
                  key={row.variantId}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[12.5px]"
                >
                  <span className="font-mono text-[12px]">{row.sku}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {row.productName}
                    <span className="text-muted-foreground">
                      {row.variantName ? ` · ${row.variantName}` : ""}
                    </span>
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {row.available} available
                  </span>
                  <button
                    type="button"
                    onClick={() => addLine(row)}
                    disabled={added}
                    className={secondaryButtonSmClass}
                  >
                    {added ? "Added" : "Add"}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>

      <div className="space-y-2">
        <p className="text-[13px] font-medium">Requested lines</p>
        {lines.length === 0 ? (
          <p className="text-muted-foreground text-[12.5px]">
            Search the source and add at least one product.
          </p>
        ) : (
          <ul className="divide-border border-border divide-y rounded-md border">
            {lines.map((line) => (
              <li
                key={line.variantId}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-[12.5px]"
              >
                <span className="font-mono text-[12px]">{line.sku}</span>
                <span className="min-w-0 flex-1 truncate">
                  {line.productName}
                  <span className="text-muted-foreground">
                    {line.variantName ? ` · ${line.variantName}` : ""}
                  </span>
                </span>
                <label className="flex items-center gap-2">
                  <span className="sr-only">Quantity for {line.sku}</span>
                  <input
                    type="number"
                    min={1}
                    max={line.available}
                    required
                    value={line.qty}
                    onChange={(event) =>
                      changeQty(line.variantId, Number(event.target.value))
                    }
                    className={`${inputClass} h-8 w-20 tabular-nums`}
                  />
                  <span className="text-muted-foreground">
                    of {line.available}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setLines((current) =>
                      current.filter(
                        (item) => item.variantId !== line.variantId,
                      ),
                    )
                  }
                  className={secondaryButtonSmClass}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(
          lines.map((line) => ({
            variantId: line.variantId,
            qty: line.qty,
          })),
        )}
      />

      <FormError error={state.error} correlationId={state.correlationId} />

      <button
        type="submit"
        disabled={pending || sameLocation || lines.length === 0}
        className={buttonClass}
      >
        {pending ? "Submitting…" : "Submit request"}
      </button>
    </form>
  );
}
