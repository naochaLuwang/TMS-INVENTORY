"use client";

import {
  useActionState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  CopyPlus,
  Plus,
  Trash2,
} from "lucide-react";
import {
  createPurchaseInvoiceAction,
  type FormState,
} from "@/modules/procurement/actions";
import type { SupplierRow, VariantOption } from "@/modules/procurement/server";
import {
  computeInvoiceTotals,
  validateInvoiceDraft,
  variantDisplayName,
  type InvoiceHeaderDraft,
  type InvoiceLineDraft,
  type ParsedPasteRow,
} from "@/modules/procurement/invoice-utils";
import { findByBarcode } from "@/lib/barcode";
import { formatMoney } from "@/lib/format";
import { BarcodeScanner } from "@/components/shared/barcode-scanner";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  selectClass,
  textareaClass,
} from "@/components/shared/form";
import { ProductCombobox } from "./product-combobox";
import { PasteImportDialog } from "./paste-import-dialog";

const initialState: FormState = {};

function makeLineId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeLine(patch: Partial<InvoiceLineDraft> = {}): InvoiceLineDraft {
  return {
    key: makeLineId(),
    variantId: "",
    qty: "1",
    damagedQty: "0",
    unitCost: "",
    sellingPrice: "",
    batchNo: "",
    expiryDate: "",
    manufacturedOn: "",
    ...patch,
  };
}

const cellInputBase =
  "bg-surface h-8 w-full rounded-md border px-2 text-[12.5px] transition-colors outline-none placeholder:text-muted-foreground/60";

function cellInputClass(invalid?: boolean) {
  return `${cellInputBase} ${
    invalid
      ? "border-danger focus:border-danger focus:ring-danger/15 focus:ring-2"
      : "border-border focus:border-accent/60 focus:ring-accent/15 focus:ring-2"
  }`;
}

export function PurchaseInvoiceForm({
  locations,
  suppliers,
  initialVariants,
  hasMoreVariants,
  todayIst,
}: {
  locations: { id: string; code: string; name: string }[];
  suppliers: SupplierRow[];
  initialVariants: VariantOption[];
  hasMoreVariants: boolean;
  todayIst: string;
}) {
  const [state, action, pending] = useActionState(
    createPurchaseInvoiceAction,
    initialState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const intentRef = useRef<HTMLInputElement>(null);
  const postButtonRef = useRef<HTMLButtonElement>(null);
  const skipGuardRef = useRef(false);
  const focusTargetRef = useRef<{
    key: string;
    field: "product" | "batch" | "qty";
  } | null>(null);
  const fieldRefs = useRef<
    Map<
      string,
      {
        product?: HTMLInputElement | null;
        batch?: HTMLInputElement | null;
        qty?: HTMLInputElement | null;
      }
    >
  >(new Map());
  const rowRefs = useRef<Map<string, HTMLElement | null>>(new Map());
  const errorSummaryRef = useRef<HTMLDivElement>(null);

  const activeSuppliers = useMemo(
    () => suppliers.filter((supplier) => supplier.isActive),
    [suppliers],
  );

  const [knownVariants, setKnownVariants] =
    useState<VariantOption[]>(initialVariants);
  const [header, setHeader] = useState<InvoiceHeaderDraft>({
    supplierId: "",
    locationId: locations[0]?.id ?? "",
    receiptDate: todayIst,
    supplierInvoiceNo: "",
    supplierInvoiceDate: todayIst,
    landedCostMethod: "by_value",
    freightCost: "0",
    dutyCost: "0",
    otherCharges: "0",
    notes: "",
  });
  const [lines, setLines] = useState<InvoiceLineDraft[]>(() => [makeLine()]);
  const [expandedMfg, setExpandedMfg] = useState<Record<string, boolean>>({});
  const [chargesOpen, setChargesOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [confirmPostOpen, setConfirmPostOpen] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [scanError, setScanError] = useState<string>();
  const [scanFeedback, setScanFeedback] = useState<string>();
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  // Per-form-state idempotency keys: reused on identical retries, rotated on edits.
  const [draftKey, setDraftKey] = useState(() => crypto.randomUUID());
  const [postKey, setPostKey] = useState(() => crypto.randomUUID());

  const variantById = useMemo(
    () => new Map(knownVariants.map((item) => [item.id, item])),
    [knownVariants],
  );

  const registerVariants = useCallback((items: VariantOption[]) => {
    setKnownVariants((current) => {
      const existing = new Set(current.map((item) => item.id));
      const added = items.filter((item) => !existing.has(item.id));
      return added.length > 0 ? [...current, ...added] : current;
    });
  }, []);

  const markChanged = useCallback(() => {
    setDirty(true);
    setDraftKey(crypto.randomUUID());
    setPostKey(crypto.randomUUID());
  }, []);

  const updateHeader = useCallback(
    <K extends keyof InvoiceHeaderDraft>(
      key: K,
      value: InvoiceHeaderDraft[K],
    ) => {
      setHeader((current) => ({ ...current, [key]: value }));
      markChanged();
    },
    [markChanged],
  );

  const updateLine = useCallback(
    (key: string, patch: Partial<InvoiceLineDraft>) => {
      setLines((current) =>
        current.map((line) =>
          line.key === key ? { ...line, ...patch } : line,
        ),
      );
      markChanged();
    },
    [markChanged],
  );

  const totals = useMemo(
    () =>
      computeInvoiceTotals(
        lines,
        {
          freightCost: header.freightCost,
          dutyCost: header.dutyCost,
          otherCharges: header.otherCharges,
          landedCostMethod: header.landedCostMethod,
        },
        variantById,
      ),
    [
      header.dutyCost,
      header.freightCost,
      header.landedCostMethod,
      header.otherCharges,
      lines,
      variantById,
    ],
  );

  const validation = useMemo(
    () => validateInvoiceDraft(header, lines, variantById),
    [header, lines, variantById],
  );

  const selectedSupplier = useMemo(
    () => activeSuppliers.find((s) => s.id === header.supplierId),
    [activeSuppliers, header.supplierId],
  );
  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === header.locationId),
    [locations, header.locationId],
  );

  const showLandedColumn = totals.landedCharges > 0;
  const hasAnyChargesOrNotes =
    totals.landedCharges > 0 || header.notes.trim().length > 0;

  const setFieldRef = useCallback(
    (
      key: string,
      field: "product" | "batch" | "qty",
      el: HTMLInputElement | null,
    ) => {
      const entry = fieldRefs.current.get(key) ?? {};
      entry[field] = el;
      fieldRefs.current.set(key, entry);
    },
    [],
  );

  // Focus newly added rows or batch/qty right after selecting a product.
  useEffect(() => {
    const target = focusTargetRef.current;
    if (!target) return;
    focusTargetRef.current = null;
    const entry = fieldRefs.current.get(target.key);
    const el = entry?.[target.field] ?? entry?.qty ?? entry?.product;
    el?.focus();
  }, [lines]);

  // Brief highlight fade on scanned/updated line.
  useEffect(() => {
    if (!highlightedKey) return;
    const row = rowRefs.current.get(highlightedKey);
    row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const timer = window.setTimeout(() => setHighlightedKey(null), 1600);
    return () => window.clearTimeout(timer);
  }, [highlightedKey]);

  // Warn before losing unsaved work via browser navigation or internal links.
  useEffect(() => {
    if (!dirty || pending) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (skipGuardRef.current) return;
      event.preventDefault();
    }
    function onDocumentClick(event: MouseEvent) {
      if (skipGuardRef.current || event.defaultPrevented) return;
      const anchor = (event.target as HTMLElement | null)?.closest("a");
      if (!anchor || anchor.target === "_blank") return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      const ok = window.confirm(
        "Leave without saving? Your unsaved purchase invoice lines will be lost.",
      );
      if (!ok) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onDocumentClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onDocumentClick, true);
    };
  }, [dirty, pending]);

  // Escape closes confirm modal and restores focus.
  useEffect(() => {
    if (!confirmPostOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setConfirmPostOpen(false);
        postButtonRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmPostOpen]);

  // Re-arm guard if server returned an error so user is warned if they navigate away.
  useEffect(() => {
    if (state.error) {
      skipGuardRef.current = false;
    }
  }, [state.error]);

  function addBlankLine(focusProduct = true) {
    const next = makeLine();
    if (focusProduct) {
      focusTargetRef.current = { key: next.key, field: "product" };
    }
    setLines((current) => [...current, next]);
    markChanged();
  }

  function applySelectedVariant(key: string, variant: VariantOption | null) {
    if (!variant) {
      updateLine(key, {
        variantId: "",
        unitCost: "",
        batchNo: "",
        expiryDate: "",
        manufacturedOn: "",
      });
      return;
    }
    registerVariants([variant]);
    updateLine(key, {
      variantId: variant.id,
      unitCost: variant.defaultCost != null ? String(variant.defaultCost) : "",
      batchNo: "",
      expiryDate: "",
      manufacturedOn: "",
    });
    focusTargetRef.current = {
      key,
      field: variant.trackBatches || variant.trackExpiry ? "batch" : "qty",
    };
  }

  function splitBatchLine(source: InvoiceLineDraft) {
    const copy = makeLine({
      variantId: source.variantId,
      qty: "1",
      damagedQty: "0",
      unitCost: source.unitCost,
      batchNo: "",
      expiryDate: "",
      manufacturedOn: "",
    });
    focusTargetRef.current = { key: copy.key, field: "batch" };
    setLines((current) => {
      const idx = current.findIndex((item) => item.key === source.key);
      if (idx === -1) return [...current, copy];
      return [...current.slice(0, idx + 1), copy, ...current.slice(idx + 1)];
    });
    setHighlightedKey(copy.key);
    markChanged();
  }

  function removeOrClearLine(key: string) {
    setLines((current) => {
      if (current.length === 1) {
        return [makeLine()];
      }
      return current.filter((item) => item.key !== key);
    });
    markChanged();
  }

  function applyScannedMatch(match: VariantOption) {
    registerVariants([match]);
    setScanError(undefined);
    let feedbackKey = "";
    let feedbackMsg = "";

    setLines((current) => {
      const existing = current.find((line) => line.variantId === match.id);
      if (existing) {
        const nextQty = (Number(existing.qty) || 0) + 1;
        feedbackKey = existing.key;
        feedbackMsg = `${match.sku} · ${variantDisplayName(match)} → qty ${nextQty}`;
        return current.map((line) =>
          line.key === existing.key ? { ...line, qty: String(nextQty) } : line,
        );
      }
      const next = makeLine({
        variantId: match.id,
        qty: "1",
        unitCost: match.defaultCost == null ? "" : String(match.defaultCost),
      });
      const blankIndex = current.findIndex((line) => !line.variantId);
      if (blankIndex !== -1) {
        const targetKey = current[blankIndex].key;
        feedbackKey = targetKey;
        feedbackMsg = `Added ${match.sku} · ${variantDisplayName(match)} (qty 1)`;
        return current.map((line, index) =>
          index === blankIndex ? { ...next, key: targetKey } : line,
        );
      }
      feedbackKey = next.key;
      feedbackMsg = `Added ${match.sku} · ${variantDisplayName(match)} (qty 1)`;
      return [...current, next];
    });

    markChanged();
    if (feedbackKey) setHighlightedKey(feedbackKey);
    if (feedbackMsg) setScanFeedback(feedbackMsg);
  }

  async function handleScan(value: string) {
    const local = findByBarcode(knownVariants, value);
    if (local) {
      applyScannedMatch(local);
      return;
    }

    if (hasMoreVariants) {
      try {
        const res = await fetch(
          `/api/v1/procurement/variants?q=${encodeURIComponent(value.trim())}`,
        );
        if (res.ok) {
          const json = (await res.json()) as { data?: VariantOption[] };
          const remote = findByBarcode(json.data ?? [], value);
          if (remote) {
            applyScannedMatch(remote);
            return;
          }
        }
      } catch {
        // Fall through to not-found message.
      }
    }

    setScanFeedback(undefined);
    setScanError(`No active product found for barcode ${value}.`);
  }

  function handlePasteImport(rows: ParsedPasteRow[]) {
    registerVariants(rows.map((r) => r.variant));
    const imported = rows.map((row) =>
      makeLine({
        variantId: row.variant.id,
        qty: String(row.qty),
        damagedQty: String(row.damagedQty),
        unitCost: row.unitCost == null ? "" : String(row.unitCost),
        batchNo: row.batchNo,
        expiryDate: row.expiryDate,
        manufacturedOn: row.manufacturedOn,
      }),
    );
    setLines((current) => {
      const nonBlank = current.filter((line) => line.variantId !== "");
      return [...nonBlank, ...imported];
    });
    setScanError(undefined);
    setScanFeedback(
      `Imported ${rows.length} line${rows.length === 1 ? "" : "s"} from pasted data.`,
    );
    markChanged();
  }

  function triggerSubmit(intent: "draft" | "post") {
    setShowErrors(true);
    if (!validation.isValid) {
      setConfirmPostOpen(false);
      // Open charges section automatically if an error is inside it.
      if (
        validation.headerErrors.freightCost ||
        validation.headerErrors.dutyCost ||
        validation.headerErrors.otherCharges
      ) {
        setChargesOpen(true);
      }
      window.setTimeout(() => errorSummaryRef.current?.focus(), 0);
      return;
    }

    if (intent === "post") {
      setConfirmPostOpen(true);
      return;
    }

    if (intentRef.current) intentRef.current.value = "draft";
    skipGuardRef.current = true;
    formRef.current?.requestSubmit();
  }

  function confirmAndPost() {
    setConfirmPostOpen(false);
    if (intentRef.current) intentRef.current.value = "post";
    skipGuardRef.current = true;
    formRef.current?.requestSubmit();
  }

  // Cmd/Ctrl+S saves draft quickly.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!pending) {
          setShowErrors(true);
          if (validation.isValid) {
            if (intentRef.current) intentRef.current.value = "draft";
            skipGuardRef.current = true;
            formRef.current?.requestSubmit();
          } else {
            window.setTimeout(() => errorSummaryRef.current?.focus(), 0);
          }
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pending, validation.isValid]);

  // Serialize raw strings cleanly — Zod validates strictly without silent `Number() || 0`.
  const payload = lines
    .filter((line) => line.variantId !== "")
    .map((line) => ({
      variantId: line.variantId,
      qty: line.qty.trim(),
      damagedQty: line.damagedQty.trim() === "" ? "0" : line.damagedQty.trim(),
      unitCost: line.unitCost.trim(),
      sellingPrice: line.sellingPrice?.trim() || undefined,
      batchNo: line.batchNo.trim() || undefined,
      expiryDate: line.expiryDate.trim() || undefined,
      manufacturedOn: line.manufacturedOn.trim() || undefined,
    }));

  const headerErr = showErrors ? validation.headerErrors : {};

  return (
    <form
      ref={formRef}
      action={action}
      noValidate
      className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start"
    >
      <input type="hidden" name="lines" value={JSON.stringify(payload)} />
      <input type="hidden" name="idempotencyKey" value={draftKey} />
      <input type="hidden" name="postIdempotencyKey" value={postKey} />
      <input ref={intentRef} type="hidden" name="intent" defaultValue="draft" />
      <input type="hidden" name="supplierId" value={header.supplierId} />
      <input type="hidden" name="locationId" value={header.locationId} />
      <input type="hidden" name="receiptDate" value={header.receiptDate} />
      <input
        type="hidden"
        name="supplierInvoiceNo"
        value={header.supplierInvoiceNo}
      />
      <input
        type="hidden"
        name="supplierInvoiceDate"
        value={header.supplierInvoiceDate}
      />
      <input
        type="hidden"
        name="landedCostMethod"
        value={header.landedCostMethod}
      />
      <input
        type="hidden"
        name="freightCost"
        value={header.freightCost.trim() === "" ? "0" : header.freightCost}
      />
      <input
        type="hidden"
        name="dutyCost"
        value={header.dutyCost.trim() === "" ? "0" : header.dutyCost}
      />
      <input
        type="hidden"
        name="otherCharges"
        value={header.otherCharges.trim() === "" ? "0" : header.otherCharges}
      />
      <input type="hidden" name="notes" value={header.notes} />

      <div className="min-w-0 space-y-4 pb-24 lg:pb-0">
        {/* Document header */}
        <section className="bg-surface shadow-card rounded-lg border">
          <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
            <h2 className="text-[13px] font-semibold tracking-tight">
              Invoice details
            </h2>
            {locations.length === 1 ? (
              <span className="border-border bg-surface-muted text-muted-foreground rounded-md border px-2 py-0.5 text-[11.5px]">
                Receiving at{" "}
                <span className="text-foreground font-medium">
                  {locations[0].code} · {locations[0].name}
                </span>
              </span>
            ) : null}
          </div>

          <div className="grid gap-3.5 px-4 py-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <div className={locations.length > 1 ? "" : "xl:col-span-2"}>
              <Field label="Supplier" htmlFor="pi-supplier">
                <select
                  id="pi-supplier"
                  className={`${selectClass} ${headerErr.supplierId ? "border-danger" : ""}`}
                  value={header.supplierId}
                  aria-invalid={Boolean(headerErr.supplierId) || undefined}
                  aria-describedby={
                    headerErr.supplierId ? "pi-supplier-err" : undefined
                  }
                  onChange={(event) =>
                    updateHeader("supplierId", event.target.value)
                  }
                >
                  <option value="">Select a supplier…</option>
                  {activeSuppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.code} · {supplier.name}
                    </option>
                  ))}
                </select>
                {headerErr.supplierId ? (
                  <p
                    id="pi-supplier-err"
                    className="text-danger mt-1 text-[11.5px]"
                  >
                    {headerErr.supplierId}
                  </p>
                ) : selectedSupplier &&
                  (selectedSupplier.gstin || selectedSupplier.paymentTerms) ? (
                  <p className="text-muted-foreground mt-1 text-[11px]">
                    {[
                      selectedSupplier.gstin
                        ? `GSTIN ${selectedSupplier.gstin}`
                        : null,
                      selectedSupplier.paymentTerms,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ) : null}
              </Field>
            </div>

            {locations.length > 1 ? (
              <Field label="Receive at" htmlFor="pi-location">
                <select
                  id="pi-location"
                  className={`${selectClass} ${headerErr.locationId ? "border-danger" : ""}`}
                  value={header.locationId}
                  aria-invalid={Boolean(headerErr.locationId) || undefined}
                  onChange={(event) =>
                    updateHeader("locationId", event.target.value)
                  }
                >
                  {locations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.code} · {location.name}
                    </option>
                  ))}
                </select>
                {headerErr.locationId ? (
                  <p className="text-danger mt-1 text-[11.5px]">
                    {headerErr.locationId}
                  </p>
                ) : null}
              </Field>
            ) : null}

            <Field label="Supplier invoice no." htmlFor="pi-invoice-no">
              <input
                id="pi-invoice-no"
                maxLength={80}
                className={`${inputClass} font-mono ${headerErr.supplierInvoiceNo ? "border-danger" : ""}`}
                placeholder="INV-2026-001"
                value={header.supplierInvoiceNo}
                aria-invalid={Boolean(headerErr.supplierInvoiceNo) || undefined}
                aria-describedby={
                  headerErr.supplierInvoiceNo ? "pi-invoice-no-err" : undefined
                }
                onChange={(event) =>
                  updateHeader("supplierInvoiceNo", event.target.value)
                }
              />
              {headerErr.supplierInvoiceNo ? (
                <p
                  id="pi-invoice-no-err"
                  className="text-danger mt-1 text-[11.5px]"
                >
                  {headerErr.supplierInvoiceNo}
                </p>
              ) : null}
            </Field>

            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Invoice date" htmlFor="pi-invoice-date">
                <input
                  id="pi-invoice-date"
                  type="date"
                  className={`${inputClass} ${headerErr.supplierInvoiceDate ? "border-danger" : ""}`}
                  value={header.supplierInvoiceDate}
                  aria-invalid={
                    Boolean(headerErr.supplierInvoiceDate) || undefined
                  }
                  onChange={(event) =>
                    updateHeader("supplierInvoiceDate", event.target.value)
                  }
                />
              </Field>
              <Field label="Receipt date" htmlFor="pi-receipt-date">
                <input
                  id="pi-receipt-date"
                  type="date"
                  className={`${inputClass} ${headerErr.receiptDate ? "border-danger" : ""}`}
                  value={header.receiptDate}
                  aria-invalid={Boolean(headerErr.receiptDate) || undefined}
                  onChange={(event) =>
                    updateHeader("receiptDate", event.target.value)
                  }
                />
              </Field>
            </div>
          </div>

          {/* Collapsible landed charges & notes */}
          <div className="border-border border-t">
            <button
              type="button"
              onClick={() => setChargesOpen((v) => !v)}
              aria-expanded={chargesOpen || hasAnyChargesOrNotes}
              className="hover:bg-surface-muted/60 flex w-full items-center justify-between gap-2 px-4 py-2 text-left text-[12px] transition-colors"
            >
              <span className="flex items-center gap-1.5 font-medium">
                {chargesOpen || hasAnyChargesOrNotes ? (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Landed charges &amp; notes
              </span>
              <span className="text-muted-foreground text-[11.5px] tabular-nums">
                {totals.landedCharges > 0
                  ? `${formatMoney(totals.landedCharges)} · ${header.landedCostMethod === "by_qty" ? "by qty" : "by value"}`
                  : header.notes.trim()
                    ? "Note added"
                    : "₹0 (optional)"}
              </span>
            </button>

            {chargesOpen || hasAnyChargesOrNotes ? (
              <div className="border-border grid gap-3 border-t px-4 py-3.5 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Freight cost (₹)" htmlFor="pi-freight">
                  <div className="relative">
                    <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[12px]">
                      ₹
                    </span>
                    <input
                      id="pi-freight"
                      inputMode="decimal"
                      className={`${inputClass} pl-6 tabular-nums ${headerErr.freightCost ? "border-danger" : ""}`}
                      value={header.freightCost}
                      aria-invalid={Boolean(headerErr.freightCost) || undefined}
                      onChange={(event) =>
                        updateHeader("freightCost", event.target.value)
                      }
                    />
                  </div>
                  {headerErr.freightCost ? (
                    <p className="text-danger mt-1 text-[11.5px]">
                      {headerErr.freightCost}
                    </p>
                  ) : null}
                </Field>
                <Field label="Duty cost (₹)" htmlFor="pi-duty">
                  <div className="relative">
                    <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[12px]">
                      ₹
                    </span>
                    <input
                      id="pi-duty"
                      inputMode="decimal"
                      className={`${inputClass} pl-6 tabular-nums ${headerErr.dutyCost ? "border-danger" : ""}`}
                      value={header.dutyCost}
                      aria-invalid={Boolean(headerErr.dutyCost) || undefined}
                      onChange={(event) =>
                        updateHeader("dutyCost", event.target.value)
                      }
                    />
                  </div>
                  {headerErr.dutyCost ? (
                    <p className="text-danger mt-1 text-[11.5px]">
                      {headerErr.dutyCost}
                    </p>
                  ) : null}
                </Field>
                <Field label="Other charges (₹)" htmlFor="pi-other">
                  <div className="relative">
                    <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[12px]">
                      ₹
                    </span>
                    <input
                      id="pi-other"
                      inputMode="decimal"
                      className={`${inputClass} pl-6 tabular-nums ${headerErr.otherCharges ? "border-danger" : ""}`}
                      value={header.otherCharges}
                      aria-invalid={
                        Boolean(headerErr.otherCharges) || undefined
                      }
                      onChange={(event) =>
                        updateHeader("otherCharges", event.target.value)
                      }
                    />
                  </div>
                  {headerErr.otherCharges ? (
                    <p className="text-danger mt-1 text-[11.5px]">
                      {headerErr.otherCharges}
                    </p>
                  ) : null}
                </Field>
                <Field
                  label="Allocation method"
                  htmlFor="pi-method"
                  hint="Applied across accepted units only."
                >
                  <select
                    id="pi-method"
                    className={selectClass}
                    value={header.landedCostMethod}
                    onChange={(event) =>
                      updateHeader(
                        "landedCostMethod",
                        event.target.value === "by_qty" ? "by_qty" : "by_value",
                      )
                    }
                  >
                    <option value="by_value">By value</option>
                    <option value="by_qty">By quantity</option>
                  </select>
                </Field>
                <div className="sm:col-span-2 lg:col-span-4">
                  <Field label="Notes (optional)" htmlFor="pi-notes">
                    <textarea
                      id="pi-notes"
                      maxLength={300}
                      rows={2}
                      className={`${textareaClass} min-h-14`}
                      value={header.notes}
                      placeholder="Transporter reference, bill remarks, delivery condition…"
                      onChange={(event) =>
                        updateHeader("notes", event.target.value)
                      }
                    />
                  </Field>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* Line items */}
        <section className="bg-surface shadow-card overflow-visible rounded-lg border">
          <div className="border-border flex flex-col gap-2.5 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <BarcodeScanner
                id="pi-barcode"
                label="Scan barcode to add product"
                hideLabel
                continuous
                placeholder="Scan barcode or press Enter to add product…"
                onScan={(code) => void handleScan(code)}
              />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setPasteOpen(true)}
                className={secondaryButtonClass}
              >
                <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                Paste Excel
              </button>
              <button
                type="button"
                onClick={() => addBlankLine(true)}
                className={secondaryButtonClass}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add line
              </button>
            </div>
          </div>

          {scanError ? (
            <p
              role="alert"
              className="border-danger/20 bg-danger-soft text-danger border-b px-4 py-2 text-[12px]"
            >
              {scanError}
            </p>
          ) : null}
          {scanFeedback ? (
            <p
              aria-live="polite"
              className="border-success/20 bg-success-soft text-success border-b px-4 py-1.5 text-[12px]"
            >
              {scanFeedback}
            </p>
          ) : null}

          {/* Desktop compact billbook table */}
          <div className="hidden overflow-visible lg:block">
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr className="border-border bg-surface-muted text-muted-foreground border-b text-[10.5px] font-medium tracking-[0.06em] uppercase">
                  <th
                    scope="col"
                    className="w-[29%] py-2 pl-4 text-left font-medium"
                  >
                    Product
                  </th>
                  <th
                    scope="col"
                    className="w-[12%] px-1.5 py-2 text-left font-medium"
                  >
                    Batch
                  </th>
                  <th
                    scope="col"
                    className="w-[13%] px-1.5 py-2 text-left font-medium"
                  >
                    Expiry
                  </th>
                  <th
                    scope="col"
                    className="w-[7%] px-1.5 py-2 text-right font-medium"
                  >
                    Qty
                  </th>
                  <th
                    scope="col"
                    className="w-[7%] px-1.5 py-2 text-right font-medium"
                  >
                    Dmg
                  </th>
                  <th
                    scope="col"
                    className="w-[5%] px-1.5 py-2 text-right font-medium"
                  >
                    Acc.
                  </th>
                  <th
                    scope="col"
                    className="w-[10%] px-1.5 py-2 text-right font-medium"
                  >
                    Cost (₹)
                  </th>
                  <th
                    scope="col"
                    className="w-[9%] px-1.5 py-2 text-right font-medium"
                  >
                    Sell (₹)
                  </th>
                  {showLandedColumn ? (
                    <th
                      scope="col"
                      className="w-[8%] px-1.5 py-2 text-right font-medium"
                    >
                      Landed/u
                    </th>
                  ) : null}
                  <th
                    scope="col"
                    className="w-[9%] px-1.5 py-2 text-right font-medium"
                  >
                    Total
                  </th>
                  <th
                    scope="col"
                    className="w-[72px] py-2 pr-3 text-right font-medium"
                  >
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => {
                  const variant = variantById.get(line.variantId);
                  const tracksBatch = variant?.trackBatches ?? false;
                  const tracksExpiry = variant?.trackExpiry ?? false;
                  const comp = totals.byLine[line.key];
                  const errs = showErrors
                    ? (validation.lineErrors[line.key] ?? {})
                    : {};
                  const qtyNum = Number(line.qty);
                  const dmgNum =
                    line.damagedQty.trim() === "" ? 0 : Number(line.damagedQty);
                  const badDmg =
                    Number.isFinite(qtyNum) &&
                    Number.isFinite(dmgNum) &&
                    dmgNum > qtyNum;
                  const isHighlighted = highlightedKey === line.key;
                  const showMfg = Boolean(
                    expandedMfg[line.key] || line.manufacturedOn,
                  );

                  return (
                    <tr
                      key={line.key}
                      ref={(el) => {
                        rowRefs.current.set(line.key, el);
                      }}
                      className={`border-border border-b align-top transition-colors last:border-b-0 ${
                        isHighlighted ? "bg-accent-soft/60" : ""
                      }`}
                    >
                      <td className="py-2 pr-1.5 pl-4">
                        <ProductCombobox
                          id={`pi-prod-${line.key}`}
                          inputRef={(el) =>
                            setFieldRef(line.key, "product", el)
                          }
                          variants={knownVariants}
                          selectedVariant={variant}
                          hasMoreVariants={hasMoreVariants}
                          invalid={Boolean(errs.variantId)}
                          onSelect={(next) =>
                            applySelectedVariant(line.key, next)
                          }
                          onRegisterVariants={registerVariants}
                        />
                        {showMfg ? (
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <label
                              htmlFor={`pi-mfg-${line.key}`}
                              className="text-muted-foreground shrink-0 text-[11px]"
                            >
                              Mfg date
                            </label>
                            <input
                              id={`pi-mfg-${line.key}`}
                              type="date"
                              className={`${cellInputClass(Boolean(errs.manufacturedOn))} max-w-[150px]`}
                              value={line.manufacturedOn}
                              onChange={(event) =>
                                updateLine(line.key, {
                                  manufacturedOn: event.target.value,
                                })
                              }
                            />
                          </div>
                        ) : null}
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          ref={(el) => setFieldRef(line.key, "batch", el)}
                          id={`pi-batch-${line.key}`}
                          type="text"
                          maxLength={80}
                          disabled={!variant}
                          placeholder={tracksBatch ? "Required" : "Optional"}
                          aria-label="Batch number"
                          aria-invalid={Boolean(errs.batchNo) || undefined}
                          className={`${cellInputClass(Boolean(errs.batchNo))} font-mono text-[12px] disabled:opacity-50`}
                          value={line.batchNo}
                          onChange={(event) =>
                            updateLine(line.key, {
                              batchNo: event.target.value,
                            })
                          }
                        />
                        {errs.batchNo ? (
                          <p className="text-danger mt-0.5 text-[10.5px]">
                            {errs.batchNo}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          id={`pi-exp-${line.key}`}
                          type="date"
                          disabled={!variant}
                          aria-label="Expiry date"
                          aria-required={tracksExpiry || undefined}
                          aria-invalid={Boolean(errs.expiryDate) || undefined}
                          className={`${cellInputClass(Boolean(errs.expiryDate))} text-[12px] disabled:opacity-50`}
                          value={line.expiryDate}
                          onChange={(event) =>
                            updateLine(line.key, {
                              expiryDate: event.target.value,
                            })
                          }
                        />
                        {errs.expiryDate ? (
                          <p className="text-danger mt-0.5 text-[10.5px]">
                            {errs.expiryDate}
                          </p>
                        ) : tracksExpiry && !line.expiryDate ? (
                          <p className="text-muted-foreground mt-0.5 text-[10.5px]">
                            Required
                          </p>
                        ) : null}
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          ref={(el) => setFieldRef(line.key, "qty", el)}
                          id={`pi-qty-${line.key}`}
                          type="text"
                          inputMode="numeric"
                          aria-label="Received quantity"
                          aria-invalid={Boolean(errs.qty) || undefined}
                          className={`${cellInputClass(Boolean(errs.qty))} text-right tabular-nums`}
                          value={line.qty}
                          onChange={(event) =>
                            updateLine(line.key, { qty: event.target.value })
                          }
                        />
                        {errs.qty ? (
                          <p className="text-danger mt-0.5 text-right text-[10.5px]">
                            {errs.qty}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          id={`pi-dmg-${line.key}`}
                          type="text"
                          inputMode="numeric"
                          aria-label="Damaged quantity"
                          aria-invalid={
                            Boolean(errs.damagedQty || badDmg) || undefined
                          }
                          className={`${cellInputClass(Boolean(errs.damagedQty || badDmg))} text-right tabular-nums`}
                          value={line.damagedQty}
                          onChange={(event) =>
                            updateLine(line.key, {
                              damagedQty: event.target.value,
                            })
                          }
                        />
                        {errs.damagedQty ? (
                          <p className="text-danger mt-0.5 text-right text-[10.5px]">
                            {errs.damagedQty}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-1.5 py-3 text-right tabular-nums">
                        {variant ? (
                          <span
                            className={`text-[12.5px] font-semibold ${badDmg ? "text-danger" : ""}`}
                          >
                            {badDmg ? "!" : (comp?.acceptedQty ?? 0)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          id={`pi-cost-${line.key}`}
                          type="text"
                          inputMode="decimal"
                          placeholder="0.00"
                          aria-label="Unit cost"
                          aria-invalid={Boolean(errs.unitCost) || undefined}
                          className={`${cellInputClass(Boolean(errs.unitCost))} text-right tabular-nums`}
                          value={line.unitCost}
                          onChange={(event) =>
                            updateLine(line.key, {
                              unitCost: event.target.value,
                            })
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              addBlankLine(true);
                            }
                          }}
                        />
                        {errs.unitCost ? (
                          <p className="text-danger mt-0.5 text-right text-[10.5px]">
                            {errs.unitCost}
                          </p>
                        ) : comp?.hasCostVariance &&
                          variant?.defaultCost != null ? (
                          <p
                            className="text-warning mt-0.5 flex items-center justify-end gap-0.5 text-[10.5px] tabular-nums"
                            title={`Default cost is ${formatMoney(variant.defaultCost)}`}
                          >
                            <AlertTriangle
                              className="h-3 w-3 shrink-0"
                              aria-hidden="true"
                            />
                            {comp.costVariancePct != null &&
                            comp.costVariancePct > 0
                              ? "+"
                              : ""}
                            {comp.costVariancePct}%
                          </p>
                        ) : null}
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          id={`pi-sell-${line.key}`}
                          type="text"
                          inputMode="decimal"
                          placeholder="Default"
                          aria-label="Batch selling price"
                          aria-invalid={Boolean(errs.sellingPrice) || undefined}
                          className={`${cellInputClass(Boolean(errs.sellingPrice))} text-right tabular-nums`}
                          value={line.sellingPrice ?? ""}
                          onChange={(event) =>
                            updateLine(line.key, {
                              sellingPrice: event.target.value,
                            })
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              addBlankLine(true);
                            }
                          }}
                        />
                        {errs.sellingPrice ? (
                          <p className="text-danger mt-0.5 text-right text-[10.5px]">
                            {errs.sellingPrice}
                          </p>
                        ) : null}
                      </td>
                      {showLandedColumn ? (
                        <td className="text-muted-foreground px-1.5 py-3 text-right font-mono text-[11.5px] tabular-nums">
                          {variant && comp && comp.acceptedQty > 0
                            ? formatMoney(comp.landedUnitCost)
                            : "—"}
                        </td>
                      ) : null}
                      <td className="px-1.5 py-3 text-right font-medium tabular-nums">
                        {variant && comp ? formatMoney(comp.lineSubtotal) : "—"}
                      </td>
                      <td className="py-2 pr-3 pl-1 text-right">
                        <div className="flex items-center justify-end gap-0.5">
                          {variant ? (
                            <>
                              <button
                                type="button"
                                title="Split batch (duplicate line with blank batch)"
                                aria-label="Split batch"
                                onClick={() => splitBatchLine(line)}
                                className="text-muted-foreground hover:bg-surface-muted hover:text-foreground rounded p-1"
                              >
                                <CopyPlus
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                              <button
                                type="button"
                                title="Toggle manufactured date"
                                aria-label="Toggle manufactured date"
                                onClick={() =>
                                  setExpandedMfg((prev) => ({
                                    ...prev,
                                    [line.key]: !prev[line.key],
                                  }))
                                }
                                className={`hover:bg-surface-muted rounded px-1 py-0.5 text-[10.5px] font-medium ${
                                  showMfg
                                    ? "text-foreground"
                                    : "text-muted-foreground"
                                }`}
                              >
                                Mfg
                              </button>
                            </>
                          ) : null}
                          <button
                            type="button"
                            title={
                              lines.length === 1 ? "Clear line" : "Remove line"
                            }
                            aria-label={
                              lines.length === 1 ? "Clear line" : "Remove line"
                            }
                            disabled={lines.length === 1 && !line.variantId}
                            onClick={() => removeOrClearLine(line.key)}
                            className="text-muted-foreground hover:bg-danger-soft hover:text-danger rounded p-1 disabled:opacity-30"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile / tablet compact card list */}
          <div className="divide-border divide-y lg:hidden">
            {lines.map((line) => {
              const variant = variantById.get(line.variantId);
              const tracksBatch = variant?.trackBatches ?? false;
              const tracksExpiry = variant?.trackExpiry ?? false;
              const comp = totals.byLine[line.key];
              const errs = showErrors
                ? (validation.lineErrors[line.key] ?? {})
                : {};
              const isHighlighted = highlightedKey === line.key;

              return (
                <div
                  key={line.key}
                  ref={(el) => {
                    if (!rowRefs.current.get(line.key)) {
                      rowRefs.current.set(line.key, el);
                    }
                  }}
                  className={`space-y-3 p-4 ${isHighlighted ? "bg-accent-soft/60" : ""}`}
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <ProductCombobox
                        id={`pi-m-prod-${line.key}`}
                        variants={knownVariants}
                        selectedVariant={variant}
                        hasMoreVariants={hasMoreVariants}
                        invalid={Boolean(errs.variantId)}
                        onSelect={(next) =>
                          applySelectedVariant(line.key, next)
                        }
                        onRegisterVariants={registerVariants}
                      />
                    </div>
                    {variant ? (
                      <button
                        type="button"
                        aria-label="Split batch"
                        onClick={() => splitBatchLine(line)}
                        className="border-border hover:bg-surface-muted flex h-8 w-8 shrink-0 items-center justify-center rounded-md border"
                      >
                        <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      aria-label={
                        lines.length === 1 ? "Clear line" : "Remove line"
                      }
                      disabled={lines.length === 1 && !line.variantId}
                      onClick={() => removeOrClearLine(line.key)}
                      className="border-border text-muted-foreground hover:bg-danger-soft hover:text-danger flex h-8 w-8 shrink-0 items-center justify-center rounded-md border disabled:opacity-30"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <Field label="Qty" htmlFor={`pi-m-qty-${line.key}`}>
                      <input
                        id={`pi-m-qty-${line.key}`}
                        type="text"
                        inputMode="numeric"
                        className={`${cellInputClass(Boolean(errs.qty))} h-10 text-right tabular-nums`}
                        value={line.qty}
                        onChange={(event) =>
                          updateLine(line.key, { qty: event.target.value })
                        }
                      />
                      {errs.qty ? (
                        <p className="text-danger text-[11px]">{errs.qty}</p>
                      ) : null}
                    </Field>
                    <Field label="Damaged" htmlFor={`pi-m-dmg-${line.key}`}>
                      <input
                        id={`pi-m-dmg-${line.key}`}
                        type="text"
                        inputMode="numeric"
                        className={`${cellInputClass(Boolean(errs.damagedQty))} h-10 text-right tabular-nums`}
                        value={line.damagedQty}
                        onChange={(event) =>
                          updateLine(line.key, {
                            damagedQty: event.target.value,
                          })
                        }
                      />
                      {errs.damagedQty ? (
                        <p className="text-danger text-[11px]">
                          {errs.damagedQty}
                        </p>
                      ) : null}
                    </Field>
                    <Field label="Cost (₹)" htmlFor={`pi-m-cost-${line.key}`}>
                      <input
                        id={`pi-m-cost-${line.key}`}
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        className={`${cellInputClass(Boolean(errs.unitCost))} h-10 text-right tabular-nums`}
                        value={line.unitCost}
                        onChange={(event) =>
                          updateLine(line.key, { unitCost: event.target.value })
                        }
                      />
                      {errs.unitCost ? (
                        <p className="text-danger text-[11px]">
                          {errs.unitCost}
                        </p>
                      ) : null}
                    </Field>
                  </div>

                  <Field
                    label="Batch sell price (₹, opt.)"
                    htmlFor={`pi-m-sell-${line.key}`}
                  >
                    <input
                      id={`pi-m-sell-${line.key}`}
                      type="text"
                      inputMode="decimal"
                      placeholder="Default product price"
                      className={`${cellInputClass(Boolean(errs.sellingPrice))} h-10 text-right tabular-nums`}
                      value={line.sellingPrice ?? ""}
                      onChange={(event) =>
                        updateLine(line.key, {
                          sellingPrice: event.target.value,
                        })
                      }
                    />
                    {errs.sellingPrice ? (
                      <p className="text-danger text-[11px]">
                        {errs.sellingPrice}
                      </p>
                    ) : null}
                  </Field>

                  {variant && (tracksBatch || tracksExpiry) ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <Field
                        label={tracksBatch ? "Batch no." : "Batch (opt.)"}
                        htmlFor={`pi-m-batch-${line.key}`}
                      >
                        <input
                          id={`pi-m-batch-${line.key}`}
                          maxLength={80}
                          className={`${cellInputClass(Boolean(errs.batchNo))} h-10 font-mono`}
                          value={line.batchNo}
                          onChange={(event) =>
                            updateLine(line.key, {
                              batchNo: event.target.value,
                            })
                          }
                        />
                        {errs.batchNo ? (
                          <p className="text-danger text-[11px]">
                            {errs.batchNo}
                          </p>
                        ) : null}
                      </Field>
                      <Field
                        label={tracksExpiry ? "Expiry" : "Expiry (opt.)"}
                        htmlFor={`pi-m-exp-${line.key}`}
                      >
                        <input
                          id={`pi-m-exp-${line.key}`}
                          type="date"
                          className={`${cellInputClass(Boolean(errs.expiryDate))} h-10`}
                          value={line.expiryDate}
                          onChange={(event) =>
                            updateLine(line.key, {
                              expiryDate: event.target.value,
                            })
                          }
                        />
                        {errs.expiryDate ? (
                          <p className="text-danger text-[11px]">
                            {errs.expiryDate}
                          </p>
                        ) : null}
                      </Field>
                    </div>
                  ) : null}

                  {variant && comp ? (
                    <div className="text-muted-foreground flex items-center justify-between text-[12px]">
                      <span>
                        Accepted:{" "}
                        <strong className="text-foreground tabular-nums">
                          {comp.acceptedQty}
                        </strong>
                        {showLandedColumn && comp.acceptedQty > 0
                          ? ` · Landed ${formatMoney(comp.landedUnitCost)}/u`
                          : ""}
                      </span>
                      <span className="text-foreground font-semibold tabular-nums">
                        {formatMoney(comp.lineSubtotal)}
                      </span>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="border-border bg-surface-muted/40 flex items-center justify-between gap-2 border-t px-4 py-2 text-[12px]">
            <button
              type="button"
              onClick={() => addBlankLine(true)}
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 font-medium"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add another line
            </button>
            <span className="text-muted-foreground hidden text-[11.5px] sm:inline">
              Tip: press Enter in Cost to add a row · Ctrl/Cmd+S to save draft
            </span>
          </div>
        </section>

        {/* Client validation summary */}
        {showErrors && !validation.isValid ? (
          <div
            ref={errorSummaryRef}
            tabIndex={-1}
            role="alert"
            className="border-danger/25 bg-danger-soft text-danger rounded-md border px-3.5 py-2.5 text-[12.5px] outline-none"
          >
            <p className="font-medium">Fix these items before saving:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {validation.summary.map((msg) => (
                <li key={msg}>{msg}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <FormError error={state.error} correlationId={state.correlationId} />
      </div>

      {/* Sticky summary rail (desktop) */}
      <aside className="hidden lg:sticky lg:top-20 lg:block">
        <div className="bg-surface shadow-card space-y-4 rounded-lg border p-4">
          <div>
            <h2 className="text-[13px] font-semibold tracking-tight">
              Summary
            </h2>
            <p className="text-muted-foreground mt-0.5 text-[11.5px]">
              Live preview before saving.
            </p>
          </div>

          <dl className="space-y-2 text-[12.5px]">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Lines</dt>
              <dd className="tabular-nums">{totals.lineCount}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Units received</dt>
              <dd className="tabular-nums">{totals.totalQty} pcs</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Accepted (sellable)</dt>
              <dd className="text-success font-medium tabular-nums">
                {totals.totalAccepted} pcs
              </dd>
            </div>
            {totals.totalDamaged > 0 ? (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Damaged</dt>
                <dd className="text-warning font-medium tabular-nums">
                  {totals.totalDamaged} pcs
                </dd>
              </div>
            ) : null}
            <div className="border-border flex justify-between border-t pt-2">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular-nums">{formatMoney(totals.subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                Landed charges
                {totals.landedCharges > 0
                  ? ` (${header.landedCostMethod === "by_qty" ? "qty" : "val"})`
                  : ""}
              </dt>
              <dd className="tabular-nums">
                {formatMoney(totals.landedCharges)}
              </dd>
            </div>
            <div className="border-border flex justify-between border-t pt-2 text-[15px] font-semibold">
              <dt>Grand total</dt>
              <dd className="tabular-nums">{formatMoney(totals.grandTotal)}</dd>
            </div>
          </dl>

          <div className="space-y-2 pt-1">
            <button
              ref={postButtonRef}
              type="button"
              disabled={pending}
              onClick={() => triggerSubmit("post")}
              className={`${primaryButtonClass} w-full`}
            >
              {pending ? "Saving…" : "Save & post stock"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => triggerSubmit("draft")}
              className={`${secondaryButtonClass} w-full`}
            >
              Save draft
            </button>
          </div>

          <p className="text-muted-foreground text-[11px] leading-snug">
            Draft saves without moving stock. Posting increases inventory and
            updates moving-average cost atomically.
          </p>
        </div>
      </aside>

      {/* Mobile sticky footer */}
      <div className="bg-surface border-border shadow-raised fixed right-0 bottom-0 left-0 z-30 flex items-center justify-between gap-3 border-t px-4 py-3 lg:hidden">
        <div className="min-w-0">
          <p className="text-muted-foreground text-[11px]">
            {totals.lineCount} line{totals.lineCount === 1 ? "" : "s"} ·{" "}
            {totals.totalAccepted} acc
          </p>
          <p className="text-[15px] font-semibold tabular-nums">
            {formatMoney(totals.grandTotal)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => triggerSubmit("draft")}
            className={`${secondaryButtonClass} h-10`}
          >
            Draft
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => triggerSubmit("post")}
            className={`${primaryButtonClass} h-10`}
          >
            {pending ? "Saving…" : "Save & post"}
          </button>
        </div>
      </div>

      <PasteImportDialog
        open={pasteOpen}
        variants={knownVariants}
        onClose={() => setPasteOpen(false)}
        onImport={handlePasteImport}
      />

      {/* Save & post confirmation dialog */}
      {confirmPostOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-post-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setConfirmPostOpen(false);
              postButtonRef.current?.focus();
            }
          }}
        >
          <div className="bg-surface border-border shadow-raised w-full max-w-md space-y-4 rounded-lg border p-5">
            <div>
              <h2
                id="confirm-post-title"
                className="text-[15px] font-semibold tracking-tight"
              >
                Post purchase invoice to stock?
              </h2>
              <p className="text-muted-foreground mt-1 text-[12.5px]">
                This creates the invoice and posts stock in one step. Posted
                invoices cannot be edited (use a purchase return for
                corrections).
              </p>
            </div>

            <dl className="border-border bg-surface-muted/50 space-y-1.5 rounded-md border p-3 text-[12.5px]">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Supplier</dt>
                <dd className="truncate font-medium">
                  {selectedSupplier?.name ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Invoice ref</dt>
                <dd className="font-mono">{header.supplierInvoiceNo.trim()}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Location</dt>
                <dd>{selectedLocation?.name ?? "—"}</dd>
              </div>
              <div className="border-border flex justify-between gap-3 border-t pt-1.5">
                <dt className="text-muted-foreground">Sellable stock added</dt>
                <dd className="text-success font-semibold tabular-nums">
                  +{totals.totalAccepted} pcs
                </dd>
              </div>
              {totals.totalDamaged > 0 ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Damaged stock added</dt>
                  <dd className="text-warning font-semibold tabular-nums">
                    +{totals.totalDamaged} pcs
                  </dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Grand total</dt>
                <dd className="font-semibold tabular-nums">
                  {formatMoney(totals.grandTotal)}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmPostOpen(false);
                  postButtonRef.current?.focus();
                }}
                className={secondaryButtonClass}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmAndPost}
                className={primaryButtonClass}
              >
                Confirm &amp; post stock
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </form>
  );
}
