"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, Search, UserPlus, X } from "lucide-react";
import { searchCustomersAction } from "@/modules/pos/actions";
import type { PosCustomer } from "@/modules/pos/server";
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonSmClass,
} from "@/components/shared/form";

export type CustomerChoice =
  | {
      kind: "existing";
      id: string;
      name: string;
      phone: string | null;
      gstin: string | null;
    }
  | {
      kind: "new";
      name: string;
      phone: string;
      gstin: string;
    };

const labelClass =
  "text-muted-foreground block text-[10px] font-medium tracking-[0.08em] uppercase";

export function CustomerPicker({
  locationId,
  value,
  onChange,
}: {
  locationId: string;
  value: CustomerChoice | null;
  onChange: (value: CustomerChoice | null) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"search" | "new">("search");
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<PosCustomer[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string>();
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newGstin, setNewGstin] = useState("");
  const [formError, setFormError] = useState<string>();

  const displayMeta = value
    ? [value.phone, value.gstin].filter(Boolean).join(" · ")
    : "";

  const searchSeq = useRef(0);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(
    () => () => {
      searchSeq.current += 1;
      if (searchTimer.current !== undefined) {
        clearTimeout(searchTimer.current);
      }
    },
    [],
  );

  function stopSearch() {
    searchSeq.current += 1;
    if (searchTimer.current !== undefined) {
      clearTimeout(searchTimer.current);
      searchTimer.current = undefined;
    }
  }

  function runSearch(nextQuery: string) {
    stopSearch();
    const trimmed = nextQuery.trim();
    setRows([]);
    setSearchError(undefined);
    if (!trimmed) {
      setSearching(false);
      return;
    }
    const seq = searchSeq.current;
    setSearching(true);
    searchTimer.current = setTimeout(async () => {
      try {
        const result = await searchCustomersAction({
          locationId,
          query: trimmed,
        });
        if (seq !== searchSeq.current) return;
        setRows(result.rows);
        setSearchError(result.error);
      } catch {
        if (seq !== searchSeq.current) return;
        setRows([]);
        setSearchError("Could not search customers. Try again.");
      }
      if (seq === searchSeq.current) setSearching(false);
    }, 200);
  }

  function closePicker() {
    stopSearch();
    setSearching(false);
    setOpen(false);
    setMode("search");
    setQuery("");
    setRows([]);
    setFormError(undefined);
  }

  function openPicker() {
    if (open) {
      closePicker();
      return;
    }
    setOpen(true);
    setMode("search");
    setQuery("");
    setRows([]);
    setSearchError(undefined);
    setSearching(false);
  }

  function selectExisting(customer: PosCustomer) {
    onChange({
      kind: "existing",
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      gstin: customer.gstin,
    });
    closePicker();
  }

  function startNew() {
    const trimmed = query.trim();
    const phoneLike = /^[+\d\s()-]+$/.test(trimmed);
    setNewName(phoneLike ? "" : trimmed);
    setNewPhone(phoneLike ? trimmed : "");
    setNewGstin("");
    setFormError(undefined);
    setMode("new");
  }

  function saveNew() {
    const name = newName.trim();
    if (!name) {
      setFormError("Enter a customer name.");
      return;
    }
    onChange({
      kind: "new",
      name,
      phone: newPhone.trim(),
      gstin: newGstin.trim(),
    });
    closePicker();
  }

  function clear() {
    onChange(null);
    closePicker();
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      closePicker();
    }
  }

  return (
    <div onKeyDown={handleKeyDown}>
      <input
        type="hidden"
        name="customerId"
        value={value?.kind === "existing" ? value.id : ""}
      />
      <input type="hidden" name="customerName" value={value?.name ?? ""} />
      <input type="hidden" name="customerPhone" value={value?.phone ?? ""} />
      <input type="hidden" name="customerGstin" value={value?.gstin ?? ""} />

      <div className="flex items-stretch gap-1">
        <button
          id={`${id}-trigger`}
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={openPicker}
          className={`${inputClass} flex min-w-0 items-center justify-between gap-2 text-left`}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <Search
              className="text-muted-foreground size-3.5 shrink-0"
              aria-hidden
            />
            <span
              className={`truncate text-[12.5px] ${value ? "font-medium" : "text-muted-foreground"}`}
            >
              {value ? value.name : "Walk-in customer"}
            </span>
            {value?.kind === "new" ? (
              <span className="border-border bg-surface-muted text-muted-foreground shrink-0 rounded border px-1 py-0.5 text-[9.5px] font-medium tracking-[0.08em] uppercase">
                New
              </span>
            ) : null}
            {displayMeta ? (
              <span className="text-muted-foreground hidden truncate text-[11px] sm:inline">
                {displayMeta}
              </span>
            ) : null}
          </span>
          <span className="text-muted-foreground shrink-0 text-[11px]">
            {open ? "Close" : "Search / add"}
          </span>
        </button>
        {value ? (
          <button
            type="button"
            onClick={clear}
            aria-label="Use walk-in customer"
            title="Clear customer"
            className="border-border bg-surface hover:bg-surface-muted flex size-9 shrink-0 items-center justify-center rounded-md border transition-colors"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          id={`${id}-panel`}
          className="border-border bg-surface-muted mt-1.5 rounded-md border p-2.5"
        >
          {mode === "search" ? (
            <div className="space-y-2">
              <div className="relative">
                <Search
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
                  aria-hidden
                />
                <input
                  id={`${id}-search`}
                  type="search"
                  autoFocus
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    runSearch(event.target.value);
                  }}
                  placeholder="Type name or phone number"
                  aria-label="Search customers by name or phone number"
                  autoComplete="off"
                  className={`${inputClass} h-8 pl-8`}
                />
              </div>

              <div className="border-border bg-surface max-h-52 overflow-y-auto rounded-md border">
                {searching && rows.length === 0 ? (
                  <p className="text-muted-foreground px-2.5 py-2 text-[12px]">
                    Searching…
                  </p>
                ) : searchError ? (
                  <p
                    role="alert"
                    className="text-danger px-2.5 py-2 text-[12px]"
                  >
                    {searchError}
                  </p>
                ) : rows.length === 0 ? (
                  <p className="text-muted-foreground px-2.5 py-2 text-[12px]">
                    {query.trim()
                      ? "No customer matches that name or phone."
                      : "Enter a name or phone number to search."}
                  </p>
                ) : (
                  <ul className="divide-border divide-y">
                    {rows.map((customer) => {
                      const selected =
                        value?.kind === "existing" && value.id === customer.id;
                      return (
                        <li key={customer.id}>
                          <button
                            type="button"
                            onClick={() => selectExisting(customer)}
                            className="hover:bg-surface-muted flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-[12.5px] font-medium">
                                {customer.name}
                              </span>
                              <span className="text-muted-foreground block truncate text-[11px]">
                                {[customer.phone, customer.gstin]
                                  .filter(Boolean)
                                  .join(" · ") || "No phone / GSTIN"}
                              </span>
                            </span>
                            {selected ? (
                              <Check
                                className="text-accent size-3.5 shrink-0"
                                aria-hidden
                              />
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-muted-foreground text-[11px]">
                  Pick a saved customer or create a new one.
                </p>
                <button
                  type="button"
                  onClick={startNew}
                  className={`${secondaryButtonSmClass} shrink-0`}
                >
                  <UserPlus className="size-3.5" aria-hidden />
                  New customer
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12px] font-medium">New customer</p>
                <button
                  type="button"
                  onClick={() => {
                    setMode("search");
                    setFormError(undefined);
                  }}
                  className="text-muted-foreground hover:text-foreground text-[11.5px]"
                >
                  ← Back to search
                </button>
              </div>

              <div className="grid gap-2 sm:grid-cols-[1.2fr_1fr_1fr]">
                <div className="min-w-0">
                  <label htmlFor={`${id}-new-name`} className={labelClass}>
                    Name
                  </label>
                  <input
                    id={`${id}-new-name`}
                    autoFocus
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    maxLength={100}
                    autoComplete="off"
                    className={`${inputClass} mt-0.5 h-8`}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={`${id}-new-phone`} className={labelClass}>
                    Phone
                  </label>
                  <input
                    id={`${id}-new-phone`}
                    value={newPhone}
                    onChange={(event) => setNewPhone(event.target.value)}
                    maxLength={20}
                    inputMode="tel"
                    autoComplete="off"
                    className={`${inputClass} mt-0.5 h-8`}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={`${id}-new-gstin`} className={labelClass}>
                    GSTIN
                  </label>
                  <input
                    id={`${id}-new-gstin`}
                    value={newGstin}
                    onChange={(event) => setNewGstin(event.target.value)}
                    maxLength={20}
                    autoComplete="off"
                    className={`${inputClass} mt-0.5 h-8`}
                  />
                </div>
              </div>

              {formError ? (
                <p role="alert" className="text-danger text-[11.5px]">
                  {formError}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-muted-foreground text-[11px]">
                  Saved for all locations when the sale is completed.
                </p>
                <button
                  type="button"
                  onClick={saveNew}
                  className={`${primaryButtonClass} h-8 shrink-0 px-2.5 text-[12px]`}
                >
                  Use customer
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
