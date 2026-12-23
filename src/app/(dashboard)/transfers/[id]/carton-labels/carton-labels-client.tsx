"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Printer } from "lucide-react";
import { inputClass, primaryButtonClass } from "@/components/shared/form";

export function CartonLabelsClient({
  transferNo,
  fromCode,
  fromName,
  toCode,
  toName,
  skuCount,
  totalUnits,
}: {
  transferNo: string;
  fromCode: string;
  fromName: string;
  toCode: string;
  toName: string;
  skuCount: number;
  totalUnits: number;
}) {
  const [cartons, setCartons] = useState(1);
  const [qrUrl, setQrUrl] = useState<string>("");

  useEffect(() => {
    QRCode.toDataURL(transferNo, { width: 120, margin: 1 })
      .then(setQrUrl)
      .catch(() => setQrUrl(""));
  }, [transferNo]);

  return (
    <div className="space-y-4">
      <div className="no-print border-border bg-surface flex flex-wrap items-end justify-between gap-3 rounded-lg border p-4">
        <div className="flex items-center gap-3">
          <label
            htmlFor="carton-count"
            className="text-[12.5px] font-medium whitespace-nowrap"
          >
            Number of cartons
          </label>
          <input
            id="carton-count"
            type="number"
            min={1}
            max={50}
            value={cartons}
            onChange={(e) =>
              setCartons(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
            }
            className={`${inputClass} h-9 w-20 text-right`}
          />
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className={primaryButtonClass}
        >
          <Printer className="mr-1.5 inline size-4" aria-hidden />
          Print {cartons} label{cartons === 1 ? "" : "s"}
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        {Array.from({ length: cartons }, (_, idx) => (
          <div
            key={idx}
            className="border-border bg-surface flex break-inside-avoid items-center justify-between gap-4 rounded-lg border p-4 print:border-black/40"
          >
            <div className="min-w-0 space-y-1">
              <p className="text-muted-foreground text-[10.5px] font-semibold tracking-wider uppercase">
                THE MAKEUP STORE · TRANSFER CARTON
              </p>
              <p className="font-mono text-[16px] font-bold">{transferNo}</p>
              <p className="text-[13px] font-semibold">
                {fromCode} → {toCode}
              </p>
              <p className="text-muted-foreground truncate text-[11.5px]">
                {fromName} to {toName}
              </p>
              <p className="text-[12px] font-medium">
                Box {idx + 1} of {cartons} · {skuCount} SKU(s) · {totalUnits}{" "}
                units
              </p>
            </div>
            {qrUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrUrl}
                alt={`QR for ${transferNo}`}
                className="size-24 shrink-0"
              />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
