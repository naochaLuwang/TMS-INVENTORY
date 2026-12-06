import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { listBalances, listMovements } from "@/modules/inventory/server";
import { listTransfers } from "@/modules/transfers/server";
import {
  listPurchaseOrders,
  listRequisitions,
} from "@/modules/procurement/server";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { movementRouteLabel, movementTypeLabel } from "@/lib/movements";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { MovementQuantity } from "@/components/ui/movement-quantity";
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

function istDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
}

function daysUntil(date: string, today: string) {
  return Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
      86_400_000,
  );
}

export default async function OverviewPage() {
  const [balances, movements, transfers, requisitions, orders, discrepancies] =
    await Promise.all([
      listBalances(),
      listMovements(),
      listTransfers(),
      listRequisitions(),
      listPurchaseOrders(),
      createClient().then((supabase) =>
        supabase
          .from("transfer_discrepancies")
          .select("id, qty, reason, status")
          .eq("status", "open")
          .order("created_at", { ascending: false })
          .limit(5),
      ),
    ]);

  const today = istDate();
  const sellable = balances.filter((row) => row.classification === "sellable");
  const unitsOnHand = sellable.reduce((sum, row) => sum + row.onHand, 0);
  const unitsReserved = sellable.reduce((sum, row) => sum + row.reserved, 0);
  const inTransitUnits = balances
    .filter((row) => row.locationCode === "IN-TRANSIT")
    .reduce((sum, row) => sum + row.onHand, 0);
  const stockValue = sellable.reduce(
    (sum, row) => sum + row.onHand * row.avgUnitCost,
    0,
  );

  const expiring = sellable
    .filter((row) => row.expiryDate && row.onHand > 0)
    .map((row) => ({ ...row, days: daysUntil(row.expiryDate!, today) }))
    .filter((row) => row.days <= 90)
    .sort((a, b) => a.days - b.days)
    .slice(0, 6);

  const expiredCount = expiring.filter((row) => row.days < 0).length;
  const activeTransfers = transfers.filter((transfer) =>
    ACTIVE_TRANSFER_STATUSES.includes(transfer.status),
  );
  const openDiscrepancies = discrepancies.data ?? [];
  const submittedRequisitions = requisitions.filter(
    (row) => row.status === "submitted",
  );
  const openOrders = orders.filter((row) =>
    ["submitted", "approved", "ordered", "partially_received"].includes(
      row.status,
    ),
  );

  return (
    <div className="space-y-6 sm:space-y-7">
      <PageHeader
        eyebrow="Operations"
        title="Overview"
        subtitle="What is on hand, what is moving, and what needs a decision today."
        actions={
          <>
            <Link href="/stock/receipt" className={secondaryLinkClass}>
              Receive stock
            </Link>
            <Link href="/transfers/new" className={buttonLinkClass}>
              New transfer
            </Link>
          </>
        }
      />

      <StatGrid>
        <Stat
          label="Sellable on hand"
          value={`${unitsOnHand.toLocaleString("en-IN")} pcs`}
          hint={`${balances.length} balance rows`}
          href="/stock"
        />
        <Stat
          label="Reserved"
          value={`${unitsReserved.toLocaleString("en-IN")} pcs`}
          hint="Promised to open documents"
          tone={unitsReserved > 0 ? "warning" : "default"}
        />
        <Stat
          label="In transit"
          value={`${inTransitUnits.toLocaleString("en-IN")} pcs`}
          hint={
            activeTransfers.length > 0
              ? `${activeTransfers.length} open transfers`
              : "No open transfers"
          }
          href="/transfers"
        />
        <Stat
          label="Stock value at cost"
          value={formatMoney(stockValue)}
          hint="Moving weighted average"
        />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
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
                  <Link href="/transfers/new" className={secondaryLinkClass}>
                    Create a transfer
                  </Link>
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
            {movements.length === 0 ? (
              <EmptyState
                compact
                title="No movements yet"
                description="Opening stock, receipts and transfers will show up here."
              />
            ) : (
              <ul className="divide-border divide-y">
                {movements.slice(0, 6).map((movement) => (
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
              description="Sellable batches expiring within 90 days."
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
            {expiredCount > 0 ? (
              <p className="border-danger/20 bg-danger-soft text-danger border-t px-4 py-2 text-[11.5px] sm:px-5">
                {expiredCount} expired batch
                {expiredCount === 1 ? "" : "es"} still hold sellable stock.
              </p>
            ) : null}
          </Panel>

          <Panel>
            <PanelHeader
              title="Open discrepancies"
              description="In-transit stock that never arrived."
            />
            {openDiscrepancies.length === 0 ? (
              <EmptyState
                compact
                title="No open discrepancies"
                description="Nothing is waiting to be reconciled."
              />
            ) : (
              <ul className="divide-border divide-y">
                {openDiscrepancies.map((item) => (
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
          </Panel>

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
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
