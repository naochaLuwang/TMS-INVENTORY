import Link from "next/link";
import { Printer } from "lucide-react";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  getOnlineOrderTabSummary,
  isOnlineOrderTab,
  listOnlineOrders,
  onlineOrderStatusLabel,
  onlineOrderTabStatuses,
  type OnlineOrder,
  type OnlineOrderTab,
} from "@/modules/integrations/online-orders";
import { MAX_LABELS_PER_JOB } from "@/modules/integrations/order-label";
import { istDayKey, shiftDayKey } from "@/lib/date-range";
import { formatDate, formatMoney } from "@/lib/format";
import {
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedLinks } from "@/components/ui/segmented-links";
import { StatusBadge } from "@/components/ui/status-badge";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function isDay(value: string | undefined): value is string {
  return (
    !!value &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  );
}

const timeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
});

const STALE_PENDING_MS = 24 * 60 * 60 * 1000;

function shortId(id: string) {
  return id.slice(0, 8).toUpperCase();
}

function formatOrderAge(createdAt: string, nowMs: number) {
  const diffMs = Math.max(0, nowMs - new Date(createdAt).getTime());
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

function isStalePending(order: OnlineOrder, nowMs: number) {
  if (order.status !== "pending") return false;
  return nowMs - new Date(order.createdAt).getTime() > STALE_PENDING_MS;
}

function itemSummary(order: OnlineOrder) {
  const totalUnits = order.items.reduce((sum, item) => sum + item.qty, 0);
  const first = order.items[0];
  const label = first
    ? `${first.name}${first.variantTitle ? ` · ${first.variantTitle}` : ""}`
    : "No items";
  const moreCount = Math.max(0, order.items.length - 1);
  return { totalUnits, label, moreCount };
}

function EditAdjustmentBadges({
  order,
  align = "start",
}: {
  order: OnlineOrder;
  align?: "start" | "end";
}) {
  if (order.editBalanceDue <= 0 && order.editRefundDue <= 0) return null;
  return (
    <div
      className={`mt-1 flex flex-wrap gap-1 ${align === "end" ? "justify-end" : ""}`}
    >
      {order.editBalanceDue > 0 ? (
        <span className="border-warning/30 bg-warning-soft text-warning rounded border px-1.5 py-0 text-[10.5px] font-medium tabular-nums">
          Balance due {formatMoney(order.editBalanceDue)}
        </span>
      ) : null}
      {order.editRefundDue > 0 ? (
        <span className="border-info/30 bg-info-soft text-info rounded border px-1.5 py-0 text-[10.5px] font-medium tabular-nums">
          Refund due {formatMoney(order.editRefundDue)}
        </span>
      ) : null}
    </div>
  );
}

function OrderTableRow({
  order,
  nowMs,
}: {
  order: OnlineOrder;
  nowMs: number;
}) {
  const stale = isStalePending(order, nowMs);
  const age = formatOrderAge(order.createdAt, nowMs);
  const customerMeta = [
    order.orderType === "pickup" ? "Pickup" : "Delivery",
    order.customerPhone,
    order.city,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <tr className="border-border hover:bg-surface-muted/40 border-b transition-colors last:border-b-0">
      <td className="py-2.5 pr-2 pl-4 align-top whitespace-nowrap sm:pl-5">
        <Link
          href={`/online-orders/${order.id}`}
          className="font-mono text-[12.5px] font-semibold hover:underline"
        >
          #{shortId(order.id)}
        </Link>
        <p className="text-muted-foreground mt-0.5 text-[11px] tabular-nums">
          {timeFormatter.format(new Date(order.createdAt))}
          {" · "}
          <span className={stale ? "text-warning font-medium" : ""}>
            {age} ago{stale ? " · 24h+" : ""}
          </span>
        </p>
      </td>
      <td className="max-w-[240px] px-2 py-2.5 align-top">
        <p className="truncate text-[12.5px] font-medium">
          {order.customerName ?? "Guest"}
        </p>
        <p className="text-muted-foreground truncate text-[11px]">
          {customerMeta}
        </p>
      </td>
      <td className="px-2 py-2.5 align-top whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <StatusBadge status={order.paymentStatus} />
          <span className="text-muted-foreground text-[11px] uppercase">
            {order.paymentMethod}
          </span>
        </div>
      </td>
      <td className="px-2 py-2.5 align-top whitespace-nowrap">
        <StatusBadge
          status={order.status}
          label={onlineOrderStatusLabel(order.status)}
        />
      </td>
      <td className="px-2 py-2.5 text-right align-top whitespace-nowrap">
        <p className="text-[13px] font-semibold tabular-nums">
          {formatMoney(order.total)}
        </p>
        <EditAdjustmentBadges order={order} align="end" />
      </td>
      <td className="py-2.5 pr-4 pl-2 text-right align-top whitespace-nowrap sm:pr-5">
        <div className="flex items-center justify-end gap-2">
          <a
            href={`/online-orders/labels?ids=${order.id}`}
            target="_blank"
            rel="noreferrer"
            className="text-muted-foreground hover:text-foreground text-[12px] font-medium hover:underline"
          >
            Label
          </a>
          <Link
            href={`/online-orders/${order.id}`}
            className="text-accent text-[12px] font-medium hover:underline"
          >
            Open →
          </Link>
        </div>
      </td>
    </tr>
  );
}

function MobileOrderRow({
  order,
  nowMs,
}: {
  order: OnlineOrder;
  nowMs: number;
}) {
  const { totalUnits, label, moreCount } = itemSummary(order);
  const stale = isStalePending(order, nowMs);
  const age = formatOrderAge(order.createdAt, nowMs);

  return (
    <article className="border-border border-b px-4 py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href={`/online-orders/${order.id}`}
              className="font-mono text-[12.5px] font-semibold hover:underline"
            >
              #{shortId(order.id)}
            </Link>
            <span
              className={`text-[11px] tabular-nums ${
                stale ? "text-warning font-medium" : "text-muted-foreground"
              }`}
            >
              {age} ago{stale ? " · 24h+" : ""}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[12px] font-medium">
            {order.customerName ?? "Guest"}
          </p>
          <p className="text-muted-foreground truncate text-[11px]">
            {[order.customerPhone, order.city].filter(Boolean).join(" · ") ||
              "—"}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[13px] font-semibold tabular-nums">
            {formatMoney(order.total)}
          </p>
          <p className="text-muted-foreground text-[11px] tabular-nums">
            {timeFormatter.format(new Date(order.createdAt))}
          </p>
        </div>
      </div>

      <p className="text-muted-foreground mt-1.5 truncate text-[11.5px]">
        {label}
        {moreCount > 0 ? ` +${moreCount} more` : ""} · {totalUnits} unit
        {totalUnits === 1 ? "" : "s"}
      </p>

      <EditAdjustmentBadges order={order} />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <StatusBadge
            status={order.status}
            label={onlineOrderStatusLabel(order.status)}
          />
          <StatusBadge status={order.paymentStatus} />
          <span className="text-muted-foreground uppercase">
            {order.paymentMethod}
          </span>
          <span className="text-muted-foreground">
            · {order.orderType === "pickup" ? "Pickup" : "Delivery"}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <a
            href={`/online-orders/labels?ids=${order.id}`}
            target="_blank"
            rel="noreferrer"
            className="text-muted-foreground text-[12px] font-medium hover:underline"
          >
            Label
          </a>
          <Link
            href={`/online-orders/${order.id}`}
            className="text-accent text-[12px] font-medium hover:underline"
          >
            Open order →
          </Link>
        </div>
      </div>
    </article>
  );
}

const TAB_LABELS: Record<OnlineOrderTab, string> = {
  pending: "Pending",
  to_pack: "To pack",
  in_transit: "Ready / Transit",
  exceptions: "Exceptions",
  completed: "Completed",
  cancelled: "Cancelled",
};

export default async function OnlineOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("pos.read");
  const params = await searchParams;
  const tabParam = firstParam(params.tab);
  const tab: OnlineOrderTab = isOnlineOrderTab(tabParam)
    ? tabParam
    : tabParam === "active"
      ? "to_pack"
      : "pending";
  const fromParam = firstParam(params.from);
  const toParam = firstParam(params.to);
  const fromDay = isDay(fromParam) ? fromParam : undefined;
  const toDay = isDay(toParam) ? toParam : undefined;
  const datesReversed = Boolean(fromDay && toDay && fromDay > toDay);
  const effectiveFrom = datesReversed ? toDay : fromDay;
  const effectiveTo = datesReversed ? fromDay : toDay;

  const [orders, summary] = await Promise.all([
    listOnlineOrders({
      statuses: onlineOrderTabStatuses(tab),
      fromDay: effectiveFrom,
      toDay: effectiveTo,
    }),
    getOnlineOrderTabSummary({
      fromDay: effectiveFrom,
      toDay: effectiveTo,
    }),
  ]);

  const byDay = new Map<string, OnlineOrder[]>();
  for (const order of orders) {
    const day = istDayKey(order.createdAt);
    const rows = byDay.get(day) ?? [];
    rows.push(order);
    byDay.set(day, rows);
  }
  const days = [...byDay.entries()].sort(([a], [b]) => b.localeCompare(a));
  const filteredTotal = orders.reduce((sum, order) => sum + order.total, 0);
  const labelIds = orders.slice(0, MAX_LABELS_PER_JOB).map((order) => order.id);
  const labelsHref = `/online-orders/labels?ids=${labelIds.join(",")}`;
  const website = process.env.WEBSITE_BASE_URL?.replace(/\/$/, "");
  const isAdmin = can(viewer, "admin.roles");
  const today = istDayKey();
  const yesterday = shiftDayKey(today, -1);
  // Capture once on server render for consistent age labels across all rows.
  const nowMs = new Date().getTime();
  const dateRangeLabel =
    effectiveFrom || effectiveTo
      ? `${effectiveFrom ? formatDate(`${effectiveFrom}T12:00:00+05:30`) : "Any"} – ${effectiveTo ? formatDate(`${effectiveTo}T12:00:00+05:30`) : "Any"}`
      : null;

  function filterHref(overrides: {
    tab?: OnlineOrderTab;
    fromDay?: string | null;
    toDay?: string | null;
  }) {
    const query = new URLSearchParams();
    query.set("tab", overrides.tab ?? tab);
    const from = overrides.fromDay === undefined ? fromDay : overrides.fromDay;
    const to = overrides.toDay === undefined ? toDay : overrides.toDay;
    if (from) query.set("from", from);
    if (to) query.set("to", to);
    return `/online-orders?${query.toString()}`;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Integrations"
        title="Online orders"
        subtitle="Website orders grouped by day, ordered by fulfillment stage."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/online-orders/sync" className={secondaryLinkClass}>
              Holds & sync
            </Link>
            {isAdmin && website ? (
              <Link
                href={`${website}/admin/orders`}
                target="_blank"
                rel="noreferrer"
                className={secondaryLinkClass}
              >
                Website admin
              </Link>
            ) : null}
          </div>
        }
      />

      <Panel>
        <div className="border-border space-y-2.5 border-b px-4 py-3 sm:px-5">
          <SegmentedLinks
            label="Order stage"
            items={[
              {
                label: "Pending",
                href: filterHref({ tab: "pending" }),
                active: tab === "pending",
                count: summary.counts.pending,
                tone: "warning",
              },
              {
                label: "To pack",
                href: filterHref({ tab: "to_pack" }),
                active: tab === "to_pack",
                count: summary.counts.to_pack,
              },
              {
                label: "Ready / Transit",
                href: filterHref({ tab: "in_transit" }),
                active: tab === "in_transit",
                count: summary.counts.in_transit,
              },
              {
                label: "Exceptions",
                href: filterHref({ tab: "exceptions" }),
                active: tab === "exceptions",
                count: summary.counts.exceptions,
                tone: "danger",
              },
              {
                label: "Completed",
                href: filterHref({ tab: "completed" }),
                active: tab === "completed",
                count: summary.counts.completed,
              },
              {
                label: "Cancelled",
                href: filterHref({ tab: "cancelled" }),
                active: tab === "cancelled",
                count: summary.counts.cancelled,
              },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedLinks
              label="Order date"
              items={[
                {
                  label: "All",
                  href: filterHref({ fromDay: null, toDay: null }),
                  active: !fromDay && !toDay,
                },
                {
                  label: "Today",
                  href: filterHref({ fromDay: today, toDay: today }),
                  active: fromDay === today && toDay === today,
                },
                {
                  label: "Yesterday",
                  href: filterHref({ fromDay: yesterday, toDay: yesterday }),
                  active: fromDay === yesterday && toDay === yesterday,
                },
              ]}
            />

            <details className="relative w-full sm:w-auto">
              <summary
                className={`${secondaryLinkClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
              >
                Custom dates
              </summary>
              <form
                action="/online-orders"
                method="get"
                className="border-border bg-surface shadow-raised mt-2 grid w-full grid-cols-2 gap-2 rounded-md border p-3 sm:absolute sm:right-0 sm:z-30 sm:mt-1 sm:w-80"
              >
                <input type="hidden" name="tab" value={tab} />
                <div className="space-y-0.5">
                  <label
                    htmlFor="online-from"
                    className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
                  >
                    From
                  </label>
                  <input
                    id="online-from"
                    name="from"
                    type="date"
                    defaultValue={fromDay}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-0.5">
                  <label
                    htmlFor="online-to"
                    className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
                  >
                    To
                  </label>
                  <input
                    id="online-to"
                    name="to"
                    type="date"
                    defaultValue={toDay}
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  className={`${primaryButtonClass} col-span-2`}
                >
                  Apply
                </button>
              </form>
            </details>

            {dateRangeLabel ? (
              <span className="text-muted-foreground text-[11.5px]">
                {dateRangeLabel}
              </span>
            ) : null}
            {fromDay || toDay ? (
              <Link
                href={filterHref({ fromDay: null, toDay: null })}
                className="text-accent text-[11.5px] font-medium hover:underline"
              >
                Clear dates
              </Link>
            ) : null}
            {orders.length > 0 ? (
              <a
                href={labelsHref}
                target="_blank"
                rel="noreferrer"
                title={
                  orders.length > MAX_LABELS_PER_JOB
                    ? `First ${MAX_LABELS_PER_JOB} orders in this view`
                    : undefined
                }
                className={`${secondaryLinkClass} ml-auto whitespace-nowrap`}
              >
                <Printer className="size-3.5" aria-hidden />
                Print labels ({labelIds.length})
              </a>
            ) : null}
          </div>

          <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]">
            <span>
              <span className="text-foreground font-medium">
                {TAB_LABELS[tab]}
              </span>{" "}
              · {orders.length} order{orders.length === 1 ? "" : "s"} ·{" "}
              {formatMoney(filteredTotal)} · {days.length} day
              {days.length === 1 ? "" : "s"}
            </span>
            {tab !== "pending" && summary.counts.pending > 0 ? (
              <span className="text-warning font-medium">
                Pending value {formatMoney(summary.pendingValue)}
              </span>
            ) : null}
          </p>
        </div>

        {datesReversed ? (
          <p
            role="alert"
            className="text-warning border-border border-b px-4 py-2 text-[11.5px] sm:px-5"
          >
            From date is after To date; the range was applied in reverse.
          </p>
        ) : null}

        {summary.truncated ? (
          <p
            role="status"
            className="text-muted-foreground border-border bg-surface-muted/40 border-b px-4 py-2 text-[11.5px] sm:px-5"
          >
            Showing counts from the most recent 2,000 orders — narrow the date
            range for exact totals.
          </p>
        ) : null}

        {days.length === 0 ? (
          <EmptyState
            compact
            title={`No ${TAB_LABELS[tab].toLowerCase()} orders`}
            description={
              fromDay || toDay
                ? "No orders in this date range. Try another fulfillment stage or clear the dates."
                : "Try another fulfillment stage."
            }
            action={
              fromDay || toDay ? (
                <Link
                  href={filterHref({ fromDay: null, toDay: null })}
                  className={secondaryLinkClass}
                >
                  Clear dates
                </Link>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Desktop dense day-grouped table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-[12.5px]">
                <caption className="sr-only">
                  Online orders grouped by day
                </caption>
                <thead>
                  <tr className="border-border bg-surface-muted text-muted-foreground border-b text-[10.5px] font-medium tracking-[0.06em] uppercase">
                    <th
                      scope="col"
                      className="py-2 pr-2 pl-4 text-left sm:pl-5"
                    >
                      Order / Age
                    </th>
                    <th scope="col" className="px-2 py-2 text-left">
                      Customer
                    </th>
                    <th scope="col" className="px-2 py-2 text-left">
                      Payment
                    </th>
                    <th scope="col" className="px-2 py-2 text-left">
                      Status
                    </th>
                    <th scope="col" className="px-2 py-2 text-right">
                      Total
                    </th>
                    <th
                      scope="col"
                      className="py-2 pr-4 pl-2 text-right sm:pr-5"
                    >
                      Action
                    </th>
                  </tr>
                </thead>
                {days.map(([day, rows]) => {
                  const dayTotal = rows.reduce(
                    (sum, order) => sum + order.total,
                    0,
                  );
                  return (
                    <tbody key={day}>
                      <tr className="border-border bg-surface-muted/70 border-y">
                        <th
                          scope="colgroup"
                          colSpan={6}
                          className="px-4 py-1.5 text-left sm:px-5"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[12px] font-semibold">
                              {formatDate(`${day}T12:00:00+05:30`)}
                            </span>
                            <span className="text-muted-foreground text-[11px] font-normal tabular-nums">
                              {rows.length} order{rows.length === 1 ? "" : "s"}{" "}
                              · {formatMoney(dayTotal)}
                            </span>
                          </div>
                        </th>
                      </tr>
                      {rows.map((order) => (
                        <OrderTableRow
                          key={order.id}
                          order={order}
                          nowMs={nowMs}
                        />
                      ))}
                    </tbody>
                  );
                })}
              </table>
            </div>

            {/* Mobile flat divided list */}
            <div className="divide-border divide-y md:hidden">
              {days.map(([day, rows]) => {
                const dayTotal = rows.reduce(
                  (sum, order) => sum + order.total,
                  0,
                );
                return (
                  <section key={day}>
                    <div className="bg-surface-muted/70 border-border flex items-center justify-between gap-3 border-b px-4 py-2">
                      <h2 className="text-[12px] font-semibold">
                        {formatDate(`${day}T12:00:00+05:30`)}
                      </h2>
                      <p className="text-muted-foreground text-[11px] tabular-nums">
                        {rows.length} order{rows.length === 1 ? "" : "s"} ·{" "}
                        {formatMoney(dayTotal)}
                      </p>
                    </div>
                    <div>
                      {rows.map((order) => (
                        <MobileOrderRow
                          key={order.id}
                          order={order}
                          nowMs={nowMs}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
