"use client";

import { useMemo, useState, useTransition, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  ClipboardCheck,
  ShoppingCart,
  Store,
  type LucideIcon,
} from "lucide-react";
import type {
  LiveAlertItem,
  NotificationRow,
} from "@/modules/notifications/server";
import { markNotificationReadAction } from "@/modules/notifications/actions";
import { formatDate, formatDateTime } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";

type CategoryTab =
  "all" | "unread" | "approvals" | "transfers" | "procurement" | "pos_online";

type Category = Exclude<CategoryTab, "all" | "unread">;

const TABS: { key: CategoryTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "approvals", label: "Inventory" },
  { key: "transfers", label: "Transfers" },
  { key: "procurement", label: "Procurement" },
  { key: "pos_online", label: "POS & Online" },
];

const CATEGORY_LABEL: Record<Category, string> = {
  approvals: "Inventory",
  transfers: "Transfers",
  procurement: "Procurement",
  pos_online: "POS & Online",
};

const CATEGORY_ICON: Record<Category, LucideIcon> = {
  approvals: ClipboardCheck,
  transfers: ArrowLeftRight,
  procurement: ShoppingCart,
  pos_online: Store,
};

const TONE_BADGE = {
  danger: "bg-danger-soft text-danger border-danger/30",
  warning: "bg-warning-soft text-warning border-warning/30",
  info: "bg-info-soft text-info border-info/30",
} as const;

const TONE_TILE = {
  danger: "bg-danger-soft text-danger",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
} as const;

const IST_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function categoryOf(kind: string): Category {
  if (kind.startsWith("transfer.")) return "transfers";
  if (kind.startsWith("requisition.") || kind.startsWith("po."))
    return "procurement";
  if (kind.startsWith("pos.") || kind.startsWith("online."))
    return "pos_online";
  return "approvals";
}

function priorityIcon(category: string): LucideIcon {
  if (category === "Transfer") return ArrowLeftRight;
  if (category === "Procurement") return ShoppingCart;
  if (category === "Expiry") return AlertTriangle;
  return ClipboardCheck;
}

function istDayKey(value: string | number | Date) {
  return IST_DAY.format(new Date(value));
}

function relativeTime(iso: string) {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const diff = Math.max(0, Date.now() - then);
  if (diff < 60_000) return "Just now";
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

function groupRows(rows: NotificationRow[]) {
  const today = istDayKey(new Date());
  const yesterday = istDayKey(Date.now() - 86_400_000);
  const buckets = {
    Today: [] as NotificationRow[],
    Yesterday: [] as NotificationRow[],
    Earlier: [] as NotificationRow[],
  };

  for (const row of rows) {
    const key = istDayKey(row.createdAt);
    if (key === today) buckets.Today.push(row);
    else if (key === yesterday) buckets.Yesterday.push(row);
    else buckets.Earlier.push(row);
  }

  return (["Today", "Yesterday", "Earlier"] as const)
    .map((label) => ({ label, rows: buckets[label] }))
    .filter((group) => group.rows.length > 0);
}

function NotificationItem({
  row,
  onOpen,
}: {
  row: NotificationRow;
  onOpen: (event: MouseEvent<HTMLAnchorElement>, row: NotificationRow) => void;
}) {
  const isUnread = row.readAt === null;
  const category = categoryOf(row.kind);
  const Icon = CATEGORY_ICON[category];

  return (
    <li
      className={`relative flex gap-3 px-4 py-3.5 sm:px-5 ${
        isUnread ? "bg-surface-muted/40" : ""
      }`}
    >
      {isUnread ? (
        <span
          className="bg-accent absolute top-3 bottom-3 left-0 w-0.5 rounded-r"
          aria-hidden
        />
      ) : null}
      <span
        className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${
          isUnread
            ? "bg-accent-soft text-accent"
            : "bg-surface-muted text-muted-foreground"
        }`}
      >
        <Icon className="size-4" aria-hidden />
      </span>

      <div className="min-w-0 flex-1">
        <p
          className={`text-[13px] leading-snug ${
            isUnread ? "font-semibold" : "font-medium"
          }`}
        >
          {isUnread ? <span className="sr-only">Unread: </span> : null}
          {row.href ? (
            <Link
              href={row.href}
              onClick={(event) => onOpen(event, row)}
              className="hover:underline"
            >
              {row.title}
            </Link>
          ) : (
            row.title
          )}
        </p>
        {row.body ? (
          <p className="text-muted-foreground mt-1 line-clamp-2 text-[12.5px] leading-5">
            {row.body}
          </p>
        ) : null}
        <p className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[11.5px]">
          <time dateTime={row.createdAt} title={formatDateTime(row.createdAt)}>
            {relativeTime(row.createdAt)}
          </time>
          <span aria-hidden>·</span>
          <span>{CATEGORY_LABEL[category]}</span>
        </p>

        {isUnread || row.href ? (
          <div className="mt-2 flex items-center gap-2 sm:hidden">
            {row.href ? (
              <Link
                href={row.href}
                onClick={(event) => onOpen(event, row)}
                className="border-border bg-surface text-foreground hover:bg-surface-muted inline-flex h-11 flex-1 items-center justify-center rounded-md border px-3 text-[12.5px] font-medium"
              >
                Open
              </Link>
            ) : null}
            {isUnread ? (
              <form action={markNotificationReadAction} className="flex-1">
                <input type="hidden" name="id" value={row.id} />
                <button
                  type="submit"
                  className="border-border bg-surface text-muted-foreground hover:text-foreground hover:bg-surface-muted inline-flex h-11 w-full items-center justify-center rounded-md border px-3 text-[12.5px] font-medium"
                >
                  Mark read
                </button>
              </form>
            ) : null}
          </div>
        ) : null}
      </div>

      {isUnread || row.href ? (
        <div className="hidden shrink-0 items-center gap-3 self-center sm:flex">
          {isUnread ? (
            <form action={markNotificationReadAction}>
              <input type="hidden" name="id" value={row.id} />
              <button
                type="submit"
                className="text-muted-foreground hover:text-foreground inline-flex h-8 items-center text-[12px] font-medium hover:underline"
              >
                Mark read
              </button>
            </form>
          ) : null}
          {row.href ? (
            <Link
              href={row.href}
              onClick={(event) => onOpen(event, row)}
              className="text-accent inline-flex h-8 items-center text-[12px] font-medium hover:underline"
            >
              Open →
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function NotificationsInbox({
  rows,
  liveAlerts,
}: {
  rows: NotificationRow[];
  liveAlerts: LiveAlertItem[];
}) {
  const [tab, setTab] = useState<CategoryTab>("all");
  const router = useRouter();
  const [, startTransition] = useTransition();

  const counts = useMemo<Record<CategoryTab, number>>(() => {
    const result: Record<CategoryTab, number> = {
      all: rows.length,
      unread: 0,
      approvals: 0,
      transfers: 0,
      procurement: 0,
      pos_online: 0,
    };
    for (const row of rows) {
      if (row.readAt === null) result.unread += 1;
      result[categoryOf(row.kind)] += 1;
    }
    return result;
  }, [rows]);

  const filtered = useMemo(() => {
    if (tab === "all") return rows;
    if (tab === "unread") return rows.filter((row) => row.readAt === null);
    return rows.filter((row) => categoryOf(row.kind) === tab);
  }, [rows, tab]);

  const groups = useMemo(() => groupRows(filtered), [filtered]);

  function handleOpen(
    event: MouseEvent<HTMLAnchorElement>,
    row: NotificationRow,
  ) {
    if (row.readAt !== null || !row.href) return;
    event.preventDefault();
    const href = row.href;
    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.set("id", row.id);
        await markNotificationReadAction(formData);
      } catch {
        // Still open the notification if mark-read fails.
      } finally {
        router.push(href);
      }
    });
  }

  if (rows.length === 0 && liveAlerts.length === 0) {
    return (
      <EmptyState
        title="Nothing yet"
        description="Approvals, transfers, procurement, POS alerts and online orders will appear here."
      />
    );
  }

  const hasRows = rows.length > 0;
  const showEmptyFiltered = hasRows && filtered.length === 0;
  const prioritySeparated = groups.length > 0 || showEmptyFiltered;

  return (
    <div>
      {hasRows ? (
        <div
          role="group"
          aria-label="Filter notifications"
          className="border-border flex items-center gap-1 overflow-x-auto border-b px-2 py-2 sm:px-4"
        >
          {TABS.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(item.key)}
                className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors sm:h-8 sm:px-2.5 ${
                  active
                    ? "bg-surface-muted text-foreground"
                    : "text-muted-foreground hover:bg-surface-muted/60 hover:text-foreground"
                }`}
              >
                {item.label}
                <span className="text-[11px] tabular-nums opacity-60">
                  {counts[item.key]}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {liveAlerts.length > 0 ? (
        <section
          aria-label="Priority"
          className={prioritySeparated ? "border-border border-b" : undefined}
        >
          <h2 className="text-muted-foreground bg-surface-muted/30 border-border border-b px-4 py-2 text-[11px] font-semibold tracking-[0.08em] uppercase sm:px-5">
            Priority
          </h2>
          <ul className="divide-border divide-y">
            {liveAlerts.map((alert) => {
              const Icon = priorityIcon(alert.category);
              return (
                <li key={alert.id} className="flex gap-3 px-4 py-3.5 sm:px-5">
                  <span
                    className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${TONE_TILE[alert.tone]}`}
                  >
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10.5px] font-medium ${TONE_BADGE[alert.tone]}`}
                      >
                        {alert.category}
                      </span>
                      <p className="text-[13px] leading-snug font-semibold">
                        {alert.title}
                      </p>
                    </div>
                    <p className="text-muted-foreground mt-1 line-clamp-2 text-[12.5px] leading-5">
                      {alert.detail}
                    </p>
                    <Link
                      href={alert.href}
                      aria-label={`${alert.actionLabel}: ${alert.title}`}
                      className="text-accent mt-1.5 inline-flex min-h-11 items-center text-[12.5px] font-medium hover:underline sm:min-h-0"
                    >
                      {alert.actionLabel} →
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {groups.map((group, index) => (
        <section
          key={group.label}
          aria-label={group.label}
          className={index > 0 ? "border-border border-t" : undefined}
        >
          <h2 className="text-muted-foreground bg-surface-muted/30 border-border border-b px-4 py-2 text-[11px] font-semibold tracking-[0.08em] uppercase sm:px-5">
            {group.label}
          </h2>
          <ul className="divide-border divide-y">
            {group.rows.map((row) => (
              <NotificationItem key={row.id} row={row} onOpen={handleOpen} />
            ))}
          </ul>
        </section>
      ))}

      {showEmptyFiltered ? (
        <p className="text-muted-foreground px-4 py-8 text-center text-[12.5px]">
          {tab === "unread"
            ? "You're all caught up."
            : "No notifications in this filter."}
        </p>
      ) : null}
    </div>
  );
}
