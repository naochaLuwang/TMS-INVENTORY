"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { NotificationRow } from "@/modules/notifications/server";
import { markNotificationReadAction } from "@/modules/notifications/actions";
import { formatDateTime } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";

type CategoryTab =
  "all" | "unread" | "approvals" | "transfers" | "procurement" | "pos_online";

function categoryOf(kind: string): Exclude<CategoryTab, "all" | "unread"> {
  if (kind.startsWith("transfer.")) return "transfers";
  if (kind.startsWith("requisition.") || kind.startsWith("po."))
    return "procurement";
  if (kind.startsWith("pos.") || kind.startsWith("online."))
    return "pos_online";
  return "approvals";
}

const CATEGORY_LABEL: Record<Exclude<CategoryTab, "all" | "unread">, string> = {
  approvals: "Inventory",
  transfers: "Transfer",
  procurement: "Procurement",
  pos_online: "POS & Online",
};

export function NotificationsInbox({ rows }: { rows: NotificationRow[] }) {
  const [tab, setTab] = useState<CategoryTab>("all");

  const counts = useMemo(
    () => ({
      all: rows.length,
      unread: rows.filter((r) => r.readAt === null).length,
      approvals: rows.filter((r) => categoryOf(r.kind) === "approvals").length,
      transfers: rows.filter((r) => categoryOf(r.kind) === "transfers").length,
      procurement: rows.filter((r) => categoryOf(r.kind) === "procurement")
        .length,
      pos_online: rows.filter((r) => categoryOf(r.kind) === "pos_online")
        .length,
    }),
    [rows],
  );

  const filtered = useMemo(() => {
    if (tab === "all") return rows;
    if (tab === "unread") return rows.filter((r) => r.readAt === null);
    return rows.filter((r) => categoryOf(r.kind) === tab);
  }, [rows, tab]);

  if (rows.length === 0) {
    return (
      <EmptyState
        title="Nothing yet"
        description="Approval requests, transfers, procurement, POS alerts and online orders will appear here."
      />
    );
  }

  return (
    <div>
      <div className="border-border flex flex-wrap items-center gap-1.5 border-b px-4 py-2.5 sm:px-5">
        {[
          { key: "all" as const, label: `All (${counts.all})` },
          { key: "unread" as const, label: `Unread (${counts.unread})` },
          {
            key: "approvals" as const,
            label: `Inventory (${counts.approvals})`,
          },
          {
            key: "transfers" as const,
            label: `Transfers (${counts.transfers})`,
          },
          {
            key: "procurement" as const,
            label: `Procurement (${counts.procurement})`,
          },
          {
            key: "pos_online" as const,
            label: `POS & Online (${counts.pos_online})`,
          },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors ${
              tab === item.key
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-surface text-muted-foreground hover:text-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="text-muted-foreground px-4 py-8 text-center text-[12.5px]">
          No notifications in this filter.
        </p>
      ) : (
        <ul className="divide-border divide-y">
          {filtered.map((row) => {
            const isUnread = row.readAt === null;
            const cat = categoryOf(row.kind);
            return (
              <li
                key={row.id}
                className={`flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-5 ${
                  isUnread ? "bg-surface-muted/40" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {isUnread ? (
                      <span
                        aria-label="Unread"
                        className="bg-accent inline-block size-1.5 shrink-0 rounded-full"
                      />
                    ) : null}
                    <p className="text-[13px] font-medium">
                      {row.href ? (
                        <Link href={row.href} className="hover:underline">
                          {row.title}
                        </Link>
                      ) : (
                        row.title
                      )}
                    </p>
                    <span className="border-border bg-surface-muted text-muted-foreground rounded border px-1.5 py-0.5 text-[10px] font-medium">
                      {CATEGORY_LABEL[cat]}
                    </span>
                  </div>
                  {row.body ? (
                    <p className="text-muted-foreground mt-0.5 truncate text-[12.5px]">
                      {row.body}
                    </p>
                  ) : null}
                  <p className="text-muted-foreground mt-0.5 text-[11.5px]">
                    {formatDateTime(row.createdAt)}
                  </p>
                </div>
                {isUnread ? (
                  <form action={markNotificationReadAction}>
                    <input type="hidden" name="id" value={row.id} />
                    <button
                      type="submit"
                      className="text-muted-foreground hover:text-foreground text-[12px] underline-offset-2 hover:underline"
                    >
                      Mark read
                    </button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
