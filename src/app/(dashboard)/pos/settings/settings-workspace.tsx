"use client";

import { useActionState, useEffect, useState } from "react";
import { Bluetooth, CheckCircle2, Printer } from "lucide-react";
import { savePosSettingsAction, type FormState } from "@/modules/pos/actions";
import {
  getSavedBluetoothPrinter,
  hasNativePrinter,
  listPairedBluetoothPrinters,
  saveBluetoothPrinter,
  type PairedBluetoothPrinter,
} from "@/lib/capacitor/native-hardware";
import { invoiceThemes, type InvoiceTheme } from "@/modules/pos/schemas";
import type {
  PosLocation,
  PosSettings,
  SaleDetail,
} from "@/modules/pos/server";
import { ReceiptPrintView } from "@/components/pos/receipt-print-view";
import {
  DEFAULT_PRINT_FORMAT,
  PRINT_FORMATS,
  PRINT_FORMAT_STORAGE_KEY,
  parsePrintFormat,
  type PrintFormat,
} from "@/lib/pos-print";
import { Panel, PanelHeader } from "@/components/ui/panel";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  textareaClass,
} from "@/components/shared/form";

const initialState: FormState = {};

const THEME_META: Record<InvoiceTheme, { label: string; hint: string }> = {
  classic: {
    label: "Classic GST",
    hint: "Bordered BillBook grid & tax table",
  },
  modern: {
    label: "Modern Accent",
    hint: "Coloured header bar & zebra rows",
  },
  luxury: {
    label: "Luxury Boutique",
    hint: "Editorial serif & double border",
  },
  compact: {
    label: "Compact",
    hint: "Dense layout without MRP/Disc columns",
  },
};

const ACCENT_SWATCHES = [
  { label: "Charcoal", value: "#0f172a" },
  { label: "Rose", value: "#e11d48" },
  { label: "Gold", value: "#b45309" },
  { label: "Indigo", value: "#4f46e5" },
];

export function PosSettingsWorkspace({
  location,
  settings,
}: {
  location: PosLocation;
  settings: PosSettings | null;
}) {
  const [state, action, pending] = useActionState(
    savePosSettingsAction,
    initialState,
  );
  const [receiptHeader, setReceiptHeader] = useState(
    settings?.receiptHeader ?? "",
  );
  const [gstin, setGstin] = useState(settings?.gstin ?? "");
  const [phone, setPhone] = useState(settings?.phone ?? "");
  const [footerNote, setFooterNote] = useState(settings?.footerNote ?? "");
  const [upiId, setUpiId] = useState(settings?.upiId ?? "");
  const [upiPayeeName, setUpiPayeeName] = useState(
    settings?.upiPayeeName ?? "",
  );
  const [invoiceTheme, setInvoiceTheme] = useState<InvoiceTheme>(
    settings?.invoiceTheme ?? "classic",
  );
  const [invoiceAccent, setInvoiceAccent] = useState(
    settings?.invoiceAccent ?? "#0f172a",
  );
  const [invoiceTitle, setInvoiceTitle] = useState(
    settings?.invoiceTitle ?? "Tax Invoice",
  );
  const [showLogo, setShowLogo] = useState(settings?.showLogo ?? true);
  const [showMrpSavings, setShowMrpSavings] = useState(
    settings?.showMrpSavings ?? true,
  );
  const [showGstSplit, setShowGstSplit] = useState(
    settings?.showGstSplit ?? true,
  );
  const [showAssociate, setShowAssociate] = useState(
    settings?.showAssociate ?? true,
  );
  const [showAmountWords, setShowAmountWords] = useState(
    settings?.showAmountWords ?? true,
  );
  const [showUpiQr, setShowUpiQr] = useState(settings?.showUpiQr ?? true);
  const [termsText, setTermsText] = useState(settings?.termsText ?? "");
  const [bankDetails, setBankDetails] = useState(settings?.bankDetails ?? "");
  const [signatureLabel, setSignatureLabel] = useState(
    settings?.signatureLabel ?? "Authorised Signatory",
  );
  const [previewMode, setPreviewMode] = useState<"80mm" | "a5" | "a4">("a4");
  const [printFormat, setPrintFormat] =
    useState<PrintFormat>(DEFAULT_PRINT_FORMAT);
  const [nativePrinterSupported, setNativePrinterSupported] = useState(false);
  const [pairedPrinters, setPairedPrinters] = useState<
    PairedBluetoothPrinter[]
  >([]);
  const [savedPrinter, setSavedPrinter] =
    useState<PairedBluetoothPrinter | null>(null);
  const [btError, setBtError] = useState<string | null>(null);
  const [btLoading, setBtLoading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(PRINT_FORMAT_STORAGE_KEY);
        if (saved) setPrintFormat(parsePrintFormat(saved));
      } catch {
        // Ignore storage failures in private browsing.
      }
      setNativePrinterSupported(hasNativePrinter());
      setSavedPrinter(getSavedBluetoothPrinter());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function refreshPrinters() {
    setBtError(null);
    setBtLoading(true);
    try {
      const list = await listPairedBluetoothPrinters();
      setPairedPrinters(list);
      if (list.length === 0) {
        setBtError(
          "No paired Bluetooth devices found. Pair your printer in Android Bluetooth settings first.",
        );
      }
    } catch (err) {
      setBtError(
        err instanceof Error ? err.message : "Could not list paired printers.",
      );
    } finally {
      setBtLoading(false);
    }
  }

  function updatePrintFormat(next: PrintFormat) {
    setPrintFormat(next);
    try {
      window.localStorage.setItem(PRINT_FORMAT_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures in private browsing.
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)] lg:items-start">
        <Panel>
          <PanelHeader
            title="Receipt details"
            description={
              settings
                ? "Printed on every thermal receipt and BillBook invoice at this branch."
                : "No settings saved yet. The branch name is used as the receipt header until you save."
            }
          />
          <form action={action} className="space-y-4 px-4 py-4 sm:px-5">
            <input type="hidden" name="locationId" value={location.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Receipt header" htmlFor="receipt-header">
                <input
                  id="receipt-header"
                  name="receiptHeader"
                  maxLength={120}
                  value={receiptHeader}
                  onChange={(event) => setReceiptHeader(event.target.value)}
                  placeholder="THE MAKEUP STORE"
                  className={inputClass}
                />
              </Field>
              <Field label="GSTIN" htmlFor="receipt-gstin">
                <input
                  id="receipt-gstin"
                  name="gstin"
                  maxLength={20}
                  value={gstin}
                  onChange={(event) => setGstin(event.target.value)}
                  placeholder="14AAAAA0000A1Z5"
                  className={`${inputClass} font-mono uppercase`}
                />
              </Field>
              <Field label="Phone" htmlFor="receipt-phone">
                <input
                  id="receipt-phone"
                  name="phone"
                  maxLength={20}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="+91 98765 43210"
                  className={inputClass}
                />
              </Field>
              <Field label="Footer note" htmlFor="receipt-footer">
                <textarea
                  id="receipt-footer"
                  name="footerNote"
                  maxLength={200}
                  value={footerNote}
                  onChange={(event) => setFooterNote(event.target.value)}
                  placeholder="Thank you for shopping with us!"
                  className={textareaClass}
                />
              </Field>
              <Field
                label="UPI ID (Customer display QR)"
                htmlFor="receipt-upi-id"
              >
                <input
                  id="receipt-upi-id"
                  name="upiId"
                  maxLength={100}
                  value={upiId}
                  onChange={(event) => setUpiId(event.target.value)}
                  placeholder="themakeupstore@icici"
                  className={`${inputClass} font-mono`}
                />
              </Field>
              <Field
                label="UPI Payee Name (optional)"
                htmlFor="receipt-upi-name"
              >
                <input
                  id="receipt-upi-name"
                  name="upiPayeeName"
                  maxLength={80}
                  value={upiPayeeName}
                  onChange={(event) => setUpiPayeeName(event.target.value)}
                  placeholder="THE MAKEUP STORE"
                  className={inputClass}
                />
              </Field>
            </div>

            <div className="border-border space-y-4 border-t pt-4">
              <p className="text-[12.5px] font-semibold">
                BillBook Invoice Theme &amp; Content (A4 / A5)
              </p>
              <input type="hidden" name="invoiceTheme" value={invoiceTheme} />
              <div className="grid gap-2 sm:grid-cols-2">
                {invoiceThemes.map((t) => {
                  const active = invoiceTheme === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setInvoiceTheme(t)}
                      className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                        active
                          ? "border-accent bg-accent-soft/50"
                          : "border-border bg-surface hover:bg-surface-muted"
                      }`}
                    >
                      <span className="block text-[12.5px] font-semibold">
                        {THEME_META[t].label}
                      </span>
                      <span className="text-muted-foreground block text-[11px]">
                        {THEME_META[t].hint}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Invoice Title" htmlFor="invoice-title">
                  <input
                    id="invoice-title"
                    name="invoiceTitle"
                    maxLength={60}
                    value={invoiceTitle}
                    onChange={(e) => setInvoiceTitle(e.target.value)}
                    placeholder="Tax Invoice"
                    className={inputClass}
                  />
                </Field>
                <Field label="Accent Colour" htmlFor="invoice-accent">
                  <div className="flex items-center gap-2">
                    <input
                      type="hidden"
                      name="invoiceAccent"
                      value={invoiceAccent}
                    />
                    {ACCENT_SWATCHES.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        onClick={() => setInvoiceAccent(s.value)}
                        title={s.label}
                        className={`size-7 rounded-full border-2 ${
                          invoiceAccent === s.value
                            ? "border-foreground scale-110"
                            : "border-transparent"
                        }`}
                        style={{ backgroundColor: s.value }}
                      />
                    ))}
                  </div>
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[12.5px] sm:grid-cols-3">
                {[
                  {
                    name: "showLogo",
                    label: "Store logo",
                    checked: showLogo,
                    set: setShowLogo,
                  },
                  {
                    name: "showMrpSavings",
                    label: "MRP & savings",
                    checked: showMrpSavings,
                    set: setShowMrpSavings,
                  },
                  {
                    name: "showGstSplit",
                    label: "CGST / SGST split",
                    checked: showGstSplit,
                    set: setShowGstSplit,
                  },
                  {
                    name: "showAssociate",
                    label: "Sales associate",
                    checked: showAssociate,
                    set: setShowAssociate,
                  },
                  {
                    name: "showAmountWords",
                    label: "Amount in words",
                    checked: showAmountWords,
                    set: setShowAmountWords,
                  },
                  {
                    name: "showUpiQr",
                    label: "UPI Pay QR",
                    checked: showUpiQr,
                    set: setShowUpiQr,
                  },
                ].map((opt) => (
                  <label
                    key={opt.name}
                    className="border-border flex items-center gap-2 rounded-md border px-2.5 py-2"
                  >
                    <input
                      type="checkbox"
                      name={opt.name}
                      checked={opt.checked}
                      onChange={(e) => opt.set(e.target.checked)}
                      className="border-border accent-accent size-4 rounded"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Terms & Conditions" htmlFor="terms-text">
                  <textarea
                    id="terms-text"
                    name="termsText"
                    maxLength={600}
                    value={termsText}
                    onChange={(e) => setTermsText(e.target.value)}
                    placeholder="Opened cosmetics cannot be exchanged."
                    className={textareaClass}
                  />
                </Field>
                <Field label="Bank Details (optional)" htmlFor="bank-details">
                  <textarea
                    id="bank-details"
                    name="bankDetails"
                    maxLength={400}
                    value={bankDetails}
                    onChange={(e) => setBankDetails(e.target.value)}
                    placeholder="HDFC Bank · A/C 123456789 · IFSC HDFC0001234"
                    className={textareaClass}
                  />
                </Field>
              </div>

              <Field label="Signature Label" htmlFor="signature-label">
                <input
                  id="signature-label"
                  name="signatureLabel"
                  maxLength={80}
                  value={signatureLabel}
                  onChange={(e) => setSignatureLabel(e.target.value)}
                  placeholder="Authorised Signatory"
                  className={inputClass}
                />
              </Field>
            </div>
            <FormError
              error={state.error}
              correlationId={state.correlationId}
            />
            {state.ok && !state.error ? (
              <p
                role="status"
                className="text-success flex items-center gap-1.5 text-[12.5px] font-medium"
              >
                <CheckCircle2 className="size-4 shrink-0" aria-hidden />
                Receipt settings saved.
              </p>
            ) : null}
            <button
              type="submit"
              disabled={pending}
              className={primaryButtonClass}
            >
              {pending ? "Saving…" : "Save receipt settings"}
            </button>
          </form>
        </Panel>

        <Panel>
          <PanelHeader
            title="Default print size (this counter)"
            description="Saved per browser so each terminal uses its connected printer."
          />
          <div className="grid gap-2 px-4 py-4 sm:grid-cols-2 sm:px-5">
            {PRINT_FORMATS.map((item) => {
              const active = item.id === printFormat;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => updatePrintFormat(item.id)}
                  aria-pressed={active}
                  className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? "border-accent bg-accent-soft/50 text-foreground"
                      : "border-border bg-surface hover:bg-surface-muted"
                  }`}
                >
                  <Printer
                    className={`mt-0.5 size-4 shrink-0 ${active ? "text-accent" : "text-muted-foreground"}`}
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-semibold">
                      {item.label}
                    </span>
                    <span className="text-muted-foreground block text-[11px]">
                      {item.hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {nativePrinterSupported ? (
            <div className="border-border border-t px-4 py-4 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                    <Bluetooth className="text-accent size-3.5" aria-hidden />
                    Bluetooth thermal printer (Android)
                  </p>
                  <p className="text-muted-foreground text-[11.5px]">
                    {savedPrinter
                      ? `Selected: ${savedPrinter.name} (${savedPrinter.address})`
                      : "No printer selected — uses system print dialog."}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {savedPrinter ? (
                    <button
                      type="button"
                      onClick={() => {
                        saveBluetoothPrinter(null);
                        setSavedPrinter(null);
                      }}
                      className="border-border hover:bg-surface-muted rounded-md border px-2.5 py-1.5 text-[12px]"
                    >
                      Clear
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={refreshPrinters}
                    disabled={btLoading}
                    className="border-border bg-surface-muted hover:bg-surface rounded-md border px-2.5 py-1.5 text-[12px] font-medium"
                  >
                    {btLoading ? "Scanning…" : "Find paired printers"}
                  </button>
                </div>
              </div>
              {btError ? (
                <p className="text-danger mt-2 text-[11.5px]">{btError}</p>
              ) : null}
              {pairedPrinters.length > 0 ? (
                <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                  {pairedPrinters.map((p) => {
                    const selected = savedPrinter?.address === p.address;
                    return (
                      <button
                        key={p.address}
                        type="button"
                        onClick={() => {
                          saveBluetoothPrinter(p);
                          setSavedPrinter(p);
                        }}
                        className={`rounded-md border px-3 py-2 text-left text-[12px] ${
                          selected
                            ? "border-accent bg-accent-soft/50 font-semibold"
                            : "border-border hover:bg-surface-muted"
                        }`}
                      >
                        <div>{p.name}</div>
                        <div className="text-muted-foreground font-mono text-[11px]">
                          {p.address}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}
        </Panel>
      </div>

      <Panel>
        <PanelHeader
          title="Live receipt preview"
          description="Updates as you edit."
          actions={
            <div className="border-border bg-surface-muted inline-flex rounded-md border p-0.5 text-[11.5px] font-medium">
              <button
                type="button"
                onClick={() => setPreviewMode("80mm")}
                className={`rounded px-2 py-1 transition-colors ${
                  previewMode === "80mm"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                80mm Thermal
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode("a5")}
                className={`rounded px-2 py-1 transition-colors ${
                  previewMode === "a5"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                A5 BillBook
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode("a4")}
                className={`rounded px-2 py-1 transition-colors ${
                  previewMode === "a4"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                A4 BillBook
              </button>
            </div>
          }
        />
        <div className="bg-surface-muted/50 overflow-x-auto px-4 py-5 sm:px-5">
          <div className="mx-auto w-fit shadow-sm">
            <ReceiptPrintView
              format={previewMode}
              settings={{
                locationId: location.id,
                receiptHeader: receiptHeader.trim() || null,
                gstin: gstin.trim() || null,
                phone: phone.trim() || null,
                footerNote: footerNote.trim() || null,
                upiId: upiId.trim() || null,
                upiPayeeName: upiPayeeName.trim() || null,
                invoiceTheme,
                invoiceAccent,
                invoiceTitle: invoiceTitle.trim() || "Tax Invoice",
                showLogo,
                showMrpSavings,
                showGstSplit,
                showAssociate,
                showAmountWords,
                showUpiQr,
                termsText: termsText.trim() || null,
                bankDetails: bankDetails.trim() || null,
                signatureLabel: signatureLabel.trim() || "Authorised Signatory",
              }}
              sale={
                {
                  id: "preview",
                  saleNo: "POS-000124",
                  status: "completed",
                  locationId: location.id,
                  shiftId: "preview-shift",
                  customerId: null,
                  customerExternalId: null,
                  customerName: "Priya Sharma",
                  customerPhone: "9876543210",
                  customerGstin: null,
                  salesAssociateId: null,
                  salesAssociateName: "Ananya",
                  billDiscountType: "none",
                  billDiscountValue: 0,
                  billDiscountAmount: 0,
                  extraChargeAmount: 0,
                  extraChargeLabel: null,
                  notes: null,
                  taxableTotal: 973.73,
                  gstTotal: 175.27,
                  discountTotal: 50,
                  grandTotal: 1149,
                  paidTotal: 1149,
                  dueTotal: 0,
                  soldBy: "preview",
                  createdAt: "2026-12-25T08:00:00Z",
                  voidedAt: null,
                  voidReason: null,
                  location: {
                    code: location.code,
                    name: location.name,
                    address: location.address,
                  },
                  lines: [
                    {
                      id: "line-1",
                      variantId: "v1",
                      sku: "MUS-001042",
                      productName: "Velvet Matte Lipstick",
                      variantName: "Ruby Kiss",
                      hsnCode: "3304",
                      gstRate: 18,
                      qty: 1,
                      mrp: 549,
                      unitPrice: 499,
                      discountAmount: 50,
                      taxableValue: 422.88,
                      gstAmount: 76.12,
                      lineTotal: 499,
                      costAmount: 250,
                      priceOverride: false,
                      returnedQty: 0,
                      refundedAmount: 0,
                    },
                    {
                      id: "line-2",
                      variantId: "v2",
                      sku: "MUS-002118",
                      productName: "Hydra Setting Mist",
                      variantName: "Hydra Setting Mist",
                      hsnCode: "3304",
                      gstRate: 18,
                      qty: 1,
                      mrp: 650,
                      unitPrice: 650,
                      discountAmount: 0,
                      taxableValue: 550.85,
                      gstAmount: 99.15,
                      lineTotal: 650,
                      costAmount: 320,
                      priceOverride: false,
                      returnedQty: 0,
                      refundedAmount: 0,
                    },
                  ],
                  tenders: [
                    {
                      id: "t1",
                      method: "upi",
                      amount: 1149,
                      reference: "UPI-REF-4821",
                    },
                  ],
                  returns: [],
                  returnedTotal: 0,
                } satisfies SaleDetail
              }
            />
          </div>
        </div>
      </Panel>
    </div>
  );
}
