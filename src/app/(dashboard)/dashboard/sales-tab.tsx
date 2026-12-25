import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getPosDashboard } from "@/modules/pos/server";
import { getOnlineOrderDashboard } from "@/modules/integrations/online-orders";
import { getAssociateCouponReport } from "@/modules/reporting/server";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { ReportWindow } from "@/lib/date-range";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { BarList } from "@/components/ui/bar-chart";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { qty, reportHref } from "./dashboard-shared";

export async function SalesTab({
  window,
  locationId,
  canUsePos,
  canReadOnline,
}: {
  window: ReportWindow;
  locationId: string | null;
  canUsePos: boolean;
  canReadOnline: boolean;
}) {
  const [posDashboard, onlineDashboard, associateReport] = await Promise.all([
    canUsePos
      ? getPosDashboard(locationId, window.startDay, window.endDay)
      : Promise.resolve(null),
    canReadOnline
      ? getOnlineOrderDashboard(window.startDay, window.endDay)
      : Promise.resolve(null),
    canUsePos
      ? getAssociateCouponReport({
          fromIso: window.fromIso,
          toIso: window.toIso,
          locationId: locationId ?? undefined,
        }).catch(() => null)
      : Promise.resolve(null),
  ]);

  const leaderboard = (associateReport?.associates ?? []).slice(0, 8);

  if (!posDashboard && !onlineDashboard) {
    return (
      <Panel>
        <EmptyState
          title="No sales access"
          description="Your role does not include POS or online sales visibility."
        />
      </Panel>
    );
  }

  const posPaymentItems = posDashboard
    ? [
        { key: "cash", label: "Cash", value: posDashboard.cashTotal },
        { key: "upi", label: "UPI", value: posDashboard.upiTotal },
        { key: "card", label: "Card", value: posDashboard.cardTotal },
      ]
        .filter((item) => item.value > 0)
        .map((item) => ({
          ...item,
          formatted: formatMoney(item.value),
        }))
    : [];

  const topProductItems = (posDashboard?.topProducts ?? []).map((product) => ({
    key: product.key,
    label: product.label,
    value: product.revenue,
    formatted: `${qty(product.value)} · ${formatMoney(product.revenue)}`,
  }));

  const branchSalesItems = (posDashboard?.byLocation ?? []).map((location) => ({
    key: location.key,
    label: location.label,
    value: location.value,
    formatted: formatMoney(location.value),
  }));

  const onlineStatusItems = onlineDashboard
    ? [
        {
          key: "pending",
          label: "Pending",
          value: onlineDashboard.pendingCount,
          formatted: qty(onlineDashboard.pendingCount),
        },
        {
          key: "active",
          label: "Active",
          value: onlineDashboard.activeCount,
          formatted: qty(onlineDashboard.activeCount),
        },
        {
          key: "cancelled",
          label: "Cancelled",
          value: onlineDashboard.cancelledCount,
          formatted: qty(onlineDashboard.cancelledCount),
        },
      ].filter((item) => item.value > 0)
    : [];

  const onlinePaymentItems = (onlineDashboard?.paymentMix ?? []).map(
    (item) => ({
      key: item.key,
      label: item.label,
      value: item.value,
      formatted: formatMoney(item.value),
    }),
  );

  return (
    <div className="space-y-4">
      {posDashboard ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel>
            <PanelHeader
              title="POS collections"
              description="Tenders received in this period."
              actions={
                <Link
                  href={reportHref("/reports/tenders", window, locationId)}
                  className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
                >
                  Tender report <ArrowRight className="size-3" aria-hidden />
                </Link>
              }
            />
            <BarList
              items={posPaymentItems}
              emptyLabel="No POS payments in this period."
              barClassName="bg-accent/40"
            />
          </Panel>
          <Panel>
            <PanelHeader
              title="Top products"
              description="By POS revenue in this period."
              actions={
                <Link
                  href={reportHref("/reports/item-sales", window, locationId)}
                  className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
                >
                  Item report <ArrowRight className="size-3" aria-hidden />
                </Link>
              }
            />
            <BarList
              items={topProductItems}
              emptyLabel="No products sold in this period."
              barClassName="bg-accent/40"
            />
          </Panel>
          <Panel>
            <PanelHeader
              title="POS sales by branch"
              description="Completed sales at each accessible branch."
              actions={
                <Link
                  href={reportHref("/reports/sales", window, locationId)}
                  className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
                >
                  Sales report <ArrowRight className="size-3" aria-hidden />
                </Link>
              }
            />
            <BarList
              items={branchSalesItems}
              emptyLabel="No branch sales in this period."
              barClassName="bg-accent/40"
            />
          </Panel>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {canReadOnline && onlineDashboard ? (
          <Panel>
            <PanelHeader
              title="Online store"
              description="Website orders in this period."
              actions={
                <Link
                  href="/online-orders"
                  className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
                >
                  All orders <ArrowRight className="size-3" aria-hidden />
                </Link>
              }
            />
            <BarList
              items={onlineStatusItems}
              emptyLabel="No online orders in this period."
              barClassName="bg-success/30"
            />
            <div className="border-border border-t">
              <p className="text-muted-foreground px-4 pt-3 text-[10px] font-medium tracking-[0.08em] uppercase sm:px-5">
                Payment mix
              </p>
              <BarList
                items={onlinePaymentItems}
                emptyLabel="No online payments in this period."
                barClassName="bg-success/30"
              />
            </div>
          </Panel>
        ) : null}

        <Panel className={canReadOnline ? "lg:col-span-2" : "lg:col-span-3"}>
          <PanelHeader
            title="Recent activity"
            description="Newest POS sales and online orders."
          />
          <div className="sm:divide-border grid sm:grid-cols-2 sm:divide-x">
            <div>
              <p className="text-muted-foreground px-4 pt-3 text-[10px] font-medium tracking-[0.08em] uppercase sm:px-5">
                POS sales
              </p>
              {!posDashboard || posDashboard.recentSales.length === 0 ? (
                <p className="text-muted-foreground px-4 py-3 text-[12px] sm:px-5">
                  No POS sales in this period.
                </p>
              ) : (
                <ul className="divide-border divide-y">
                  {posDashboard.recentSales.map((sale) => (
                    <li key={sale.saleId}>
                      <Link
                        href={`/pos/sales/${sale.saleId}`}
                        className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                      >
                        <span className="min-w-0">
                          <span className="block font-mono text-[12.5px] font-medium">
                            {sale.saleNo}
                          </span>
                          <span className="text-muted-foreground block text-[11px]">
                            {sale.locationCode} ·{" "}
                            {formatDateTime(sale.createdAt)}
                          </span>
                        </span>
                        <span className="shrink-0 text-[12.5px] font-medium tabular-nums">
                          {formatMoney(sale.total)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-muted-foreground px-4 pt-3 text-[10px] font-medium tracking-[0.08em] uppercase sm:px-5">
                Online orders
              </p>
              {!onlineDashboard || onlineDashboard.recent.length === 0 ? (
                <p className="text-muted-foreground px-4 py-3 text-[12px] sm:px-5">
                  No online orders in this period.
                </p>
              ) : (
                <ul className="divide-border divide-y">
                  {onlineDashboard.recent.map((order) => (
                    <li key={order.id}>
                      <Link
                        href={`/online-orders/${order.id}`}
                        className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                      >
                        <span className="min-w-0">
                          <span className="block font-mono text-[12.5px] font-medium">
                            {order.id.slice(0, 8)}
                          </span>
                          <span className="text-muted-foreground block truncate text-[11px]">
                            {order.paymentMethod.toUpperCase()} ·{" "}
                            {formatDateTime(order.createdAt)}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <StatusBadge status={order.status} />
                          <span className="text-[12.5px] font-medium tabular-nums">
                            {formatMoney(order.total)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Panel>
      </div>

      {leaderboard.length > 0 ? (
        <Panel>
          <PanelHeader
            title="Target vs achievement leaderboard"
            description="Net sales against monthly advisor targets."
            actions={
              <Link
                href={reportHref("/reports/associates", window, locationId)}
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
              >
                Full report <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          />
          <ul className="divide-border divide-y">
            {leaderboard.map((row, idx) => {
              const target = row.monthlyTarget;
              const pct =
                target > 0
                  ? Math.min(100, Math.round((row.netSales / target) * 100))
                  : null;
              return (
                <li
                  key={`${row.associateName}:${idx}`}
                  className="px-4 py-3 sm:px-5"
                >
                  <div className="flex items-center justify-between gap-3 text-[12.5px]">
                    <span className="flex min-w-0 items-center gap-2 font-medium">
                      <span className="text-muted-foreground w-5 font-mono text-[11.5px]">
                        #{idx + 1}
                      </span>
                      <span className="truncate">{row.associateName}</span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      <span className="font-semibold">
                        {formatMoney(row.netSales)}
                      </span>
                      {target > 0 ? (
                        <span className="text-muted-foreground">
                          {" "}
                          / {formatMoney(target)} ({pct}%)
                        </span>
                      ) : null}
                    </span>
                  </div>
                  {pct !== null ? (
                    <div className="bg-surface-muted mt-1.5 h-1.5 w-full overflow-hidden rounded-full">
                      <div
                        className={`h-full rounded-full ${
                          pct >= 100 ? "bg-success" : "bg-accent"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
