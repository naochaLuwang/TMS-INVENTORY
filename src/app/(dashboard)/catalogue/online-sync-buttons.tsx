"use client";

import { useState, useTransition } from "react";
import { Power, RefreshCw, UploadCloud } from "lucide-react";
import {
  pushOnlineStockAction,
  syncOnlineProductsAction,
  toggleOnlineAutoPushAction,
  type OnlineSyncActionState,
} from "@/modules/integrations/online-sync-actions";
import { secondaryLinkClass } from "@/components/shared/form";

export function OnlineSyncButtons({
  autoPushEnabled: initialAutoPush,
}: {
  autoPushEnabled: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [autoPush, setAutoPush] = useState(initialAutoPush);
  const [result, setResult] = useState<OnlineSyncActionState | null>(null);

  function handleProductSync() {
    setResult(null);
    startTransition(async () => {
      const res = await syncOnlineProductsAction();
      setResult(res);
    });
  }

  function handleStockPush() {
    setResult(null);
    startTransition(async () => {
      const res = await pushOnlineStockAction();
      setResult(res);
    });
  }

  function handleToggleAutoPush() {
    const next = !autoPush;
    setResult(null);
    startTransition(async () => {
      const res = await toggleOnlineAutoPushAction(next);
      if (res.ok) {
        setAutoPush(next);
      } else {
        setResult(res);
      }
    });
  }

  return (
    <div className="flex w-full flex-col items-stretch gap-2 lg:w-auto lg:items-end lg:gap-1.5">
      <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
        <button
          type="button"
          disabled={pending}
          onClick={handleToggleAutoPush}
          title="When OFF, TMS stock changes do not overwrite online store stock until you push manually or turn this ON."
          className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-[12.5px] font-medium transition-colors ${
            autoPush
              ? "border-success/40 bg-success-soft text-success"
              : "border-border bg-surface text-muted-foreground hover:text-foreground"
          }`}
        >
          <Power className="size-3.5" aria-hidden />
          <span>Auto-push: {autoPush ? "ON" : "OFF"}</span>
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={handleProductSync}
          className={secondaryLinkClass}
        >
          <RefreshCw
            className={`size-3.5 ${pending ? "animate-spin" : ""}`}
            aria-hidden
          />
          <span>{pending ? "Syncing…" : "Sync from Online"}</span>
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={handleStockPush}
          className={secondaryLinkClass}
        >
          <UploadCloud className="size-3.5" aria-hidden />
          <span>Push stock</span>
        </button>
      </div>

      {result?.error ? (
        <p className="text-danger text-[11.5px]">{result.error}</p>
      ) : result?.summary ? (
        <p className="text-success text-[11.5px]">
          Synced: {result.summary.created} created, {result.summary.linked}{" "}
          linked, {result.summary.alreadyMapped} already mapped
          {result.summary.skippedNoBarcode > 0
            ? `, ${result.summary.skippedNoBarcode} skipped (no barcode)`
            : ""}
          .
        </p>
      ) : result?.stockUpdated !== undefined ? (
        <p className="text-success text-[11.5px]">
          Pushed stock for {result.stockUpdated} mapped variant
          {result.stockUpdated === 1 ? "" : "s"} (Main Warehouse + Wangkhei).
        </p>
      ) : null}
    </div>
  );
}
