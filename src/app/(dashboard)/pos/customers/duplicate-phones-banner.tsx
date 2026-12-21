"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { GitMerge } from "lucide-react";
import { mergePosCustomersAction } from "@/modules/pos/actions";
import type { DuplicatePhoneGroup } from "@/modules/pos/server";
import { secondaryButtonSmClass } from "@/components/shared/form";

export function DuplicatePhonesBanner({
  groups,
}: {
  groups: DuplicatePhoneGroup[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (groups.length === 0) return null;

  function handleMerge(primaryId: string, duplicateId: string) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await mergePosCustomersAction({ primaryId, duplicateId });
      if (!res.ok) {
        setError(res.error ?? "Merge failed.");
        return;
      }
      setNotice(
        `Merged duplicate customer${res.movedSales ? ` (${res.movedSales} bill(s) moved)` : ""}.`,
      );
      router.refresh();
    });
  }

  return (
    <div className="border-warning/40 bg-warning-soft/40 space-y-2 rounded-lg border p-3 text-[12.5px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-warning font-semibold">
          {groups.length} duplicate phone number
          {groups.length === 1 ? "" : "s"} found across branches
        </p>
        {notice ? (
          <span className="text-success text-[12px] font-medium">{notice}</span>
        ) : null}
        {error ? (
          <span className="text-danger text-[12px] font-medium">{error}</span>
        ) : null}
      </div>
      <ul className="space-y-1.5">
        {groups.slice(0, 5).map((group) => {
          const onlineFirst =
            group.customers.find((c) => c.source === "online") ??
            group.customers[0];
          const other = group.customers.find((c) => c.id !== onlineFirst.id);
          if (!other) return null;
          return (
            <li
              key={group.phone10}
              className="border-border bg-surface flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
            >
              <div className="min-w-0">
                <span className="font-mono font-semibold">{group.phone10}</span>
                <span className="text-muted-foreground ml-2">
                  Keep <strong>{onlineFirst.name}</strong> (
                  {onlineFirst.source === "online" ? "Online" : "Store"}) ·
                  Merge <strong>{other.name}</strong>
                </span>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={() => handleMerge(onlineFirst.id, other.id)}
                className={secondaryButtonSmClass}
              >
                <GitMerge className="mr-1 inline size-3" aria-hidden />
                {pending ? "Merging…" : "Merge"}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
