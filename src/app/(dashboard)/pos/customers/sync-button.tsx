"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { syncOnlineCustomersAction } from "@/modules/pos/actions";
import { secondaryButtonClass } from "@/components/shared/form";

export function SyncOnlineCustomersButton() {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runSync() {
    setPending(true);
    setStatus(null);
    setError(null);
    const res = await syncOnlineCustomersAction();
    setPending(false);
    if (res.ok) {
      setStatus(
        `Synced online customers (${res.inserted ?? 0} added, ${res.updated ?? 0} updated).`,
      );
    } else {
      setError(res.error ?? "Sync failed.");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => void runSync()}
        className={`${secondaryButtonClass} gap-1.5`}
      >
        <RefreshCw
          className={`size-3.5 ${pending ? "animate-spin" : ""}`}
          aria-hidden
        />
        {pending ? "Syncing…" : "Sync online customers"}
      </button>
      {status ? (
        <span className="text-success text-[12px] font-medium">{status}</span>
      ) : null}
      {error ? (
        <span role="alert" className="text-danger text-[12px]">
          {error}
        </span>
      ) : null}
    </div>
  );
}
