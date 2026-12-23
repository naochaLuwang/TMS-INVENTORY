"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import type { PosSettings, SaleDetail } from "@/modules/pos/server";
import {
  getSavedBluetoothPrinter,
  hasNativePrinter,
  printEscPosToBluetooth,
} from "@/lib/capacitor/native-hardware";
import { buildEscPosReceiptBase64 } from "@/lib/pos-escpos";
import {
  DEFAULT_PRINT_FORMAT,
  PRINT_FORMATS,
  PRINT_FORMAT_STORAGE_KEY,
  parsePrintFormat,
  type PrintFormat,
} from "@/lib/pos-print";

export function PrintButton({
  saleId,
  sale,
  settings,
  autoPrintFormat,
}: {
  saleId: string;
  sale?: SaleDetail;
  settings?: PosSettings | null;
  autoPrintFormat?: PrintFormat | null;
}) {
  const [format, setFormat] = useState<PrintFormat>(() => {
    if (autoPrintFormat) return autoPrintFormat;
    if (typeof window === "undefined") return DEFAULT_PRINT_FORMAT;
    return parsePrintFormat(
      window.localStorage.getItem(PRINT_FORMAT_STORAGE_KEY),
    );
  });
  const [printing, setPrinting] = useState(false);
  const [btError, setBtError] = useState<string | null>(null);
  const autoPrintedRef = useRef(false);

  const printInFormat = useCallback(
    async (targetFormat: PrintFormat) => {
      setBtError(null);
      const savedPrinter = getSavedBluetoothPrinter();
      if (
        hasNativePrinter() &&
        savedPrinter &&
        sale &&
        (targetFormat === "58mm" || targetFormat === "80mm")
      ) {
        setPrinting(true);
        try {
          const base64 = buildEscPosReceiptBase64(
            sale,
            settings ?? null,
            targetFormat,
          );
          await printEscPosToBluetooth({
            address: savedPrinter.address,
            base64,
          });
          setPrinting(false);
          return;
        } catch (err) {
          setBtError(
            err instanceof Error
              ? err.message
              : "Bluetooth print failed — falling back to system print.",
          );
        }
      }

      setPrinting(true);
      const url = `/pos/sales/${saleId}/print?format=${targetFormat}`;
      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      iframe.setAttribute("aria-hidden", "true");
      iframe.src = url;

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        setPrinting(false);
        window.setTimeout(() => {
          iframe.remove();
        }, 1000);
      };

      iframe.onload = () => {
        try {
          const win = iframe.contentWindow;
          if (!win) {
            window.open(`${url}&autoprint=1`, "_blank", "noopener");
            cleanup();
            return;
          }
          win.addEventListener("afterprint", cleanup, { once: true });
          window.setTimeout(() => {
            win.focus();
            win.print();
          }, 120);
          window.setTimeout(cleanup, 15000);
        } catch {
          window.open(`${url}&autoprint=1`, "_blank", "noopener");
          cleanup();
        }
      };

      document.body.appendChild(iframe);
    },
    [saleId, sale, settings],
  );

  useEffect(() => {
    if (!autoPrintFormat || autoPrintedRef.current) return;
    autoPrintedRef.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("autoprint");
    window.history.replaceState({}, "", url.toString());
    const timer = window.setTimeout(() => {
      printInFormat(autoPrintFormat);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [autoPrintFormat, printInFormat]);

  function onFormatChange(next: PrintFormat) {
    setFormat(next);
    try {
      window.localStorage.setItem(PRINT_FORMAT_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures in private browsing.
    }
  }

  return (
    <div className="no-print flex flex-wrap items-center gap-1.5">
      <label htmlFor="sale-print-format" className="sr-only">
        Print format
      </label>
      <select
        id="sale-print-format"
        value={format}
        onChange={(event) =>
          onFormatChange(parsePrintFormat(event.target.value))
        }
        className="border-border bg-surface h-9 rounded-md border px-2.5 text-[12.5px] font-medium"
      >
        {PRINT_FORMATS.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={printing}
        onClick={() => printInFormat(format)}
        className="border-border bg-surface hover:bg-surface-muted inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium transition-colors disabled:opacity-50"
      >
        <Printer className="size-3.5" aria-hidden />
        {printing ? "Preparing…" : "Print"}
      </button>
      <Link
        href={`/pos/sales/${saleId}/print?format=${format}`}
        className="text-muted-foreground hover:text-foreground px-1.5 text-[12px] underline-offset-2 hover:underline"
      >
        Preview
      </Link>
      {btError ? (
        <span className="text-danger text-[11.5px]">{btError}</span>
      ) : null}
    </div>
  );
}
