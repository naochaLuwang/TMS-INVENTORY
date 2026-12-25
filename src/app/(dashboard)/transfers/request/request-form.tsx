"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Minus, Plus, Trash2, X } from "lucide-react";
import {
  listRequestCandidatesAction,
  requestTransferAction,
  type FormState,
} from "@/modules/transfers/actions";
import type {
  NetworkLocation,
  TransferRequestCandidate,
  TransferRequestCandidatePage,
} from "@/modules/transfers/server";
import { Panel, PanelHeader } from "@/components/ui/panel";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  secondaryButtonSmClass,
  selectClass,
  textareaClass,
} from "@/components/shared/form";

type Line = {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  available: number;
  qty: number;
};

type CandidateScope = "out" | "all";

type PendingChange =
  | { kind: "source"; id: string; label: string }
  | { kind: "destination"; id: string; label: string };

const initialState: FormState = {};

function candidateKey(
  destinationId: string,
  scope: CandidateScope,
  query: string,
  page: number,
  reloadVersion: number,
) {
  return JSON.stringify([destinationId, scope, query, page, reloadVersion]);
}

function plural(count: number, singular: string, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function RequestForm({
  sources,
  destinations,
  initialCandidates,
}: {
  sources: NetworkLocation[];
  destinations: NetworkLocation[];
  initialCandidates: TransferRequestCandidatePage;
}) {
  const initialDestinationId = destinations[0]?.id ?? "";
  const [state, action, pending] = useActionState(
    requestTransferAction,
    initialState,
  );
  const [destinationId, setDestinationId] = useState(initialDestinationId);
  const [sourceId, setSourceId] = useState("");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<CandidateScope>("out");
  const [page, setPage] = useState(initialCandidates.page);
  const [rows, setRows] = useState(initialCandidates.rows);
  const [total, setTotal] = useState(initialCandidates.total);
  const [scopeTotals, setScopeTotals] = useState<
    Partial<Record<CandidateScope, number>>
  >({ out: initialCandidates.total });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [reloadVersion, setReloadVersion] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [pendingChange, setPendingChange] = useState<PendingChange | null>(
    null,
  );
  const lastLoadedKeyRef = useRef(
    candidateKey(initialDestinationId, "out", "", initialCandidates.page, 0),
  );

  const pageSize = initialCandidates.pageSize || 25;
  const destination = destinations.find(
    (location) => location.id === destinationId,
  );
  const destinationCode = destination?.code ?? "";
  const destinationLabel = destination
    ? `${destination.code} · ${destination.name}`
    : "";
  const source = sources.find((location) => location.id === sourceId);
  const sameLocation = sourceId !== "" && sourceId === destinationId;
  const totalUnits = lines.reduce((sum, line) => sum + line.qty, 0);

  useEffect(() => {
    const key = candidateKey(destinationId, scope, query, page, reloadVersion);
    if (lastLoadedKeyRef.current === key) return;
    lastLoadedKeyRef.current = key;

    let cancelled = false;
    setLoading(true);
    setError(undefined);
    const timer = window.setTimeout(
      async () => {
        try {
          const result = await listRequestCandidatesAction({
            destinationLocationId: destinationId,
            query,
            outOfStockOnly: scope === "out",
            page,
          });
          if (cancelled) return;
          if ("error" in result) {
            setRows([]);
            setTotal(0);
            setError(result.error);
          } else {
            setRows(result.rows);
            setTotal(result.total);
            setScopeTotals((current) => ({
              ...current,
              [scope]: result.total,
            }));
          }
        } catch {
          if (cancelled) return;
          setRows([]);
          setTotal(0);
          setError("Could not load products. Try again.");
        } finally {
          if (!cancelled) setLoading(false);
        }
      },
      query ? 250 : 0,
    );

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [destinationId, scope, query, page, reloadVersion]);

  useEffect(() => {
    if (!reviewOpen && !pendingChange) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (pendingChange) setPendingChange(null);
      else setReviewOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [reviewOpen, pendingChange]);

  function locationLabel(id: string) {
    const location = sources.find((item) => item.id === id);
    return location
      ? `${location.code} · ${location.name}`
      : "the new location";
  }

  function applySource(id: string) {
    setSourceId(id);
    setLines([]);
  }

  function applyDestination(nextId: string) {
    setDestinationId(nextId);
    setQuery("");
    setScope("out");
    setPage(1);
    setScopeTotals({});
    if (sourceId === nextId) {
      setSourceId("");
      setLines([]);
    }
  }

  function changeSource(id: string) {
    if (id === sourceId) return;
    if (lines.length > 0) {
      setPendingChange({ kind: "source", id, label: locationLabel(id) });
      return;
    }
    applySource(id);
  }

  function changeDestination(nextId: string) {
    if (nextId === destinationId) return;
    if (sourceId === nextId && lines.length > 0) {
      setPendingChange({
        kind: "destination",
        id: nextId,
        label: locationLabel(nextId),
      });
      return;
    }
    applyDestination(nextId);
  }

  function confirmPendingChange() {
    if (!pendingChange) return;
    if (pendingChange.kind === "source") applySource(pendingChange.id);
    else applyDestination(pendingChange.id);
    setPendingChange(null);
  }

  function changeQuery(value: string) {
    setQuery(value);
    setPage(1);
    setScopeTotals({});
  }

  function changeScope(nextScope: CandidateScope) {
    setScope(nextScope);
    setPage(1);
  }

  function addLine(row: TransferRequestCandidate) {
    const available =
      row.otherLocations.find((location) => location.locationId === sourceId)
        ?.available ?? 0;
    if (
      !sourceId ||
      available <= 0 ||
      lines.some((line) => line.variantId === row.variantId)
    ) {
      return;
    }
    setLines((current) => [
      ...current,
      {
        variantId: row.variantId,
        sku: row.sku,
        productName: row.productName,
        variantName: row.variantName,
        available,
        qty: 1,
      },
    ]);
  }

  function changeQty(variantId: string, value: number) {
    setLines((current) =>
      current.map((line) => {
        if (line.variantId !== variantId) return line;
        const next = Number.isFinite(value) ? Math.floor(value) : 1;
        return {
          ...line,
          qty: Math.min(line.available, Math.max(1, next)),
        };
      }),
    );
  }

  function removeLine(variantId: string) {
    setLines((current) =>
      current.filter((line) => line.variantId !== variantId),
    );
  }

  function emptyMessage() {
    const term = query.trim();
    if (term) {
      return scope === "out"
        ? `No out-of-stock products match "${term}".`
        : `No products match "${term}".`;
    }
    return scope === "out"
      ? "Nothing is out of stock at this location."
      : "No products found.";
  }

  function emptyAction() {
    if (scope === "out") {
      return (
        <button
          type="button"
          onClick={() => changeScope("all")}
          className={`${secondaryButtonSmClass} min-h-11 px-3 lg:min-h-0`}
        >
          Show all products
        </button>
      );
    }
    if (query.trim()) {
      return (
        <button
          type="button"
          onClick={() => changeQuery("")}
          className={`${secondaryButtonSmClass} min-h-11 px-3 lg:min-h-0`}
        >
          Clear search
        </button>
      );
    }
    return null;
  }

  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  const pendingMessage = pendingChange
    ? pendingChange.kind === "source"
      ? `Switching to ${pendingChange.label} clears ${plural(lines.length, "requested line")}.`
      : `${pendingChange.label} is also the selected source. Continuing clears ${plural(lines.length, "requested line")} and resets the source.`
    : "";

  return (
    <form action={action} className="pb-24 lg:pb-0">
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

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Panel>
            <PanelHeader
              title="Delivery"
              description="Choose where stock is going and which location should supply it."
            />
            <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <Field label="Deliver to" htmlFor="destinationLocationId">
                <select
                  id="destinationLocationId"
                  name="destinationLocationId"
                  required
                  className={`${selectClass} min-h-11 lg:min-h-0`}
                  value={destinationId}
                  onChange={(event) => changeDestination(event.target.value)}
                >
                  {destinations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.code} · {location.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Request from"
                htmlFor="sourceLocationId"
                hint="Or tap a source on any product."
              >
                <select
                  id="sourceLocationId"
                  name="sourceLocationId"
                  required
                  className={`${selectClass} min-h-11 lg:min-h-0`}
                  value={sourceId}
                  onChange={(event) => changeSource(event.target.value)}
                >
                  <option value="" disabled>
                    Choose a source
                  </option>
                  {sources.map((location) => (
                    <option
                      key={location.id}
                      value={location.id}
                      disabled={location.id === destinationId}
                    >
                      {location.code} · {location.name}
                    </option>
                  ))}
                </select>
              </Field>
              {sameLocation ? (
                <p
                  role="alert"
                  className="text-danger text-[12.5px] sm:col-span-2"
                >
                  Choose a source different from the destination.
                </p>
              ) : null}
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Products"
              description="Tap a source chip to choose where to request from, then add."
            />
            <div className="space-y-3 p-4 sm:p-5">
              <div className="relative">
                <input
                  name="query"
                  value={query}
                  onChange={(event) => changeQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.preventDefault();
                  }}
                  placeholder="Search SKU, product or shade"
                  aria-label="Search products"
                  autoComplete="off"
                  className={`${inputClass} min-h-11 pr-11 lg:min-h-0`}
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => changeQuery("")}
                    aria-label="Clear search"
                    className="text-muted-foreground hover:text-foreground absolute inset-y-0 right-0 grid w-11 place-items-center transition-colors"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                ) : null}
              </div>

              <div
                role="group"
                aria-label="Product scope"
                className="border-border flex w-full items-center gap-1 rounded-md border p-1 sm:inline-flex sm:w-auto"
              >
                <button
                  type="button"
                  aria-pressed={scope === "out"}
                  onClick={() => changeScope("out")}
                  className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors sm:flex-none lg:min-h-9 ${
                    scope === "out"
                      ? "bg-surface-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Out of stock here
                  {scopeTotals.out !== undefined ? (
                    <span className="text-[11px] tabular-nums opacity-60">
                      {scopeTotals.out}
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  aria-pressed={scope === "all"}
                  onClick={() => changeScope("all")}
                  className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors sm:flex-none lg:min-h-9 ${
                    scope === "all"
                      ? "bg-surface-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  All products
                  {scopeTotals.all !== undefined ? (
                    <span className="text-[11px] tabular-nums opacity-60">
                      {scopeTotals.all}
                    </span>
                  ) : null}
                </button>
              </div>

              {loading ? (
                <div role="status">
                  <div
                    aria-hidden="true"
                    className="divide-border border-border divide-y rounded-md border"
                  >
                    {[0, 1, 2].map((item) => (
                      <div
                        key={item}
                        className="flex animate-pulse items-center justify-between gap-3 px-3 py-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="bg-surface-muted h-3.5 w-40 max-w-full rounded sm:w-56" />
                          <div className="bg-surface-muted h-3 w-24 rounded" />
                        </div>
                        <div className="bg-surface-muted h-9 w-16 rounded" />
                      </div>
                    ))}
                  </div>
                  <span className="sr-only">Loading products…</span>
                </div>
              ) : error ? (
                <div
                  role="alert"
                  className="border-danger/25 bg-danger-soft flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                >
                  <p className="text-danger text-[12.5px]">{error}</p>
                  <button
                    type="button"
                    onClick={() => setReloadVersion((value) => value + 1)}
                    className={`${secondaryButtonSmClass} min-h-11 lg:min-h-0`}
                  >
                    Retry
                  </button>
                </div>
              ) : rows.length === 0 ? (
                <div className="border-border flex flex-col items-center gap-3 rounded-md border border-dashed px-3 py-7 text-center">
                  <p className="text-muted-foreground text-[12.5px]">
                    {emptyMessage()}
                  </p>
                  {emptyAction()}
                </div>
              ) : (
                <>
                  <ul
                    aria-label="Products"
                    className="divide-border border-border divide-y rounded-md border"
                  >
                    {rows.map((row) => {
                      const added = lines.some(
                        (line) => line.variantId === row.variantId,
                      );
                      const selectedAvailability =
                        row.otherLocations.find(
                          (location) => location.locationId === sourceId,
                        )?.available ?? 0;
                      return (
                        <li
                          key={row.variantId}
                          className="flex flex-col gap-2.5 px-3 py-3 sm:flex-row sm:items-center sm:gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-medium break-words">
                              {row.productName}
                            </p>
                            <p className="text-muted-foreground mt-0.5 text-[11.5px] break-words">
                              <span className="font-mono">{row.sku}</span>
                              {row.variantName ? ` · ${row.variantName}` : ""}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                            <span className="text-muted-foreground text-[11.5px] whitespace-nowrap tabular-nums">
                              At {destinationCode}:{" "}
                              <span
                                className={
                                  row.destinationAvailable > 0
                                    ? "text-foreground font-medium"
                                    : undefined
                                }
                              >
                                {row.destinationAvailable}
                              </span>
                            </span>
                            {row.otherLocations.length === 0 ? (
                              <span className="text-muted-foreground text-[11.5px]">
                                Not available elsewhere
                              </span>
                            ) : (
                              <>
                                <span className="text-muted-foreground text-[11.5px]">
                                  From
                                </span>
                                {row.otherLocations.map((location) => {
                                  const active =
                                    location.locationId === sourceId;
                                  return (
                                    <button
                                      key={location.locationId}
                                      type="button"
                                      aria-pressed={active}
                                      aria-label={`${location.locationCode} · ${location.locationName}: ${location.available} available`}
                                      onClick={() =>
                                        changeSource(location.locationId)
                                      }
                                      className={`inline-flex min-h-11 items-center gap-1 rounded-md border px-2.5 text-[12px] font-medium tabular-nums transition-colors lg:min-h-8 ${
                                        active
                                          ? "border-accent/50 bg-accent/10 text-foreground"
                                          : "border-border bg-surface text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                                      }`}
                                    >
                                      {location.locationCode}
                                      <span className="text-foreground/80">
                                        {location.available}
                                      </span>
                                    </button>
                                  );
                                })}
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => addLine(row)}
                              disabled={added || selectedAvailability <= 0}
                              aria-label={
                                added ? `${row.sku} added` : `Add ${row.sku}`
                              }
                              className={`${secondaryButtonSmClass} min-h-11 px-3 lg:min-h-0`}
                            >
                              {added ? "Added" : "Add"}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-muted-foreground text-[11.5px] tabular-nums">
                      Showing {start}–{end} of {total}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPage((value) => value - 1)}
                        disabled={page <= 1}
                        className={`${secondaryButtonSmClass} min-h-11 lg:min-h-0`}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        onClick={() => setPage((value) => value + 1)}
                        disabled={page * pageSize >= total}
                        className={`${secondaryButtonSmClass} min-h-11 lg:min-h-0`}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </Panel>
        </div>

        <aside
          role={reviewOpen ? "dialog" : undefined}
          aria-modal={reviewOpen ? "true" : undefined}
          aria-labelledby="request-summary-title"
          className={`border-border bg-surface lg:shadow-card flex-col overflow-hidden lg:sticky lg:inset-x-auto lg:top-20 lg:bottom-auto lg:flex lg:max-h-[calc(100vh-6rem)] lg:rounded-lg lg:border ${
            reviewOpen
              ? "fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] rounded-t-2xl border-t shadow-2xl"
              : "hidden"
          }`}
        >
          <div className="border-border flex shrink-0 items-start justify-between gap-3 border-b px-4 py-3">
            <div>
              <h2 id="request-summary-title" className="text-sm font-semibold">
                Request summary
              </h2>
              <p className="text-muted-foreground mt-0.5 text-[11.5px]">
                {plural(lines.length, "line")} · {plural(totalUnits, "unit")}
              </p>
            </div>
            <button
              type="button"
              autoFocus={reviewOpen}
              onClick={() => setReviewOpen(false)}
              aria-label="Close request summary"
              className="text-muted-foreground hover:text-foreground -mr-1 grid size-11 shrink-0 place-items-center rounded-full transition-colors lg:hidden"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            <dl className="bg-muted/20 border-border grid gap-2 rounded-md border p-3 text-[12.5px]">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground shrink-0">Deliver to</dt>
                <dd className="text-right font-medium">{destinationLabel}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground shrink-0">Request from</dt>
                <dd className="text-right font-medium">
                  {source ? (
                    `${source.code} · ${source.name}`
                  ) : (
                    <span className="text-muted-foreground font-normal">
                      Not selected
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            <section aria-labelledby="summary-lines">
              <h3 id="summary-lines" className="text-[12.5px] font-medium">
                Requested lines
              </h3>
              {lines.length === 0 ? (
                <p className="border-border text-muted-foreground mt-2 rounded-md border border-dashed px-3 py-4 text-center text-[12px]">
                  Add a product to start.
                </p>
              ) : (
                <ul
                  aria-label="Requested lines"
                  className="divide-border border-border mt-2 divide-y rounded-md border"
                >
                  {lines.map((line) => (
                    <li key={line.variantId} className="space-y-2 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-medium break-words">
                            {line.productName}
                          </p>
                          <p className="text-muted-foreground mt-0.5 text-[11px] break-words">
                            <span className="font-mono">{line.sku}</span>
                            {line.variantName ? ` · ${line.variantName}` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(line.variantId)}
                          aria-label={`Remove ${line.sku}`}
                          className="text-muted-foreground hover:text-danger -mt-1 -mr-1 grid size-11 shrink-0 place-items-center rounded-md transition-colors lg:size-9"
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              changeQty(line.variantId, line.qty - 1)
                            }
                            disabled={line.qty <= 1}
                            aria-label={`Decrease quantity for ${line.sku}`}
                            className="border-border bg-surface hover:bg-surface-muted text-foreground grid size-11 shrink-0 place-items-center rounded-md border transition-colors disabled:pointer-events-none disabled:opacity-40 lg:size-9"
                          >
                            <Minus className="size-3.5" aria-hidden />
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={line.available}
                            step={1}
                            required
                            value={line.qty}
                            onChange={(event) =>
                              changeQty(
                                line.variantId,
                                Number(event.target.value),
                              )
                            }
                            aria-label={`Quantity for ${line.sku}`}
                            className={`${inputClass} min-h-11 w-14 px-1 text-center tabular-nums lg:min-h-0`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              changeQty(line.variantId, line.qty + 1)
                            }
                            disabled={line.qty >= line.available}
                            aria-label={`Increase quantity for ${line.sku}`}
                            className="border-border bg-surface hover:bg-surface-muted text-foreground grid size-11 shrink-0 place-items-center rounded-md border transition-colors disabled:pointer-events-none disabled:opacity-40 lg:size-9"
                          >
                            <Plus className="size-3.5" aria-hidden />
                          </button>
                        </div>
                        <span className="text-muted-foreground text-[11px] whitespace-nowrap tabular-nums">
                          Max {line.available}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <Field label="Reason" htmlFor="reason">
              <textarea
                id="reason"
                name="reason"
                required
                minLength={3}
                maxLength={300}
                rows={2}
                placeholder="e.g. Low stock before weekend demand"
                className={textareaClass}
              />
            </Field>
          </div>

          <div className="border-border bg-surface shrink-0 space-y-3 border-t px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] lg:pb-4">
            <FormError
              error={state.error}
              correlationId={state.correlationId}
            />
            <button
              type="submit"
              disabled={
                pending || sameLocation || !sourceId || lines.length === 0
              }
              className={`${buttonClass} min-h-11 w-full`}
            >
              {pending ? "Submitting…" : "Submit request"}
            </button>
          </div>
        </aside>
      </div>

      {reviewOpen ? (
        <button
          type="button"
          aria-label="Close request summary"
          onClick={() => setReviewOpen(false)}
          className="bg-foreground/30 fixed inset-0 z-40 backdrop-blur-[1px] lg:hidden"
        />
      ) : null}

      <div className="border-border bg-surface shadow-raised fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 border-t px-4 py-2.5 lg:hidden">
        <div className="min-w-0">
          <p className="text-[12.5px] font-medium tabular-nums">
            {plural(lines.length, "line")} · {plural(totalUnits, "unit")}
          </p>
          <p className="text-muted-foreground truncate text-[11px]">
            {destinationCode ? `To ${destinationCode}` : "Choose destination"}
            {source ? ` · From ${source.code}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReviewOpen(true)}
          disabled={lines.length === 0}
          className={`${buttonClass} min-h-11 shrink-0 px-4`}
        >
          Review
        </button>
      </div>

      {pendingChange ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Cancel change"
            onClick={() => setPendingChange(null)}
            className="bg-foreground/30 absolute inset-0 backdrop-blur-[1px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pending-change-title"
            className="bg-surface border-border shadow-raised relative w-full max-w-sm rounded-xl border p-4"
          >
            <h2 id="pending-change-title" className="text-sm font-semibold">
              {pendingChange.kind === "source"
                ? "Change source?"
                : "Change destination?"}
            </h2>
            <p className="text-muted-foreground mt-1.5 text-[12.5px] leading-5">
              {pendingMessage}
            </p>
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                autoFocus
                onClick={() => setPendingChange(null)}
                className={`${secondaryButtonSmClass} min-h-11 sm:min-h-0`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmPendingChange}
                className={`${buttonClass} min-h-11 sm:min-h-0`}
              >
                Clear lines and continue
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </form>
  );
}
