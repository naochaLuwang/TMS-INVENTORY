"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Check, Search, UserPlus, X } from "lucide-react";
import { lookupCustomerByMemberCodeAction } from "@/modules/pos/actions";
import type { PosCustomer } from "@/modules/pos/server";
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/shared/form";

export type CustomerChoice =
  | {
      kind: "existing";
      id: string;
      name: string;
      phone: string | null;
      email?: string | null;
      memberCode?: string | null;
      gstin: string | null;
      source?: "pos" | "online";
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
  inputRef,
  extraActions,
  onScanWalletBarcode,
}: {
  locationId: string;
  value: CustomerChoice | null;
  onChange: (value: CustomerChoice | null) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  extraActions?: ReactNode;
  onScanWalletBarcode?: (code: string) => void;
}) {
  const id = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<PosCustomer[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string>();
  const requestIdRef = useRef(0);
  const debounceRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const preloadedRef = useRef<{
    rows: PosCustomer[];
    truncated: boolean;
    ready: boolean;
  }>({ rows: [], truncated: true, ready: false });

  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newGstin, setNewGstin] = useState("");
  const [formError, setFormError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/v1/pos/customers/search?preload=1")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { rows?: PosCustomer[]; truncated?: boolean } | null) => {
        if (cancelled || !data?.rows) return;
        preloadedRef.current = {
          rows: data.rows,
          truncated: Boolean(data.truncated),
          ready: true,
        };
      })
      .catch(() => {
        // Fallback to on-demand search if preload fails.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function filterLocal(clean: string): PosCustomer[] {
    const q = clean.toLowerCase();
    const out: PosCustomer[] = [];
    for (const c of preloadedRef.current.rows) {
      if (
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.memberCode && c.memberCode.toLowerCase().includes(q))
      ) {
        out.push(c);
        if (out.length >= 20) break;
      }
    }
    return out;
  }

  function runSearch(text: string) {
    const clean = text.trim();
    const requestId = ++requestIdRef.current;

    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    abortRef.current?.abort();

    if (!clean) {
      setRows([]);
      setSearching(false);
      setSearchError(undefined);
      return;
    }

    setSearchError(undefined);

    if (preloadedRef.current.ready) {
      const localMatches = filterLocal(clean);
      setRows(localMatches);
      // If all customers fit in memory and we already matched (or query is < 2 chars), skip network.
      if (
        (!preloadedRef.current.truncated && localMatches.length > 0) ||
        clean.length < 2
      ) {
        setSearching(false);
        return;
      }
    }

    setSearching(true);
    debounceRef.current = window.setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch(
          `/api/v1/pos/customers/search?loc=${encodeURIComponent(locationId)}&q=${encodeURIComponent(clean)}`,
          { signal: controller.signal },
        );
        if (requestIdRef.current !== requestId) return;
        if (!res.ok) {
          setSearching(false);
          setSearchError("Customer search failed.");
          return;
        }
        const data = (await res.json()) as { rows?: PosCustomer[] };
        if (requestIdRef.current !== requestId) return;
        setSearching(false);
        setRows(data.rows ?? []);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (requestIdRef.current !== requestId) return;
        setSearching(false);
        setSearchError("Customer search failed.");
      }
    }, 180);
  }

  useEffect(() => {
    if (!dropdownOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [dropdownOpen]);

  function selectExisting(customer: PosCustomer) {
    onChange({
      kind: "existing",
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      memberCode: customer.memberCode,
      gstin: customer.gstin,
      source: customer.source,
    });
    setQuery("");
    setRows([]);
    setDropdownOpen(false);
  }

  function openNewModal() {
    const trimmed = query.trim();
    const phoneLike = /^[+\d\s()-]+$/.test(trimmed);
    setNewName(phoneLike ? "" : trimmed);
    setNewPhone(phoneLike ? trimmed : "");
    setNewGstin("");
    setFormError(undefined);
    setDropdownOpen(false);
    setNewModalOpen(true);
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
    setQuery("");
    setRows([]);
    setNewModalOpen(false);
  }

  function clear() {
    onChange(null);
    setQuery("");
    setRows([]);
    setDropdownOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      if (newModalOpen) {
        event.stopPropagation();
        setNewModalOpen(false);
      } else if (dropdownOpen) {
        event.stopPropagation();
        setDropdownOpen(false);
      }
    }
  }

  const displayMeta = value
    ? [
        value.phone,
        value.kind === "existing" ? value.email : null,
        value.gstin ? `GSTIN ${value.gstin}` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <div ref={containerRef} onKeyDown={handleKeyDown} className="relative">
      <input
        type="hidden"
        name="customerId"
        value={value?.kind === "existing" ? value.id : ""}
      />
      <input type="hidden" name="customerName" value={value?.name ?? ""} />
      <input type="hidden" name="customerPhone" value={value?.phone ?? ""} />
      <input type="hidden" name="customerGstin" value={value?.gstin ?? ""} />

      {value ? (
        <div className="border-border bg-surface-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-[13.5px] font-semibold">
                {value.name}
              </span>
              {value.kind === "new" ? (
                <span className="border-border bg-surface text-muted-foreground shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium tracking-[0.06em] uppercase">
                  New
                </span>
              ) : value.source === "online" ? (
                <span className="bg-info-soft text-info shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.06em] uppercase">
                  Online
                </span>
              ) : null}
              {value.kind === "existing" && value.memberCode ? (
                <span className="border-border bg-surface text-foreground shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold">
                  {value.memberCode}
                </span>
              ) : null}
            </div>
            {displayMeta ? (
              <p className="text-muted-foreground mt-0.5 truncate text-[11.5px]">
                {displayMeta}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {extraActions}
            <button
              type="button"
              onClick={clear}
              aria-label="Change customer"
              title="Change customer / switch to walk-in"
              className="border-border bg-surface hover:bg-surface-muted flex h-8 items-center gap-1 rounded-md border px-2.5 text-[11.5px] font-medium transition-colors"
            >
              <X className="size-3.5" aria-hidden />
              <span>Change</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              aria-hidden
            />
            <input
              ref={inputRef}
              id={`${id}-search`}
              type="search"
              value={query}
              onFocus={() => {
                if (query.trim()) setDropdownOpen(true);
              }}
              onChange={(event) => {
                const next = event.target.value;
                setQuery(next);
                setDropdownOpen(Boolean(next.trim()));
                void runSearch(next);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                const clean = query.trim();
                if (!clean) return;
                event.preventDefault();
                if (/^MW-[A-Z0-9-]+$/i.test(clean) && onScanWalletBarcode) {
                  setQuery("");
                  setDropdownOpen(false);
                  onScanWalletBarcode(clean);
                  return;
                }
                const exactMember = rows.find(
                  (c) =>
                    c.memberCode &&
                    c.memberCode.toUpperCase() === clean.toUpperCase(),
                );
                if (exactMember) {
                  selectExisting(exactMember);
                  return;
                }
                if (/^TMS-[0-9]{4,}$/i.test(clean)) {
                  void lookupCustomerByMemberCodeAction(clean).then((res) => {
                    if (res.ok && res.customer) {
                      selectExisting(res.customer);
                    } else if (res.error) {
                      setSearchError(res.error);
                    }
                  });
                  return;
                }
                if (rows.length === 1) {
                  selectExisting(rows[0]);
                }
              }}
              placeholder="Search customer by phone, name, email, or TMS-ID… (F3)"
              aria-label="Search customer by phone, name, email, or Member ID"
              autoComplete="off"
              className={`${inputClass} h-10 pr-3 pl-9 text-[13px]`}
            />
          </div>
          <button
            type="button"
            onClick={openNewModal}
            className={`${secondaryButtonClass} h-10 shrink-0 gap-1.5 px-3`}
          >
            <UserPlus className="size-4" aria-hidden />
            <span>New</span>
          </button>
        </div>
      )}

      {/* Floating search results */}
      {!value && dropdownOpen && query.trim() ? (
        <div
          id={`${id}-panel`}
          className="border-border bg-surface absolute top-full right-0 left-0 z-40 mt-1 overflow-hidden rounded-lg border shadow-lg"
        >
          <div className="max-h-72 overflow-y-auto">
            {searching && rows.length === 0 ? (
              <p className="text-muted-foreground px-3.5 py-3 text-[12.5px]">
                Searching customers…
              </p>
            ) : searchError ? (
              <p role="alert" className="text-danger px-3.5 py-3 text-[12.5px]">
                {searchError}
              </p>
            ) : rows.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3">
                <p className="text-muted-foreground text-[12.5px]">
                  No customer matches “{query.trim()}”.
                </p>
                <button
                  type="button"
                  onClick={openNewModal}
                  className={`${secondaryButtonClass} h-8 px-2.5 text-[12px]`}
                >
                  <UserPlus className="mr-1 inline size-3.5" aria-hidden />
                  Add “{query.trim()}”
                </button>
              </div>
            ) : (
              <ul className="divide-border divide-y">
                {rows.map((customer) => (
                  <li key={customer.id}>
                    <button
                      type="button"
                      onClick={() => selectExisting(customer)}
                      className="hover:bg-surface-muted flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[13px] font-semibold">
                            {customer.name}
                          </span>
                          {customer.source === "online" ? (
                            <span className="bg-info-soft text-info shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold tracking-[0.06em] uppercase">
                              Online
                            </span>
                          ) : null}
                          {customer.memberCode ? (
                            <span className="border-border bg-surface-muted shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                              {customer.memberCode}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-muted-foreground mt-0.5 truncate text-[11.5px]">
                          {[customer.phone, customer.email, customer.gstin]
                            .filter(Boolean)
                            .join(" · ") || "No phone / email"}
                        </p>
                      </div>
                      <Check
                        className="text-muted-foreground/40 size-4 shrink-0"
                        aria-hidden
                      />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="border-border bg-surface-muted/50 flex items-center justify-between border-t px-3.5 py-2 text-[11.5px]">
            <span className="text-muted-foreground">
              Or leave blank for walk-in customer
            </span>
            <button
              type="button"
              onClick={openNewModal}
              className="text-accent font-medium hover:underline"
            >
              + New customer
            </button>
          </div>
        </div>
      ) : null}

      {/* New customer modal */}
      {newModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="New customer"
          onClick={() => setNewModalOpen(false)}
        >
          <div
            className="border-border bg-surface w-full max-w-md rounded-lg border shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-border flex items-center justify-between border-b px-4 py-3">
              <h2 className="text-[14px] font-semibold">New customer</h2>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                aria-label="Close"
                className="border-border hover:bg-surface-muted flex size-8 items-center justify-center rounded-md border"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <div className="space-y-1">
                <label htmlFor={`${id}-new-name`} className={labelClass}>
                  Customer name *
                </label>
                <input
                  id={`${id}-new-name`}
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  maxLength={100}
                  placeholder="Full name"
                  className={inputClass}
                  autoFocus
                />
              </div>
              <div className="space-y-1">
                <label htmlFor={`${id}-new-phone`} className={labelClass}>
                  Phone
                </label>
                <input
                  id={`${id}-new-phone`}
                  type="tel"
                  value={newPhone}
                  onChange={(event) => setNewPhone(event.target.value)}
                  maxLength={20}
                  placeholder="10-digit mobile"
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor={`${id}-new-gstin`} className={labelClass}>
                  GSTIN (optional)
                </label>
                <input
                  id={`${id}-new-gstin`}
                  value={newGstin}
                  onChange={(event) => setNewGstin(event.target.value)}
                  maxLength={20}
                  placeholder="Optional"
                  className={inputClass}
                />
              </div>
              {formError ? (
                <p role="alert" className="text-danger text-[11.5px]">
                  {formError}
                </p>
              ) : null}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewModalOpen(false)}
                  className={secondaryButtonClass}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveNew}
                  className={primaryButtonClass}
                >
                  Use customer
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
