"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { OnlineCustomerOrderRow } from "@/modules/integrations/online-orders";
import type { PosCustomerSaleRow } from "@/modules/pos/server";
import { formatDateTime, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";

type Tab = "all" | "store" | "online";

type TimelineEntry =
  | { kind: "store"; createdAt: string; sale: PosCustomerSaleRow }
  | { kind: "online"; createdAt: string; order: OnlineCustomerOrderRow };

function onlineItemsSummary(order: OnlineCustomerOrderRow) {
  if (order.items.length === 0) return null;
  const totalQty = order.items.reduce((sum, item) => sum + item.qty, 0);
  const first = order.items[0];
  const label = first.variantTitle
    ? `${first.name} (${first.variantTitle})`
    : first.name;
  return `${totalQty} item${totalQty === 1 ? "" : "s"} · ${label}${
    order.items.length > 1 ? ` +${order.items.length - 1} more` : ""
  }`;
}

export function CustomerHistoryTabs({
  sales,
  onlineOrders,
}: {
  sales: PosCustomerSaleRow[];
  onlineOrders: OnlineCustomerOrderRow[];
}) {
  const [tab, setTab] = useState<Tab>("all");

  const entries = useMemo<TimelineEntry[]>(() => {
    const storeEntries: TimelineEntry[] = sales.map((sale) => ({
      kind: "store",
      createdAt: sale.createdAt,
      sale,
    }));
    const onlineEntries: TimelineEntry[] = onlineOrders.map((order) => ({
      kind: "online",
      createdAt: order.createdAt,
      order,
    }));
    const combined =
      tab === "store"
        ? storeEntries
        : tab === "online"
          ? onlineEntries
          : [...storeEntries, ...onlineEntries];
    return combined.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [sales, onlineOrders, tab]);

  const tabClass = (active: boolean) =>
    `rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${
      active
        ? "bg-foreground text-background"
        : "text-muted-foreground hover:bg-surface-muted hover:text-foreground"
    }`;

  return (
    <div>
      <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 sm:px-5">
        <div className="flex items-center gap-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "all"}
            onClick={() => setTab("all")}
            className={tabClass(tab === "all")}
          >
            All ({sales.length + onlineOrders.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "store"}
            onClick={() => setTab("store")}
            className={tabClass(tab === "store")}
          >
            In-store ({sales.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "online"}
            onClick={() => setTab("online")}
            className={tabClass(tab === "online")}
          >
            Online ({onlineOrders.length})
          </button>
        </div>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          title="No purchases in this view"
          description={
            tab === "online"
              ? "No online store orders matched this customer."
              : tab === "store"
                ? "No in-store POS bills linked to this customer yet."
                : "Store bills and online orders for this customer will appear here."
          }
        />
      ) : (
        <ul className="divide-border divide-y">
          {entries.map((entry) => {
            if (entry.kind === "store") {
              const { sale } = entry;
              return (
                <li key={`store-${sale.id}`}>
                  <Link
                    href={`/pos/sales/${sale.id}`}
                    className="hover:bg-surface-muted/60 flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border-border bg-surface-muted text-foreground rounded border px-1.5 py-0.5 text-[9.5px] font-semibold tracking-[0.06em] uppercase">
                          Store
                        </span>
                        <span className="font-mono text-[13px] font-semibold">
                          {sale.saleNo}
                        </span>
                        <StatusBadge status={sale.status} />
                      </div>
                      {sale.itemsSummary ? (
                        <p className="text-foreground/85 mt-0.5 truncate text-[12px]">
                          {sale.itemsSummary}
                        </p>
                      ) : null}
                      <p className="text-muted-foreground mt-0.5 text-[11.5px]">
                        {formatDateTime(sale.createdAt)}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="text-[13px] font-medium">
                        {formatMoney(sale.grandTotal)}
                      </p>
                      {sale.dueTotal > 0 ? (
                        <p className="text-warning text-[11px] font-medium">
                          {formatMoney(sale.dueTotal)} due
                        </p>
                      ) : (
                        <p className="text-muted-foreground text-[11px]">
                          Paid
                        </p>
                      )}
                    </div>
                  </Link>
                </li>
              );
            }

            const { order } = entry;
            const summary = onlineItemsSummary(order);
            return (
              <li key={`online-${order.id}`}>
                <Link
                  href={`/online-orders/${order.id}`}
                  className="hover:bg-surface-muted/60 flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="bg-info-soft text-info rounded px-1.5 py-0.5 text-[9.5px] font-semibold tracking-[0.06em] uppercase">
                        Online
                      </span>
                      <span className="font-mono text-[13px] font-semibold">
                        #{order.id.slice(0, 8)}
                      </span>
                      <StatusBadge status={order.status} />
                      {order.orderType ? (
                        <span className="text-muted-foreground text-[11px] capitalize">
                          {order.orderType.replaceAll("_", " ")}
                        </span>
                      ) : null}
                    </div>
                    {summary ? (
                      <p className="text-foreground/85 mt-0.5 truncate text-[12px]">
                        {summary}
                      </p>
                    ) : null}
                    <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]">
                      <span>{formatDateTime(order.createdAt)}</span>
                      {order.paymentMethod ? (
                        <span className="uppercase">
                          · {order.paymentMethod.replaceAll("_", " ")}
                        </span>
                      ) : null}
                      {order.promoCode ? (
                        <span className="text-foreground font-mono text-[11px]">
                          · Code {order.promoCode}
                        </span>
                      ) : null}
                      {order.coinDiscount > 0 ? (
                        <span>· Coins -{formatMoney(order.coinDiscount)}</span>
                      ) : null}
                      {order.walletDiscount > 0 ? (
                        <span>
                          · Wallet -{formatMoney(order.walletDiscount)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-[13px] font-medium">
                      {formatMoney(order.total)}
                    </p>
                    <p className="text-muted-foreground text-[11px] capitalize">
                      {order.paymentStatus ?? "—"}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
