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
import type { PosLocation, PosSettings } from "@/modules/pos/server";
import {
  DEFAULT_PRINT_FORMAT,
  PRINT_FORMATS,
  PRINT_FORMAT_STORAGE_KEY,
  parsePrintFormat,
  type PrintFormat,
} from "@/lib/pos-print";
import { formatMoney } from "@/lib/format";
import { Panel, PanelHeader } from "@/components/ui/panel";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  textareaClass,
} from "@/components/shared/form";

const initialState: FormState = {};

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
  const [previewMode, setPreviewMode] = useState<"80mm" | "a5">("80mm");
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

  const effectiveHeader = receiptHeader.trim() || location.name;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start">
      <div className="space-y-5">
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
            </div>
          }
        />
        <div className="bg-surface-muted/50 px-4 py-5 sm:px-5">
          {previewMode === "80mm" ? (
            <div className="mx-auto max-w-[270px] rounded border border-black/15 bg-white p-3.5 text-[11px] leading-snug text-black shadow-sm">
              <div className="border-b border-dashed border-black/35 pb-2 text-center">
                <p className="text-[13px] font-bold">{effectiveHeader}</p>
                {location.address ? (
                  <p className="mt-0.5 text-[9.5px] text-black/75">
                    {location.address}
                  </p>
                ) : null}
                {phone.trim() ? (
                  <p className="text-[9.5px] text-black/75">
                    Ph: {phone.trim()}
                  </p>
                ) : null}
                {gstin.trim() ? (
                  <p className="text-[9.5px] text-black/75">
                    GSTIN: {gstin.trim().toUpperCase()}
                  </p>
                ) : null}
                <p className="mt-1 text-[9px] font-semibold tracking-wider uppercase">
                  Tax Invoice
                </p>
              </div>
              <div className="space-y-0.5 border-b border-dashed border-black/35 py-1.5 text-[9.5px]">
                <div className="flex justify-between">
                  <span>Bill:</span>
                  <span className="font-mono font-semibold">POS-000124</span>
                </div>
                <div className="flex justify-between">
                  <span>Customer:</span>
                  <span>Walk-in</span>
                </div>
              </div>
              <div className="space-y-1 border-b border-dashed border-black/35 py-1.5 text-[10px]">
                <div className="flex justify-between">
                  <span>Velvet Matte Lipstick × 1</span>
                  <span className="tabular-nums">{formatMoney(499)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Hydra Setting Mist × 1</span>
                  <span className="tabular-nums">{formatMoney(650)}</span>
                </div>
              </div>
              <div className="flex justify-between border-b border-dashed border-black/35 py-1.5 text-[12px] font-bold tabular-nums">
                <span>TOTAL</span>
                <span>{formatMoney(1149)}</span>
              </div>
              <p className="pt-2 text-center text-[9.5px] text-black/75">
                {footerNote.trim() || "Thank you for shopping with us!"}
              </p>
            </div>
          ) : (
            <div className="mx-auto max-w-sm rounded border border-black/40 bg-white text-[10.5px] leading-snug text-black shadow-sm">
              <div className="flex items-center justify-between border-b border-black/40 bg-black/[0.04] px-2.5 py-1">
                <span className="text-[10px] font-bold tracking-wider uppercase">
                  Tax Invoice
                </span>
                <span className="text-[9.5px] text-black/70">
                  Original for Recipient
                </span>
              </div>
              <div className="grid grid-cols-2 border-b border-black/40">
                <div className="border-r border-black/40 p-2">
                  <p className="text-[12px] font-bold">{effectiveHeader}</p>
                  {location.address ? (
                    <p className="mt-0.5 text-[9.5px] text-black/75">
                      {location.address}
                    </p>
                  ) : null}
                  {phone.trim() ? (
                    <p className="text-[9.5px] text-black/75">
                      Ph: {phone.trim()}
                    </p>
                  ) : null}
                  {gstin.trim() ? (
                    <p className="font-mono text-[9.5px] text-black/80">
                      GSTIN: {gstin.trim().toUpperCase()}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-0.5 p-2 text-[9.5px]">
                  <div className="flex justify-between">
                    <span className="text-black/70">Invoice:</span>
                    <span className="font-mono font-bold">POS-000124</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-black/70">Branch:</span>
                    <span>{location.code}</span>
                  </div>
                </div>
              </div>
              <div className="border-b border-black/40 px-2.5 py-2 text-[10px]">
                <div className="flex justify-between">
                  <span>1. Velvet Matte Lipstick (×1)</span>
                  <span className="tabular-nums">{formatMoney(499)}</span>
                </div>
                <div className="mt-1 flex justify-between font-bold tabular-nums">
                  <span>Grand Total</span>
                  <span>{formatMoney(499)}</span>
                </div>
              </div>
              <div className="flex items-center justify-between px-2.5 py-1.5 text-[9.5px] text-black/75">
                <span className="truncate">
                  {footerNote.trim() || "Thank you for your business!"}
                </span>
                <span className="shrink-0">Authorized Signatory</span>
              </div>
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}
