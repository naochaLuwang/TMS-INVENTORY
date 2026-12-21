import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { listBalances, listMovementFlow } from "@/modules/inventory/server";
import { listTransfers } from "@/modules/transfers/server";
import {
  listPurchaseOrders,
  listRequisitions,
} from "@/modules/procurement/server";
import { formatDate, formatMoney } from "@/lib/format";
import { movementTypeLabel } from "@/lib/movements";
import type { ReportWindow } from "@/lib/date-range";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { BarList } from "@/components/ui/bar-chart";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ACTIVE_TRANSFER_STATUSES,
  IN_TRANSIT_LOCATION_CODE,
  qty,
  reportHref,
} from "./dashboard-shared";

export async function InventoryTab({
  window,
  locationId,
  canUseTransfers,
  canReadProcurement,
}: {
  window: ReportWindow;
  locationId: string | null;
  canUseTransfers: boolean;
  canReadProcurement: boolean;
}) {
  const [
    balanceSnapshot,
    flow,
    transfers,
    requisitions,
    orders,
    discrepancies,
  ] = await Promise.all([
    listBalances(locationId),
    listMovementFlow(window.fromIso, window.toIso, 2000, locationId),
    canUseTransfers ? listTransfers() : Promise.resolve([]),
    canReadProcurement ? listRequisitions() : Promise.resolve([]),
    canReadProcurement ? listPurchaseOrders() : Promise.resolve([]),
    canUseTransfers
      ? createClient().then((supabase) =>
          supabase
            .from("transfer_discrepancies")
            .select("id, qty, reason, status", { count: "exact" })
            .eq("status", "open")
            .order("created_at", { ascending: false })
            .limit(6),
        )
      : Promise.resolve(null),
  ]);

  const balances = balanceSnapshot.rows;
  const owned = balances.filter((row) => row.classification === "sellable");
  const atLocations = owned.filter(
    (row) => row.locationCode !== IN_TRANSIT_LOCATION_CODE,
  );

  const byType = new Map<string, { qty: number; count: number }>();
  for (const row of flow.rows) {
    const type = byType.get(row.movementType) ?? { qty: 0, count: 0 };
    type.qty += Math.abs(row.signedQty);
    type.count += 1;
    byType.set(row.movementType, type);
  }
  const mixItems = [...byType.entries()]
    .map(([type, stat]) => ({
      key: type,
      label: movementTypeLabel(type),
      value: stat.qty,
      formatted: `${qty(stat.qty)} · ${stat.count}`,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  const valueByLocationMap = new Map<
    string,
    { code: string; name: string; value: number; units: number }
  >();
  for (const row of atLocations) {
    const current = valueByLocationMap.get(row.locationId) ?? {
      code: row.locationCode,
      name: row.locationName,
      value: 0,
      units: 0,
    };
    current.value += row.onHand * row.avgUnitCost;
    current.units += row.onHand;
    valueByLocationMap.set(row.locationId, current);
  }
  const locationValueItems = [...valueByLocationMap.entries()]
    .map(([id, item]) => ({
      key: id,
      label: item.code,
      hint: item.name,
      value: item.value,
      formatted: formatMoney(item.value),
    }))
    .sort((a, b) => b.value - a.value);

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

  const openOrders = orders.filter((o) =>
    ["approved", "ordered", "partially_received"].includes(o.status),
  );
  const openReqs = requisitions.filter((r) =>
    ["submitted", "approved"].includes(r.status),
  );

  const openDiscrepancies = discrepancies?.data ?? [];
  const openDiscrepancyCount = discrepancies?.count ?? openDiscrepancies.length;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <PanelHeader
            title="Movement mix"
            description="Volume by movement type."
            actions={
              <Link
                href={reportHref("/reports/movements", window, locationId)}
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
              >
                Movement report <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          />
          <BarList
            items={mixItems}
            emptyLabel="No movements in this period."
            barClassName="bg-accent/40"
          />
        </Panel>

        <Panel>
          <PanelHeader
            title="Value by location"
            description="Sellable stock at cost."
            actions={
              <Link
                href={reportHref("/reports/stock", window, locationId)}
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
              >
                Valuation <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          />
          <BarList
            items={locationValueItems}
            emptyLabel="No stock on hand."
            barClassName="bg-accent/40"
          />
        </Panel>

        {canReadProcurement ? (
          <Panel>
            <PanelHeader
              title="Procurement"
              description="Open requisitions and purchase orders."
              actions={
                <Link
                  href="/procurement"
                  className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
                >
                  Open <ArrowRight className="size-3" aria-hidden />
                </Link>
              }
            />
            <div className="divide-border divide-y px-4 py-1 text-[13px] sm:px-5">
              <Link
                href="/procurement/requisitions"
                className="hover:bg-surface-muted/50 -mx-4 flex items-center justify-between px-4 py-3 sm:-mx-5 sm:px-5"
              >
                <span>Open requisitions</span>
                <span className="font-semibold tabular-nums">
                  {qty(openReqs.length)}
                </span>
              </Link>
              <Link
                href="/procurement/purchase-orders"
                className="hover:bg-surface-muted/50 -mx-4 flex items-center justify-between px-4 py-3 sm:-mx-5 sm:px-5"
              >
                <span>Open purchase orders</span>
                <span className="font-semibold tabular-nums">
                  {qty(openOrders.length)}
                </span>
              </Link>
              <Link
                href="/procurement/purchase-invoices"
                className="hover:bg-surface-muted/50 -mx-4 flex items-center justify-between px-4 py-3 sm:-mx-5 sm:px-5"
              >
                <span>Purchase invoices</span>
                <ArrowRight
                  className="text-muted-foreground size-3.5"
                  aria-hidden
                />
              </Link>
            </div>
          </Panel>
        ) : null}
      </div>

      {canUseTransfers ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel>
            <PanelHeader
              title="Transfers in progress"
              description={`${qty(activeTransfers.length)} active transfer${activeTransfers.length === 1 ? "" : "s"}.`}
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
                title="No transfers in progress"
                description="Active stock transfers between locations appear here."
              />
            ) : (
              <ul className="divide-border divide-y">
                {activeTransfers.slice(0, 6).map((transfer) => (
                  <li key={transfer.id}>
                    <Link
                      href={`/transfers/${transfer.id}`}
                      className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                    >
                      <span className="min-w-0">
                        <span className="block font-mono text-[12.5px] font-medium">
                          {transfer.transferNo}
                        </span>
                        <span className="text-muted-foreground block truncate text-[11.5px]">
                          {transfer.sourceLocationName} →{" "}
                          {transfer.destinationLocationName} ·{" "}
                          {formatDate(transfer.createdAt)}
                        </span>
                      </span>
                      <StatusBadge status={transfer.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel>
            <PanelHeader
              title="Open discrepancies"
              description={`${qty(openDiscrepancyCount)} unresolved transfer discrepancy report${openDiscrepancyCount === 1 ? "" : "s"}.`}
              actions={
                <Link
                  href="/transfers"
                  className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
                >
                  Review <ArrowRight className="size-3" aria-hidden />
                </Link>
              }
            />
            {openDiscrepancies.length === 0 ? (
              <EmptyState
                title="No open discrepancies"
                description="Shortages or damage flagged while receiving transfers appear here."
              />
            ) : (
              <ul className="divide-border divide-y">
                {openDiscrepancies.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                  >
                    <span className="min-w-0 truncate text-[12.5px]">
                      {item.reason || "Transfer discrepancy"}
                    </span>
                    <span className="text-danger shrink-0 font-mono text-[12px] font-medium tabular-nums">
                      {qty(item.qty)} pcs
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      ) : null}
    </div>
  );
}
