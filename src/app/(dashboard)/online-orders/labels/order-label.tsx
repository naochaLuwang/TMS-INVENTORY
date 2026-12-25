"use client";

import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import { PackageCheck, Truck } from "lucide-react";
import { formatMoney } from "@/lib/format";
import type { OrderLabelModel } from "@/modules/integrations/order-label";

/**
 * 4in × 6in shipping label. Black-on-white only so thermal printers and
 * grayscale print stay legible; `.label-page` owns the page sizing.
 */
export function OrderLabel({
  model,
  qrDataUrl,
}: {
  model: OrderLabelModel;
  qrDataUrl: string;
}) {
  const barcodeRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!barcodeRef.current) return;
    try {
      JsBarcode(barcodeRef.current, model.barcodeValue, {
        format: "CODE128",
        displayValue: false,
        height: 34,
        width: 1.5,
        margin: 0,
        background: "transparent",
        lineColor: "#000000",
      });
    } catch {
      // A malformed ref must never break printing; the text ref stays visible.
    }
  }, [model.barcodeValue]);

  const TypeIcon = model.typeLabel === "PICKUP" ? PackageCheck : Truck;

  return (
    <div className="order-label flex h-full flex-col text-black">
      <div className="mb-2 flex items-start justify-between border-b border-black pb-2">
        <div>
          <p className="text-[15px] leading-none font-black tracking-tight uppercase">
            The Makeup Store
          </p>
          <p className="mt-0.5 text-[7.5px] font-semibold tracking-[0.2em] uppercase">
            Wangkhei
          </p>
          <p className="mt-1 text-[7px] leading-tight">
            Wangkhei Angom Leikai
            <br />
            Manipur 795005
          </p>
        </div>
        <div className="text-right text-[7px] leading-tight">
          <p className="font-bold">FROM:</p>
          <p>THE MAKEUP STORE</p>
          <p>Wangkhei Angom Leikai</p>
          <p>Imphal, Manipur 795005</p>
          <p>+91-8794833630</p>
        </div>
      </div>

      <div className="mb-2 flex items-center justify-between border-b border-black pb-2">
        <div>
          <p className="text-[7px] font-bold tracking-wider uppercase">
            Order ref
          </p>
          <p className="font-mono text-[15px] font-black tracking-wider">
            {model.ref}
          </p>
          <p className="mt-0.5 font-mono text-[7px]">{model.createdLabel}</p>
        </div>
        <div className="flex flex-col items-end gap-0.5">
          <svg ref={barcodeRef} className="h-[34px] w-[150px]" />
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt="Scan to track this order"
              className="size-[52px]"
            />
          ) : null}
          <p className="text-[6px] font-semibold">Scan to Track</p>
        </div>
      </div>

      <div className="mb-2 flex items-center border-b border-black pb-2">
        <div className="flex items-center gap-1.5">
          <TypeIcon className="size-4" aria-hidden />
          <span className="text-[9px] font-black tracking-wider uppercase">
            {model.typeLabel}
          </span>
        </div>
      </div>

      <div className="mb-2 border-b border-black pb-2">
        <p className="text-[7px] font-bold tracking-wider uppercase">
          {model.typeLabel === "PICKUP" ? "Pickup for" : "Ship to"}
        </p>
        <p className="mt-0.5 text-[14px] leading-tight font-black tracking-tight">
          {model.customerName}
        </p>
        {model.phone ? (
          <p className="mt-0.5 text-[11.5px] font-black">{model.phone}</p>
        ) : null}
        <p className="mt-1 text-[9.5px] leading-snug font-bold">
          {model.addressLines.map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </p>
      </div>

      <div className="flex flex-1 flex-col justify-center">
        {model.prepaid ? (
          <div className="border-2 border-black py-2.5 text-center">
            <p className="text-[7px] font-bold tracking-[0.3em] uppercase">
              Payment
            </p>
            <p className="mt-1 text-[26px] leading-none font-black tracking-tight uppercase">
              Prepaid
            </p>
            <p className="mt-1.5 text-[7px] font-semibold tracking-widest uppercase">
              {model.paymentNote}
            </p>
          </div>
        ) : (
          <div className="border-2 border-black py-2.5 text-center">
            <p className="text-[7px] font-bold tracking-[0.3em] uppercase">
              Amount to Collect
            </p>
            <p className="mt-1 text-[30px] leading-none font-black tracking-tight">
              {formatMoney(model.collectAmount)}
            </p>
            <p className="mt-1.5 text-[7px] font-semibold tracking-widest uppercase">
              {model.paymentNote}
            </p>
          </div>
        )}
      </div>

      <div className="flex items-end justify-between border-t border-black pt-1.5 text-[7px] font-semibold">
        <span>Secure Record</span>
        <span className="text-right leading-tight">
          {model.websiteHost ? (
            <span className="block">{model.websiteHost}</span>
          ) : null}
          <span className="block font-bold">Ref: {model.ref}</span>
        </span>
      </div>
    </div>
  );
}
