import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import {
  listBalances,
  listMovementFlow,
  listMovements,
} from "@/modules/inventory/server";
import {
  listAwaitingApproval,
  listTransfers,
} from "@/modules/transfers/server";
import {
  listPurchaseOrders,
  listRequisitions,
} from "@/modules/procurement/server";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { movementRouteLabel, movementTypeLabel } from "@/lib/movements";
import {
  bucketIndexByDay,
  bucketSpanLabel,
  buildBuckets,
  DEFAULT_RANGE_KEY,
  isRangeKey,
  istDayKey,
  RANGE_OPTIONS,
  resolveRange,
  shiftDayKey,
} from "@/lib/date-range";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { MovementQuantity } from "@/components/ui/movement-quantity";
import { BarList, ColumnChart } from "@/components/ui/bar-chart";
import { SegmentedLinks } from "@/components/ui/segmented-links";
import { buttonLinkClass, secondaryLinkClass } from "@/components/shared/form";

const ACTIVE_TRANSFER_STATUSES = [
  "draft",
  "requested",
  "approved",
  "picking",
  "packed",
  "reserved",
  "in_transit",
  "partially_received",
];

/**
 * Internal moves exist twice in the ledger (out of the source, into transit,
 * out of transit, into the destination) but do not change owned stock. They are
 * kept out of the inbound/outbound totals so those totals are the real change in
 * stock; they still appear in the movement mix and per-SKU counts.
 */
const INTERNAL_MOVEMENT_TYPES = new Set([
  "transfer_dispatch",
  "transfer_receipt",
  "transfer_reject",
  "conversion",
]);

const IN_TRANSIT_LOCATION_CODE = "IN-TRANSIT";
const STALLED_TRANSFER_DAYS = 3;

function qty(value: number) {
  return value.toLocaleString("en-IN");
}

function daysUntil(date: string, today: string) {
  return Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
      86_400_000,
  );
}

function daysSince(value: string, now: Date) {
  return Math.floor((now.getTime() - Date.parse(value)) / 86_400_000);
}

type Insight = {
  key: string;
  tone: "danger" | "warning" | "info";
  title: string;
  detail: string;
  href?: string;
  hrefLabel?: string;
};

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>;
}) {
  const params = await searchParams;
  const rangeParam = Array.isArray(params.range)
    ? params.range[0]
    : params.range;
  const range = resolveRange(
    isRangeKey(rangeParam) ? rangeParam : DEFAULT_RANGE_KEY,
  );
  const buckets = buildBuckets(range);
  const bucketIndex = bucketIndexByDay(buckets, range.endDay);
  const renderedAt = new Date();

  const viewer = await getViewer();
  const canUseTransfers = canAny(viewer, [
    "inventory.transfer",
    "transfer.request",
    "transfer.approve",
  ]);
  const canCreateTransfer =
    can(viewer, "inventory.transfer") && viewer.locationCount >= 2;
  const canRequestTransfer = can(viewer, "transfer.request");
  const canReceive = can(viewer, "inventory.receive");
  const canReadProcurement = can(viewer, "procurement.read");

  const [
    balanceSnapshot,
    recentMovements,
    flow,
    transfers,
    approvals,
    requisitions,
    orders,
    discrepancies,
  ] = await Promise.all([
    listBalances(),
    listMovements(),
    listMovementFlow(range.fromIso, range.toIso),
    canUseTransfers ? listTransfers() : Promise.resolve([]),
    canUseTransfers ? listAwaitingApproval() : Promise.resolve([]),
    canReadProcurement ? listRequisitions() : Promise.resolve([]),
    canReadProcurement ? listPurchaseOrders() : Promise.resolve([]),
    canUseTransfers
      ? createClient().then((supabase) =>
          supabase
            .from("transfer_discrepancies")
            .select("id, qty, reason, status", { count: "exact" })
            .eq("status", "open")
            .order("created_at", { ascending: false })
            .limit(4),
        )
      : Promise.resolve(null),
  ]);

  const balances = balanceSnapshot.rows;
  const today = range.endDay;
  const owned = balances.filter((row) => row.classification === "sellable");
  const atLocations = owned.filter(
    (row) => row.locationCode !== IN_TRANSIT_LOCATION_CODE,
  );
  const inTransitRows = owned.filter(
    (row) => row.locationCode === IN_TRANSIT_LOCATION_CODE,
  );

  const unitsOnHand = atLocations.reduce((sum, row) => sum + row.onHand, 0);
  const unitsReserved = atLocations.reduce((sum, row) => sum + row.reserved, 0);
  const unitsAvailable = unitsOnHand - unitsReserved;
  const unitsInTransit = inTransitRows.reduce(
    (sum, row) => sum + row.onHand,
    0,
  );
  const stockValue = owned.reduce(
    (sum, row) => sum + row.onHand * row.avgUnitCost,
    0,
  );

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
  const nearExpiryRows = within90.filter((row) => row.days <= 30);
  const expiryValue90 = within90.reduce((sum, row) => sum + row.value, 0);
  const expiredValue = expiredRows.reduce((sum, row) => sum + row.value, 0);

  // ---------------------------------------------------------------------------
  // Movement flow for the selected range
  // ---------------------------------------------------------------------------
  const perBucket = buckets.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    values: { in: 0, out: 0 },
  }));
  const byType = new Map<string, { qty: number; count: number }>();
  const movedSkus = new Set<string>();

  for (const row of flow.rows) {
    const isInternal = INTERNAL_MOVEMENT_TYPES.has(row.movementType);
    const bucket = bucketIndex.get(istDayKey(row.createdAt));

    if (!isInternal && bucket !== undefined) {
      if (row.signedQty > 0) perBucket[bucket].values.in += row.signedQty;
      else perBucket[bucket].values.out += Math.abs(row.signedQty);
    }

    const type = byType.get(row.movementType) ?? { qty: 0, count: 0 };
    type.qty += Math.abs(row.signedQty);
    type.count += 1;
    byType.set(row.movementType, type);

    if (row.sku) movedSkus.add(row.sku);
  }

  const unitsIn = perBucket.reduce((sum, point) => sum + point.values.in, 0);
  const unitsOut = perBucket.reduce((sum, point) => sum + point.values.out, 0);
  const netChange = unitsIn - unitsOut;

  const mixItems = [...byType.entries()]
    .sort((a, b) => b[1].qty - a[1].qty)
    .slice(0, 6)
    .map(([movementType, stats]) => ({
      key: movementType,
      label: movementTypeLabel(movementType),
      value: stats.qty,
      formatted: `${qty(stats.qty)} pcs`,
      hint: `${qty(stats.count)} ledger row${stats.count === 1 ? "" : "s"}`,
    }));

  // ---------------------------------------------------------------------------
  // Exceptions and derived insight
  // ---------------------------------------------------------------------------
  const activeTransfers = transfers.filter((transfer) =>
    ACTIVE_TRANSFER_STATUSES.includes(transfer.status),
  );
  const stalledTransfers = transfers
    .filter(
      (transfer) =>
        ["in_transit", "partially_received"].includes(transfer.status) &&
        transfer.dispatchedAt !== null &&
        daysSince(transfer.dispatchedAt, renderedAt) >= STALLED_TRANSFER_DAYS,
    )
    .sort((a, b) => (a.dispatchedAt ?? "").localeCompare(b.dispatchedAt ?? ""));

  const deadStock = atLocations.filter(
    (row) => row.onHand > 0 && !movedSkus.has(row.sku),
  );
  const deadStockSkus = new Set(deadStock.map((row) => row.sku));
  const deadStockValue = deadStock.reduce(
    (sum, row) => sum + row.onHand * row.avgUnitCost,
    0,
  );

  const submittedRequisitions = requisitions.filter(
    (row) => row.status === "submitted",
  );
  const openOrders = orders.filter((row) =>
    ["submitted", "approved", "ordered", "partially_received"].includes(
      row.status,
    ),
  );
  const weekAhead = shiftDayKey(today, 7);
  const dueThisWeek = orders.filter(
    (row) =>
      row.expectedDate !== null &&
      ["approved", "ordered", "partially_received"].includes(row.status) &&
      row.expectedDate >= today &&
      row.expectedDate <= weekAhead,
  );

  const valueByLocation = [
    ...atLocations
      .reduce((map, row) => {
        const key = row.locationName || row.locationCode;
        map.set(key, (map.get(key) ?? 0) + row.onHand * row.avgUnitCost);
        return map;
      }, new Map<string, number>())
      .entries(),
  ].sort((a, b) => b[1] - a[1]);
  const locationValueTotal = valueByLocation.reduce(
    (sum, entry) => sum + entry[1],
    0,
  );

  const openDiscrepancyRows = discrepancies?.data ?? [];
  const openDiscrepancyCount =
    discrepancies?.count ?? openDiscrepancyRows.length;
  const reservedShare =
    unitsOnHand > 0 ? Math.round((unitsReserved / unitsOnHand) * 100) : 0;

  const insights: Insight[] = [];

  if (canUseTransfers && approvals.length > 0) {
    const oldest = approvals[approvals.length - 1];
    insights.push({
      key: "approvals",
      tone: "info",
      title: `${qty(approvals.length)} transfer request${
        approvals.length === 1 ? "" : "s"
      } await your approval`,
      detail: `${oldest.transferNo}: ${oldest.sourceLocationName} → ${oldest.destinationLocationName}. Approving reserves nothing; the source still picks and dispatches.`,
      href: "/transfers",
      hrefLabel: "Review requests",
    });
  }

  if (balanceSnapshot.truncated) {
    insights.push({
      key: "balance-cap",
      tone: "warning",
      title: "Balance totals cover the first 5,000 rows only",
      detail:
        "There are more balances than one read returns, so the figures above are a lower bound. Use the stock screen with a location filter for exact counts.",
      href: "/stock",
      hrefLabel: "Open stock",
    });
  }

  if (expiredRows.length > 0) {
    insights.push({
      key: "expired",
      tone: "danger",
      title: `${qty(expiredRows.length)} expired batch${
        expiredRows.length === 1 ? "" : "es"
      } still counted as sellable`,
      detail: `${qty(expiredRows.reduce((sum, row) => sum + row.onHand, 0))} pcs · ${formatMoney(
        expiredValue,
      )} at cost. Move to quarantine or post a disposal.`,
      href: "/stock",
      hrefLabel: "Review stock",
    });
  }

  if (nearExpiryRows.length > 0) {
    insights.push({
      key: "near-expiry",
      tone: "warning",
      title: `${qty(nearExpiryRows.length)} batch${
        nearExpiryRows.length === 1 ? "" : "es"
      } expire within 30 days`,
      detail: `${qty(nearExpiryRows.reduce((sum, row) => sum + row.onHand, 0))} pcs · ${formatMoney(
        nearExpiryRows.reduce((sum, row) => sum + row.value, 0),
      )} at cost to sell, transfer or write off.`,
      href: "/stock",
      hrefLabel: "Review stock",
    });
  }

  if (canUseTransfers && stalledTransfers.length > 0) {
    const oldest = stalledTransfers[0];
    insights.push({
      key: "stalled",
      tone: "warning",
      title: `${qty(stalledTransfers.length)} transfer${
        stalledTransfers.length === 1 ? " has" : "s have"
      } been in transit for ${STALLED_TRANSFER_DAYS}+ days`,
      detail: `${oldest.transferNo} left ${oldest.sourceLocationName} ${qty(
        daysSince(oldest.dispatchedAt!, renderedAt),
      )} days ago and is still not received.`,
      href: "/transfers",
      hrefLabel: "Open transfers",
    });
  }

  if (deadStockSkus.size > 0) {
    insights.push({
      key: "dead-stock",
      tone: "info",
      title: `${qty(deadStockSkus.size)} SKU${
        deadStockSkus.size === 1 ? "" : "s"
      } had no movement in this period`,
      detail: `${formatMoney(deadStockValue)} at cost is sitting in stock with no ledger activity in the last ${range.days} day${
        range.days === 1 ? "" : "s"
      }.`,
      href: "/stock",
      hrefLabel: "Review stock",
    });
  }

  return (
    <div className="space-y-6 sm:space-y-7">
      <PageHeader
        eyebrow="Operations"
        title="Overview"
        subtitle="What is on hand, what is moving, and what needs a decision today."
        meta={
          <>
            <span>
              Snapshot as of {formatDateTime(renderedAt.toISOString())}
            </span>
            <span aria-hidden>·</span>
            <span>
              Flow covers the last {range.days} day{range.days === 1 ? "" : "s"}
            </span>
          </>
        }
        actions={
          canReceive || canCreateTransfer || canRequestTransfer ? (
            <>
              {canReceive ? (
                <Link href="/stock/receipt" className={secondaryLinkClass}>
                  Receive stock
                </Link>
              ) : null}
              {canCreateTransfer ? (
                <Link href="/transfers/new" className={buttonLinkClass}>
                  New transfer
                </Link>
              ) : canRequestTransfer ? (
                <Link href="/transfers/request" className={buttonLinkClass}>
                  Request stock
                </Link>
              ) : null}
            </>
          ) : undefined
        }
      />

      <SegmentedLinks
        label="Reporting period"
        items={RANGE_OPTIONS.map((option) => ({
          label: option.label,
          href: `/?range=${option.key}`,
          active: option.key === range.key,
        }))}
      />

      <div className="space-y-2.5 sm:space-y-3">
        <StatGrid>
          <Stat
            label="Available to sell"
            value={`${qty(unitsAvailable)} pcs`}
            hint={`${qty(unitsOnHand)} pcs on hand minus reserved`}
            href="/stock"
          />
          <Stat
            label="Expiry at risk"
            value={formatMoney(expiryValue90)}
            hint={
              expiredValue > 0
                ? `Plus ${formatMoney(expiredValue)} already expired`
                : "At cost, expiring within 90 days"
            }
            tone={
              expiredValue > 0
                ? "danger"
                : expiryValue90 > 0
                  ? "warning"
                  : "default"
            }
            href="/stock"
          />
          <Stat
            label="Reserved"
            value={`${qty(unitsReserved)} pcs`}
            hint={
              unitsOnHand > 0
                ? `${reservedShare}% of sellable stock`
                : "No stock"
            }
            tone={reservedShare >= 20 ? "warning" : "default"}
          />
          {canUseTransfers ? (
            <Stat
              label="In transit"
              value={`${qty(unitsInTransit)} pcs`}
              hint={
                activeTransfers.length > 0
                  ? `${activeTransfers.length} open transfer${
                      activeTransfers.length === 1 ? "" : "s"
                    }`
                  : "No open transfers"
              }
              href="/transfers"
            />
          ) : null}
        </StatGrid>

        <StatGrid>
          <Stat
            label="Stock value at cost"
            value={formatMoney(stockValue)}
            hint="Includes in-transit stock"
          />
          <Stat
            label={`Received in · ${range.label}`}
            value={`${qty(unitsIn)} pcs`}
            hint="Purchases, returns, adjustments"
            tone="success"
          />
          <Stat
            label={`Issued out · ${range.label}`}
            value={`${qty(unitsOut)} pcs`}
            hint="Returns, disposals, adjustments"
            tone="warning"
          />
          <Stat
            label="Net change"
            value={`${netChange > 0 ? "+" : ""}${qty(netChange)} pcs`}
            hint="Excludes internal transfers"
            tone={netChange < 0 ? "warning" : "default"}
          />
        </StatGrid>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2">
          <PanelHeader
            title="Stock movement"
            description={`Inbound and outbound units · ${bucketSpanLabel(range)}`}
          />
          {flow.rows.length === 0 ? (
            <EmptyState
              compact
              title="No stock movements in this period"
              description="Choose a longer period, or post a receipt or transfer to see the flow here."
            />
          ) : unitsIn + unitsOut === 0 ? (
            <EmptyState
              compact
              title="Only internal transfers in this period"
              description="Transfers move stock between your locations and net to zero, so there is no inbound or outbound total to chart. See the movement mix for transfer volumes."
            />
          ) : (
            <ColumnChart
              series={[
                { key: "in", label: "Received in", className: "bg-success" },
                { key: "out", label: "Issued out", className: "bg-accent/80" },
              ]}
              points={perBucket}
              labelEvery={
                perBucket.length <= 7 ? 1 : perBucket.length <= 14 ? 2 : 6
              }
              summary={`Inbound and outbound units per ${
                range.days <= 31 ? "day" : "week"
              } from ${formatDate(range.startDay)} to ${formatDate(
                range.endDay,
              )}: ${qty(unitsIn)} units in, ${qty(unitsOut)} units out.`}
              caption={
                <>
                  Purchase receipts, returns, sales and adjustments only.
                  Internal transfers net to zero and are left out so the bars
                  are the real change in owned stock.
                  {flow.truncated
                    ? " Totals cover the most recent 2,000 ledger rows in this period."
                    : ""}
                </>
              }
            />
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title="Movement mix"
            description="Units moved by ledger type, transfers included."
          />
          <BarList
            items={mixItems}
            emptyLabel="Nothing moved in this period."
          />
        </Panel>
      </div>

      <Panel>
        <PanelHeader
          title="Needs attention"
          description="Derived from balances, the ledger and open documents — not targets."
        />
        {insights.length === 0 ? (
          <EmptyState
            compact
            title="Nothing needs attention"
            description="No expired or near-expiry stock, no stalled transfer and no idle stock in this period."
          />
        ) : (
          <ul className="grid sm:grid-cols-2">
            {insights.map((insight) => (
              <li
                key={insight.key}
                className="border-border flex items-start gap-2.5 border-b px-4 py-3 sm:px-5 sm:odd:border-r"
              >
                <span
                  className={`mt-1.5 size-1.5 shrink-0 rounded-full ${
                    insight.tone === "danger"
                      ? "bg-danger"
                      : insight.tone === "warning"
                        ? "bg-warning"
                        : "bg-info"
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-[12.5px] font-medium">{insight.title}</p>
                  <p className="text-muted-foreground mt-0.5 text-[11.5px]">
                    {insight.detail}
                  </p>
                  {insight.href ? (
                    <Link
                      href={insight.href}
                      className="text-accent-foreground mt-1 inline-flex items-center gap-1 text-[11.5px] font-medium hover:underline"
                    >
                      {insight.hrefLabel ?? "Open"}{" "}
                      <ArrowRight className="size-3" aria-hidden />
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {canUseTransfers ? (
            <Panel>
              <PanelHeader
                title="Transfers in progress"
                description="Documents that still need dispatch, receipt or closure."
                actions={
                  <Link
                    href="/transfers"
                    className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
                  >
                    All transfers <ArrowRight className="size-3" aria-hidden />
                  </Link>
                }
              />
              {activeTransfers.length === 0 ? (
                <EmptyState
                  compact
                  title="No transfers in progress"
                  description="Drafts, dispatched stock and partially received transfers appear here."
                  action={
                    canCreateTransfer ? (
                      <Link
                        href="/transfers/new"
                        className={secondaryLinkClass}
                      >
                        Create a transfer
                      </Link>
                    ) : canRequestTransfer ? (
                      <Link
                        href="/transfers/request"
                        className={secondaryLinkClass}
                      >
                        Request stock
                      </Link>
                    ) : undefined
                  }
                />
              ) : (
                <ul className="divide-border divide-y">
                  {activeTransfers.slice(0, 6).map((transfer) => (
                    <li key={transfer.id}>
                      <Link
                        href={`/transfers/${transfer.id}`}
                        className="hover:bg-surface-muted/60 flex items-center gap-3 px-4 py-2.5 sm:px-5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium">
                            {transfer.transferNo}
                            <span className="text-muted-foreground font-normal">
                              {" "}
                              · {transfer.sourceLocationName} →{" "}
                              {transfer.destinationLocationName}
                            </span>
                          </p>
                          <p className="text-muted-foreground mt-0.5 text-[11.5px]">
                            {transfer.lineCount} line
                            {transfer.lineCount === 1 ? "" : "s"} ·{" "}
                            {transfer.totalQty} pcs ·{" "}
                            {formatDateTime(transfer.createdAt)}
                          </p>
                        </div>
                        <StatusBadge status={transfer.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          ) : null}

          <Panel>
            <PanelHeader
              title="Recent movements"
              description="Newest stock postings across your locations."
              actions={
                <Link
                  href="/stock"
                  className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
                >
                  Stock ledger <ArrowRight className="size-3" aria-hidden />
                </Link>
              }
            />
            {recentMovements.length === 0 ? (
              <EmptyState
                compact
                title="No movements yet"
                description="Opening stock, receipts and transfers will show up here."
              />
            ) : (
              <ul className="divide-border divide-y">
                {recentMovements.slice(0, 6).map((movement) => (
                  <li
                    key={movement.id}
                    className="flex items-center gap-3 px-4 py-2.5 sm:px-5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px]">
                        <span className="font-medium tabular-nums">
                          {movement.sku}
                        </span>{" "}
                        <span className="text-muted-foreground">
                          {movementTypeLabel(movement.movementType)}
                        </span>
                      </p>
                      <p className="text-muted-foreground mt-0.5 truncate text-[11.5px]">
                        {movementRouteLabel(movement)} ·{" "}
                        {formatDateTime(movement.createdAt)}
                      </p>
                    </div>
                    <MovementQuantity
                      movementType={movement.movementType}
                      signedQty={movement.signedQty}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel>
            <PanelHeader
              title="Expiry watch"
              description="Sellable batches already expired or expiring within 90 days."
            />
            {expiring.length === 0 ? (
              <EmptyState
                compact
                title="Nothing expiring soon"
                description="No sellable batch expires in the next 90 days."
              />
            ) : (
              <ul className="divide-border divide-y">
                {expiring.map((row) => (
                  <li key={row.id} className="px-4 py-2.5 sm:px-5">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-[13px] font-medium">
                        {row.sku}
                      </p>
                      <span
                        className={`shrink-0 text-[11.5px] font-medium tabular-nums ${
                          row.days < 0
                            ? "text-danger"
                            : row.days <= 30
                              ? "text-warning"
                              : "text-muted-foreground"
                        }`}
                      >
                        {row.days < 0
                          ? `${Math.abs(row.days)}d overdue`
                          : `${row.days}d left`}
                      </span>
                    </div>
                    <p className="text-muted-foreground mt-0.5 truncate text-[11.5px]">
                      {row.batchNo ?? "No batch"} · {formatDate(row.expiryDate)}{" "}
                      · {row.onHand} pcs · {row.locationCode}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel>
            <PanelHeader
              title="Value by location"
              description="Sellable stock at cost, excluding in transit."
            />
            <BarList
              items={valueByLocation.slice(0, 5).map(([name, value]) => ({
                key: name,
                label: name,
                value,
                formatted: formatMoney(value),
                hint:
                  locationValueTotal > 0
                    ? `${Math.round((value / locationValueTotal) * 100)}% of stock value`
                    : undefined,
              }))}
              emptyLabel="No sellable stock at a location yet."
            />
          </Panel>

          {canUseTransfers ? (
            <Panel>
              <PanelHeader
                title="Open discrepancies"
                description="In-transit stock that never arrived."
              />
              {openDiscrepancyRows.length === 0 ? (
                <EmptyState
                  compact
                  title="No open discrepancies"
                  description="Nothing is waiting to be reconciled."
                />
              ) : (
                <ul className="divide-border divide-y">
                  {openDiscrepancyRows.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start gap-2 px-4 py-2.5 sm:px-5"
                    >
                      <span className="text-warning mt-0.5 text-[13px] font-medium tabular-nums">
                        {item.qty} pcs
                      </span>
                      <p className="text-muted-foreground min-w-0 flex-1 text-[11.5px]">
                        {item.reason}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              {openDiscrepancyCount > openDiscrepancyRows.length ? (
                <p className="text-muted-foreground border-border border-t px-4 py-2 text-[11.5px] sm:px-5">
                  Showing {openDiscrepancyRows.length} of {openDiscrepancyCount}{" "}
                  ·{" "}
                  <Link href="/transfers" className="underline">
                    see all
                  </Link>
                </p>
              ) : null}
            </Panel>
          ) : null}

          {canReadProcurement ? (
            <Panel>
              <PanelHeader title="Procurement" />
              <ul className="text-[12.5px]">
                <li>
                  <Link
                    href="/procurement/requisitions"
                    className="hover:bg-surface-muted/60 flex items-center justify-between gap-2 px-4 py-2.5 sm:px-5"
                  >
                    <span>Requisitions awaiting approval</span>
                    <span className="text-muted-foreground tabular-nums">
                      {submittedRequisitions.length}
                    </span>
                  </Link>
                </li>
                <li className="border-border border-t">
                  <Link
                    href="/procurement/purchase-orders"
                    className="hover:bg-surface-muted/60 flex items-center justify-between gap-2 px-4 py-2.5 sm:px-5"
                  >
                    <span>Open purchase orders</span>
                    <span className="text-muted-foreground tabular-nums">
                      {openOrders.length}
                    </span>
                  </Link>
                </li>
                <li className="border-border border-t">
                  <Link
                    href="/procurement/purchase-orders"
                    className="hover:bg-surface-muted/60 flex items-center justify-between gap-2 px-4 py-2.5 sm:px-5"
                  >
                    <span>Expected within 7 days</span>
                    <span className="text-muted-foreground tabular-nums">
                      {dueThisWeek.length}
                    </span>
                  </Link>
                </li>
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}
