import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import {
  getStockSummary,
  listBalances,
  listMovementFlow,
} from "@/modules/inventory/server";
import { listReplenishmentSuggestions } from "@/modules/replenishment/server";
import {
  listAwaitingApproval,
  listTransfers,
} from "@/modules/transfers/server";
import { getPosDashboard, getPosOpenDues } from "@/modules/pos/server";
import { getOnlineOrderDashboard } from "@/modules/integrations/online-orders";
import {
  formatDate,
  formatDateTime,
  formatLabel,
  formatMoney,
} from "@/lib/format";
import {
  bucketIndexByDay,
  bucketSpanLabel,
  buildBuckets,
  istDayKey,
  type DateRange,
  type RangeKey,
  type ReportWindow,
} from "@/lib/date-range";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { BarList, ColumnChart } from "@/components/ui/bar-chart";
import {
  ACTIVE_TRANSFER_STATUSES,
  IN_TRANSIT_LOCATION_CODE,
  INTERNAL_MOVEMENT_TYPES,
  STALLED_TRANSFER_DAYS,
  daysSince,
  daysUntil,
  qty,
  reportHref,
  type Insight,
} from "./dashboard-shared";

export async function OverviewTab({
  window,
  locationId,
  canUsePos,
  canReadOnline,
  canUseTransfers,
  canApproveAdjustments,
  canApproveCounts,
  canReplenish,
}: {
  window: ReportWindow;
  locationId: string | null;
  canUsePos: boolean;
  canReadOnline: boolean;
  canUseTransfers: boolean;
  canApproveAdjustments: boolean;
  canApproveCounts: boolean;
  canReplenish: boolean;
}) {
  const dateRangeCompat: DateRange = {
    key: (window.mode === "preset" ? window.rangeKey : "30d") as RangeKey,
    label: window.label,
    days: window.days,
    startDay: window.startDay,
    endDay: window.endDay,
    fromIso: window.fromIso,
    toIso: window.toIso,
  };
  const buckets = buildBuckets(dateRangeCompat);
  const bucketIndex = bucketIndexByDay(buckets, window.endDay);
  const renderedAt = new Date();

  const [
    stockSummary,
    balanceSnapshot,
    flow,
    transfers,
    approvals,
    discrepancies,
    posDashboard,
    posDues,
    onlineDashboard,
    pendingAdjustmentsCount,
    pendingCountsCount,
    replenishSuggestions,
    recentSalesRows,
    recentMovementRows,
  ] = await Promise.all([
    getStockSummary(locationId),
    listBalances(locationId),
    listMovementFlow(window.fromIso, window.toIso, 2000, locationId),
    canUseTransfers ? listTransfers() : Promise.resolve([]),
    canUseTransfers ? listAwaitingApproval() : Promise.resolve([]),
    canUseTransfers
      ? createClient().then((supabase) =>
          supabase
            .from("transfer_discrepancies")
            .select("id", { count: "exact", head: true })
            .eq("status", "open"),
        )
      : Promise.resolve(null),
    canUsePos
      ? getPosDashboard(locationId, window.startDay, window.endDay)
      : Promise.resolve(null),
    canUsePos ? getPosOpenDues(locationId) : Promise.resolve(null),
    canReadOnline
      ? getOnlineOrderDashboard(window.startDay, window.endDay)
      : Promise.resolve(null),
    canApproveAdjustments
      ? createClient().then(async (supabase) => {
          let q = supabase
            .from("stock_adjustments")
            .select("id", { count: "exact", head: true })
            .eq("status", "submitted");
          if (locationId) q = q.eq("location_id", locationId);
          const { count } = await q;
          return count ?? 0;
        })
      : Promise.resolve(0),
    canApproveCounts
      ? createClient().then(async (supabase) => {
          let q = supabase
            .from("stock_counts")
            .select("id", { count: "exact", head: true })
            .eq("status", "submitted");
          if (locationId) q = q.eq("location_id", locationId);
          const { count } = await q;
          return count ?? 0;
        })
      : Promise.resolve(0),
    canReplenish && locationId
      ? listReplenishmentSuggestions(locationId)
      : Promise.resolve([]),
    canUsePos
      ? createClient().then(async (supabase) => {
          let q = supabase
            .from("sales")
            .select(
              "id, sale_no, status, grand_total, customer_name, sales_associate_name, created_at, locations(code)",
            )
            .order("created_at", { ascending: false })
            .limit(15);
          if (locationId) q = q.eq("location_id", locationId);
          const { data } = await q;
          return data ?? [];
        })
      : Promise.resolve([]),
    createClient().then(async (supabase) => {
      let q = supabase
        .from("inventory_movements")
        .select(
          "id, movement_type, qty_delta, reference_no, created_at, locations(code), product_variants(sku, name)",
        )
        .neq("movement_type", "pos_sale")
        .order("created_at", { ascending: false })
        .limit(15);
      if (locationId) q = q.eq("location_id", locationId);
      const { data } = await q;
      return data ?? [];
    }),
  ]);

  const balances = balanceSnapshot.rows;
  const today = window.endDay;
  const owned = balances.filter((row) => row.classification === "sellable");
  const atLocations = owned.filter(
    (row) => row.locationCode !== IN_TRANSIT_LOCATION_CODE,
  );
  const inTransitRows = owned.filter(
    (row) => row.locationCode === IN_TRANSIT_LOCATION_CODE,
  );

  const unitsOnHand =
    stockSummary?.unitsOnHand ??
    atLocations.reduce((sum, row) => sum + row.onHand, 0);
  const unitsReserved =
    stockSummary?.unitsReserved ??
    atLocations.reduce((sum, row) => sum + row.reserved, 0);
  const unitsAvailable =
    stockSummary?.unitsAvailable ?? unitsOnHand - unitsReserved;
  const unitsInTransit =
    stockSummary?.unitsInTransit ??
    inTransitRows.reduce((sum, row) => sum + row.onHand, 0);
  const stockValue =
    stockSummary?.stockValue ??
    owned.reduce((sum, row) => sum + row.onHand * row.avgUnitCost, 0);

  const expiryRows = atLocations
    .filter((row) => row.expiryDate && row.onHand > 0)
    .map((row) => ({
      ...row,
      days: daysUntil(row.expiryDate!, today),
      value: row.onHand * row.avgUnitCost,
    }));
  const expiredRows = expiryRows.filter((row) => row.days < 0);
  const within90 = expiryRows.filter((row) => row.days >= 0 && row.days <= 90);
  const expiring = [...expiredRows, ...within90]
    .sort((a, b) => a.days - b.days)
    .slice(0, 6);
  const expiredCount = stockSummary?.expiredCount ?? expiredRows.length;
  const expiredValue =
    stockSummary?.expiredValue ??
    expiredRows.reduce((sum, row) => sum + row.value, 0);
  const expiring90Count = stockSummary?.expiring90Count ?? within90.length;
  const expiryValue90 =
    stockSummary?.expiryValue90 ??
    within90.reduce((sum, row) => sum + row.value, 0);

  const perBucket = buckets.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    values: { in: 0, out: 0 },
  }));
  const movedSkus = new Set<string>();

  for (const row of flow.rows) {
    const isInternal = INTERNAL_MOVEMENT_TYPES.has(row.movementType);
    const bucket = bucketIndex.get(istDayKey(row.createdAt));

    if (!isInternal && bucket !== undefined) {
      if (row.signedQty > 0) perBucket[bucket].values.in += row.signedQty;
      else perBucket[bucket].values.out += Math.abs(row.signedQty);
    }

    if (row.sku) movedSkus.add(row.sku);
  }

  const unitsIn = perBucket.reduce((sum, point) => sum + point.values.in, 0);
  const unitsOut = perBucket.reduce((sum, point) => sum + point.values.out, 0);

  const revenueBuckets = buckets.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    values: { pos: 0, online: 0 },
  }));
  for (const row of posDashboard?.daily ?? []) {
    const bucket = bucketIndex.get(row.day);
    if (bucket !== undefined) {
      revenueBuckets[bucket].values.pos += row.salesTotal;
    }
  }
  for (const row of onlineDashboard?.daily ?? []) {
    const bucket = bucketIndex.get(row.day);
    if (bucket !== undefined) {
      revenueBuckets[bucket].values.online += row.total;
    }
  }
  const posRevenueTotal = posDashboard?.salesTotal ?? 0;
  const onlineRevenueTotal = onlineDashboard?.total ?? 0;

  const topProductItems = (posDashboard?.topProducts ?? []).map((product) => ({
    key: product.key,
    label: product.label,
    value: product.revenue,
    formatted: `${qty(product.value)} · ${formatMoney(product.revenue)}`,
  }));

  const scopedTransfers = locationId
    ? transfers.filter(
        (t) =>
          t.sourceLocationId === locationId ||
          t.destinationLocationId === locationId,
      )
    : transfers;
  const activeTransfers = scopedTransfers.filter((t) =>
    ACTIVE_TRANSFER_STATUSES.includes(t.status),
  );
  const stalledTransfers = activeTransfers.filter(
    (t) => daysSince(t.createdAt, renderedAt) >= STALLED_TRANSFER_DAYS,
  );
  const openDiscrepancyCount = discrepancies?.count ?? 0;

  const deadStockSkus = new Set<string>();
  let deadStockValue = 0;
  for (const row of atLocations) {
    if (row.onHand <= 0 || movedSkus.has(row.sku)) continue;
    deadStockSkus.add(row.sku);
    deadStockValue += row.onHand * row.avgUnitCost;
  }

  const pendingApprovalsTotal =
    approvals.length + pendingAdjustmentsCount + pendingCountsCount;

  const insights: Insight[] = [];
  if (expiredCount > 0) {
    insights.push({
      key: "expired",
      tone: "danger",
      title: `${qty(expiredCount)} expired batch${expiredCount === 1 ? "" : "es"} still marked sellable`,
      detail: `${formatMoney(expiredValue)} at cost should be quarantined or written off.`,
      href: "/stock/expiry",
      hrefLabel: "Open expiry",
    });
  }
  if (expiring90Count > 0) {
    insights.push({
      key: "expiring",
      tone: "warning",
      title: `${qty(expiring90Count)} batch${expiring90Count === 1 ? "" : "es"} expiring within 90 days`,
      detail: `${formatMoney(expiryValue90)} at cost — prioritise FEFO or transfer.`,
      href: "/stock/expiry",
      hrefLabel: "Expiry watch",
    });
  }
  if (replenishSuggestions.length > 0 && locationId) {
    insights.push({
      key: "replenish",
      tone: "warning",
      title: `${qty(replenishSuggestions.length)} product${replenishSuggestions.length === 1 ? "" : "s"} below reorder point`,
      detail: "Raise a replenishment transfer or purchase order.",
      href: `/stock/replenishment?loc=${locationId}`,
      hrefLabel: "Replenishment",
    });
  }
  if (posDues && posDues.count > 0) {
    insights.push({
      key: "pos-dues",
      tone: "warning",
      title: `${qty(posDues.count)} POS bill${posDues.count === 1 ? "" : "s"} with unpaid balance`,
      detail: `${formatMoney(posDues.total)} due across completed sales.`,
      href: locationId
        ? `/pos/sales?stage=due&loc=${locationId}`
        : "/pos/sales?stage=due",
      hrefLabel: "Collect dues",
    });
  }
  if (pendingApprovalsTotal > 0) {
    insights.push({
      key: "approvals",
      tone: "info",
      title: `${qty(pendingApprovalsTotal)} pending approval${pendingApprovalsTotal === 1 ? "" : "s"}`,
      detail: [
        approvals.length > 0 ? `${approvals.length} transfer` : null,
        pendingAdjustmentsCount > 0
          ? `${pendingAdjustmentsCount} adjustment`
          : null,
        pendingCountsCount > 0 ? `${pendingCountsCount} stock count` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      href: "/notifications",
      hrefLabel: "Approval inbox",
    });
  }
  if (openDiscrepancyCount > 0) {
    insights.push({
      key: "discrepancies",
      tone: "danger",
      title: `${qty(openDiscrepancyCount)} open transfer discrepanc${openDiscrepancyCount === 1 ? "y" : "ies"}`,
      detail: "Shortages or damage flagged during receiving.",
      href: "/transfers",
      hrefLabel: "Review",
    });
  }
  if (stalledTransfers.length > 0) {
    insights.push({
      key: "stalled",
      tone: "warning",
      title: `${qty(stalledTransfers.length)} transfer${stalledTransfers.length === 1 ? "" : "s"} open ${STALLED_TRANSFER_DAYS}+ days`,
      detail: "Pending dispatch or destination receiving.",
      href: "/transfers",
      hrefLabel: "Open transfers",
    });
  }
  if (deadStockSkus.size > 0) {
    insights.push({
      key: "dead-stock",
      tone: "info",
      title: `${qty(deadStockSkus.size)} SKU${deadStockSkus.size === 1 ? "" : "s"} had no movement in this period`,
      detail: `${formatMoney(deadStockValue)} at cost with no ledger activity.`,
      href: locationId ? `/stock?loc=${locationId}` : "/stock",
      hrefLabel: "Review stock",
    });
  }

  type OverviewStat = {
    key: string;
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    href?: string;
    tone?: "default" | "warning" | "danger" | "success";
  };
  const statItems: OverviewStat[] = [];
  if (!locationId && posDashboard && onlineDashboard) {
    statItems.push({
      key: "total-sales",
      label: "Total sales",
      value: formatMoney(posDashboard.salesTotal + onlineDashboard.total),
      hint: `POS ${formatMoney(posDashboard.salesTotal)} · Online ${formatMoney(onlineDashboard.total)}`,
      href: reportHref("/reports/sales", window, locationId),
    });
  }
  if (posDashboard) {
    statItems.push({
      key: "pos-sales",
      label: "POS sales",
      value: formatMoney(posDashboard.salesTotal),
      hint: `${qty(posDashboard.billCount)} bills · avg ${formatMoney(posDashboard.avgBill)}`,
      href: reportHref("/reports/sales", window, locationId),
    });
  }
  if (posDues) {
    statItems.push({
      key: "pos-dues",
      label: "Open POS dues",
      value: formatMoney(posDues.total),
      hint: `${qty(posDues.count)} unpaid bill${posDues.count === 1 ? "" : "s"}`,
      tone: posDues.count > 0 ? "warning" : "default",
      href: locationId
        ? `/pos/sales?stage=due&loc=${locationId}`
        : "/pos/sales?stage=due",
    });
  }
  if (onlineDashboard) {
    statItems.push({
      key: "online-sales",
      label: "Online sales",
      value: formatMoney(onlineDashboard.total),
      hint: `${qty(onlineDashboard.count)} orders · ${qty(onlineDashboard.pendingCount)} pending`,
      href: "/online-orders",
    });
  }
  statItems.push({
    key: "available",
    label: "Available to sell",
    value: `${qty(unitsAvailable)} pcs`,
    hint: `${qty(unitsOnHand)} on hand · ${qty(unitsReserved)} reserved`,
    href: locationId ? `/stock?loc=${locationId}` : "/stock",
  });
  statItems.push({
    key: "stock-value",
    label: "Stock value at cost",
    value: formatMoney(stockValue),
    hint: locationId ? "Selected location" : "Includes in-transit stock",
    href: reportHref("/reports/stock", window, locationId),
  });
  if (!locationId && canUseTransfers) {
    statItems.push({
      key: "in-transit",
      label: "In transit",
      value: `${qty(unitsInTransit)} pcs`,
      hint: `${qty(activeTransfers.length)} active transfer${activeTransfers.length === 1 ? "" : "s"}`,
      href: "/transfers",
    });
  }
  statItems.push({
    key: "expiring",
    label: "Expiring (90d)",
    value: `${qty(expiring90Count + expiredCount)}`,
    hint:
      expiredCount > 0
        ? `${expiredCount} already expired`
        : `${formatMoney(expiryValue90)} at cost`,
    tone:
      expiredCount > 0 ? "danger" : expiring90Count > 0 ? "warning" : "default",
    href: "/stock/expiry",
  });

  return (
    <div className="space-y-4 lg:space-y-5">
      <div className="grid grid-cols-2 gap-2 lg:hidden">
        {statItems.map(({ key, ...item }) => (
          <Stat key={key} {...item} compact />
        ))}
      </div>

      <div className="hidden lg:block">
        <StatGrid>
          {statItems.map(({ key, ...item }) => (
            <Stat key={key} {...item} />
          ))}
        </StatGrid>
      </div>

      <Panel>
        <PanelHeader
          title="Needs attention"
          description={
            insights.length === 0
              ? undefined
              : `${insights.length} item${insights.length === 1 ? "" : "s"} flagged`
          }
        />
        {insights.length === 0 ? (
          <EmptyState
            title="All clear"
            description="No expired batches, open dues, stalled transfers or discrepancies."
          />
        ) : (
          <ul className="divide-border divide-y">
            {insights.map((item) => {
              const content = (
                <>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        status={
                          item.tone === "danger"
                            ? "expired"
                            : item.tone === "warning"
                              ? "expiring"
                              : "draft"
                        }
                        label={
                          item.tone === "danger"
                            ? "Action"
                            : item.tone === "warning"
                              ? "Watch"
                              : "Note"
                        }
                      />
                      <p className="text-[13px] font-medium">{item.title}</p>
                    </div>
                    <p className="text-muted-foreground mt-0.5 line-clamp-2 text-[12px]">
                      {item.detail}
                    </p>
                  </div>
                  {item.hrefLabel ? (
                    <span className="text-accent hidden shrink-0 items-center gap-1 text-[12.5px] font-medium sm:inline-flex">
                      {item.hrefLabel}
                    </span>
                  ) : null}
                  {item.href ? (
                    <ArrowRight
                      className="text-muted-foreground size-4 shrink-0"
                      aria-hidden
                    />
                  ) : null}
                </>
              );

              return (
                <li key={item.key}>
                  {item.href ? (
                    <Link
                      href={item.href}
                      className="hover:bg-surface-muted/60 flex min-h-14 items-center gap-3 px-4 py-3 transition-colors sm:px-5"
                    >
                      {content}
                    </Link>
                  ) : (
                    <div className="flex min-h-14 items-center gap-3 px-4 py-3 sm:px-5">
                      {content}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        {posDashboard || onlineDashboard ? (
          <Panel>
            <PanelHeader
              title="Sales & online revenue"
              description={`${bucketSpanLabel(dateRangeCompat)} · POS ${formatMoney(posRevenueTotal)}${onlineDashboard ? ` · Online ${formatMoney(onlineRevenueTotal)}` : ""}`}
              actions={
                <Link
                  href={reportHref("/reports/sales", window, locationId)}
                  className="text-muted-foreground hover:text-foreground hidden items-center gap-1 text-[12px] sm:inline-flex"
                >
                  Sales report <ArrowRight className="size-3" aria-hidden />
                </Link>
              }
            />
            {posRevenueTotal === 0 && onlineRevenueTotal === 0 ? (
              <EmptyState
                title="No sales in this period"
                description="Completed POS sales and online orders will appear here."
              />
            ) : (
              <ColumnChart
                points={revenueBuckets}
                series={[
                  {
                    key: "pos",
                    label: "POS",
                    className: "bg-accent",
                  },
                  ...(onlineDashboard
                    ? [
                        {
                          key: "online",
                          label: "Online",
                          className: "bg-success/75",
                        },
                      ]
                    : []),
                ]}
                summary={`POS and online revenue from ${formatDate(window.startDay)} to ${formatDate(window.endDay)}.`}
                unit="₹"
              />
            )}
          </Panel>
        ) : null}

        <Panel>
          <PanelHeader
            title="Stock movement"
            description={`${bucketSpanLabel(dateRangeCompat)} · +${qty(unitsIn)} in / -${qty(unitsOut)} out`}
            actions={
              <Link
                href={reportHref("/reports/movements", window, locationId)}
                className="text-muted-foreground hover:text-foreground hidden items-center gap-1 text-[12px] sm:inline-flex"
              >
                Movements <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          />
          {unitsIn === 0 && unitsOut === 0 ? (
            <EmptyState
              title="No stock movements in this period"
              description="Receipts, sales, adjustments and write-offs appear here."
            />
          ) : (
            <ColumnChart
              points={perBucket}
              series={[
                { key: "in", label: "Stock in", className: "bg-success/80" },
                { key: "out", label: "Stock out", className: "bg-accent" },
              ]}
              summary={`Stock in and out from ${formatDate(window.startDay)} to ${formatDate(window.endDay)}.`}
            />
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {posDashboard ? (
          <Panel>
            <PanelHeader
              title="Top products"
              actions={
                <Link
                  href={reportHref("/reports/item-sales", window, locationId)}
                  className="text-muted-foreground hover:text-foreground hidden items-center gap-1 text-[12px] sm:inline-flex"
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
        ) : null}

        <Panel>
          <PanelHeader
            title="Expiry watch"
            actions={
              <Link
                href="/stock/expiry"
                className="text-muted-foreground hover:text-foreground hidden items-center gap-1 text-[12px] sm:inline-flex"
              >
                All batches <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          />
          {expiring.length === 0 ? (
            <EmptyState
              title="Nothing expiring soon"
              description="No sellable batches expire within the next 90 days."
            />
          ) : (
            <ul className="divide-border divide-y">
              {expiring.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">
                      {row.productName}
                    </p>
                    <p className="text-muted-foreground truncate font-mono text-[11px]">
                      {row.sku} · {row.locationCode}
                      {row.batchNo ? ` · ${row.batchNo}` : ""} ·{" "}
                      {qty(row.onHand)} pcs
                    </p>
                  </div>
                  <StatusBadge
                    status={row.days < 0 ? "expired" : "expiring"}
                    label={
                      row.days < 0
                        ? `${Math.abs(row.days)}d ago`
                        : `${row.days}d`
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {(() => {
        type TxnItem = {
          id: string;
          href: string;
          title: string;
          subtitle: string;
          rightTop: string;
          rightBottom: string;
          status?: string;
          createdAt: string;
        };
        const items: TxnItem[] = [];
        for (const s of recentSalesRows) {
          const loc = Array.isArray(s.locations) ? s.locations[0] : s.locations;
          items.push({
            id: `sale-${s.id}`,
            href: `/pos/sales/${s.id}`,
            title: `POS ${s.sale_no}`,
            subtitle: [
              loc?.code ?? "",
              s.customer_name || "Walk-in",
              s.sales_associate_name ? `by ${s.sales_associate_name}` : "",
            ]
              .filter(Boolean)
              .join(" · "),
            rightTop: formatMoney(Number(s.grand_total ?? 0)),
            rightBottom: formatDateTime(s.created_at),
            status: s.status,
            createdAt: s.created_at,
          });
        }
        for (const m of recentMovementRows) {
          const loc = Array.isArray(m.locations) ? m.locations[0] : m.locations;
          const variant = Array.isArray(m.product_variants)
            ? m.product_variants[0]
            : m.product_variants;
          const delta = Number(m.qty_delta ?? 0);
          items.push({
            id: `mov-${m.id}`,
            href: "/reports/movements",
            title: `${formatLabel(m.movement_type)}${m.reference_no ? ` · ${m.reference_no}` : ""}`,
            subtitle: [loc?.code ?? "", variant?.sku ?? "", variant?.name ?? ""]
              .filter(Boolean)
              .join(" · "),
            rightTop: `${delta > 0 ? `+${delta}` : delta} pcs`,
            rightBottom: formatDateTime(m.created_at),
            createdAt: m.created_at,
          });
        }
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const recent = items.slice(0, 20);

        return (
          <Panel>
            <PanelHeader
              title="Recent transactions"
              description="Latest POS bills, receipts, transfers, adjustments and stock movements."
              actions={
                <div className="flex items-center gap-3">
                  {canUsePos ? (
                    <Link
                      href={
                        locationId
                          ? `/pos/sales?loc=${locationId}`
                          : "/pos/sales"
                      }
                      className="text-muted-foreground hover:text-foreground hidden items-center gap-1 text-[12px] sm:inline-flex"
                    >
                      POS sales <ArrowRight className="size-3" aria-hidden />
                    </Link>
                  ) : null}
                  <Link
                    href={reportHref("/reports/movements", window, locationId)}
                    className="text-muted-foreground hover:text-foreground hidden items-center gap-1 text-[12px] sm:inline-flex"
                  >
                    All movements <ArrowRight className="size-3" aria-hidden />
                  </Link>
                </div>
              }
            />
            {recent.length === 0 ? (
              <EmptyState
                title="No recent transactions"
                description="Completed POS bills and inventory movements will appear here."
              />
            ) : (
              <ul className="divide-border divide-y">
                {recent.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-2.5 transition-colors sm:px-5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-medium">
                            {item.title}
                          </span>
                          {item.status ? (
                            <StatusBadge status={item.status} />
                          ) : null}
                        </div>
                        <p className="text-muted-foreground truncate text-[11.5px]">
                          {item.subtitle}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[13px] font-semibold tabular-nums">
                          {item.rightTop}
                        </p>
                        <p className="text-muted-foreground text-[11px] tabular-nums">
                          {item.rightBottom}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        );
      })()}
    </div>
  );
}
