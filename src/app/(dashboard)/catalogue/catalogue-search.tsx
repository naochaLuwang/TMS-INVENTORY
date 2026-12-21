"use client";

import { useRef, useState } from "react";
import { Camera, Search, X } from "lucide-react";
import { BarcodeScanner } from "@/components/shared/barcode-scanner";
import { inputClass } from "@/components/shared/form";

export function CatalogueSearch({
  defaultValue,
  id = "catalogue-search",
}: {
  defaultValue: string;
  id?: string;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const panelId = `${id}-scanner`;

  function useScan(value: string) {
    if (searchRef.current) searchRef.current.value = value;
    setScanOpen(false);
    searchRef.current?.form?.requestSubmit();
  }

  return (
    <div className="w-full space-y-2">
      <div className="relative">
        <label
          htmlFor={id}
          className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
        >
          Search
        </label>
        <div className="relative mt-1.5">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
            aria-hidden
          />
          <input
            ref={searchRef}
            id={id}
            name="q"
            type="search"
            defaultValue={defaultValue}
            placeholder="SKU, product, shade or barcode"
            className={`${inputClass} pr-10 pl-8`}
          />
          <button
            type="button"
            onClick={() => setScanOpen((open) => !open)}
            aria-expanded={scanOpen}
            aria-controls={panelId}
            aria-label={scanOpen ? "Close barcode scanner" : "Scan barcode"}
            title={scanOpen ? "Close barcode scanner" : "Scan barcode"}
            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded"
          >
            <Camera className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      {scanOpen ? (
        <div
          id={panelId}
          className="border-border bg-surface-muted rounded-md border p-3"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[12px] font-medium">Scan a barcode</p>
            <button
              type="button"
              onClick={() => setScanOpen(false)}
              aria-label="Close barcode scanner"
              className="text-muted-foreground hover:text-foreground rounded p-1"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
          <BarcodeScanner
            onScan={useScan}
            id={`${id}-barcode`}
            label="Camera, keyboard wedge or manual barcode"
          />
        </div>
      ) : null}
    </div>
  );
}
