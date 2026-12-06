import Link from "next/link";
import { listBalances, listMovements } from "@/modules/inventory/server";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { movementRouteLabel, movementTypeLabel } from "@/lib/movements";
import { MovementQuantity } from "@/components/ui/movement-quantity";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DataTable, type Column } from "@/components/ui/data-table";
import { buttonLinkClass, secondaryLinkClass } from "@/components/shared/form";
import type { BalanceRow, MovementRow } from "@/modules/inventory/server";

const balanceColumns: Column<BalanceRow>[] = [
  {
    key: "sku",
    header: "SKU",
    primary: true,
    cell: (row) => (
      <span className="font-mono text-[12.5px] font-medium">{row.sku}</span>
    ),
  },
  {
    key: "product",
    header: "Product",
    cell: (row) => (
      <div className="min-w-0">
        <p className="truncate">{row.productName}</p>
        {row.variantName && row.variantName !== row.productName ? (
          <p className="text-muted-foreground truncate text-[11.5px]">
            {row.variantName}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "location",
    header: "Location",
    cell: (row) => row.locationCode,
  },
  {
    key: "batch",
    header: "Batch",
    cell: (row) => (
      <>
        <span className="tabular-nums">{row.batchNo ?? "—"}</span>
        {row.expiryDate ? (
          <span className="text-muted-foreground">
            {" "}
            · {formatDate(row.expiryDate)}
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: "onHand",
    header: "On hand",
    align: "right",
    cell: (row) => row.onHand,
  },
  {
    key: "reserved",
    header: "Reserved",
    align: "right",
    cell: (row) => (
      <span className={row.reserved > 0 ? "text-warning" : ""}>
        {row.reserved}
      </span>
    ),
  },
  {
    key: "available",
    header: "Available",
    align: "right",
    cell: (row) => row.onHand - row.reserved,
  },
  {
    key: "cost",
    header: "Avg cost",
    align: "right",
    cell: (row) => formatMoney(row.avgUnitCost),
  },
  {
    key: "class",
    header: "Class",
    hideOnMobile: true,
    cell: (row) => (
      <span className="text-muted-foreground capitalize">
        {row.classification}
      </span>
    ),
  },
];

const movementColumns: Column<MovementRow>[] = [
  {
    key: "when",
    header: "When",
    primary: true,
    cell: (row) => (
      <span className="text-muted-foreground text-[12.5px]">
        {formatDateTime(row.createdAt)}
      </span>
    ),
  },
  {
    key: "type",
    header: "Type",
    cell: (row) => movementTypeLabel(row.movementType),
  },
  {
    key: "sku",
    header: "SKU",
    cell: (row) => <span className="font-mono text-[12.5px]">{row.sku}</span>,
  },
  {
    key: "location",
    header: "From / to",
    cell: (row) => movementRouteLabel(row),
  },
  {
    key: "batch",
    header: "Batch",
    hideOnMobile: true,
    cell: (row) => row.batchNo ?? "—",
  },
  {
    key: "qty",
    header: "Qty",
    align: "right",
    cell: (row) => (
      <MovementQuantity
        movementType={row.movementType}
        signedQty={row.signedQty}
      />
    ),
  },
  {
    key: "reference",
    header: "Reference",
    cell: (row) => (
      <span className="text-muted-foreground">
        {row.referenceNo ?? row.reason ?? "—"}
      </span>
    ),
  },
];

export default async function StockPage() {
  const [balances, movements] = await Promise.all([
    listBalances(),
    listMovements(),
  ]);

  const sellable = balances.filter((row) => row.classification === "sellable");
  const unitsOnHand = sellable.reduce((sum, row) => sum + row.onHand, 0);
  const unitsReserved = sellable.reduce((sum, row) => sum + row.reserved, 0);
  const stockValue = sellable.reduce(
    (sum, row) => sum + row.onHand * row.avgUnitCost,
    0,
  );
  const inTransit = balances
    .filter((row) => row.locationCode === "IN-TRANSIT")
    .reduce((sum, row) => sum + row.onHand, 0);

  return (
    <div className="space-y-6 sm:space-y-7">
      <PageHeader
        eyebrow="Inventory"
        title="Stock"
        subtitle="Balances at your locations, with the ledger behind them."
        actions={
          <>
            <Link href="/stock/opening" className={secondaryLinkClass}>
              Opening stock
            </Link>
            <Link href="/stock/adjustment" className={secondaryLinkClass}>
              Adjust
            </Link>
            <Link href="/stock/receipt" className={buttonLinkClass}>
              Receive stock
            </Link>
          </>
        }
      />

      <StatGrid>
        <Stat
          label="Sellable on hand"
          value={`${unitsOnHand.toLocaleString("en-IN")} pcs`}
          hint={`${sellable.length} sellable balance rows`}
        />
        <Stat
          label="Reserved"
          value={`${unitsReserved.toLocaleString("en-IN")} pcs`}
          hint="Held by open transfers"
          tone={unitsReserved > 0 ? "warning" : "default"}
        />
        <Stat
          label="In transit"
          value={`${inTransit.toLocaleString("en-IN")} pcs`}
          hint="Awaiting receipt"
        />
        <Stat
          label="Value at cost"
          value={formatMoney(stockValue)}
          hint="Moving weighted average"
        />
      </StatGrid>

      <Panel>
        <PanelHeader
          title="Balances"
          description="One row per product, location, batch and classification."
        />
        <DataTable
          columns={balanceColumns}
          rows={balances}
          getKey={(row) => row.id}
          caption="Stock balances"
          emptyTitle="No stock balances yet"
          emptyDescription="Post opening stock or receive a purchase order to create balances."
          emptyAction={
            <Link href="/stock/opening" className={secondaryLinkClass}>
              Post opening stock
            </Link>
          }
        />
      </Panel>

      <Panel>
        <PanelHeader
          title="Recent movements"
          description="Append-only ledger, newest first. A transfer writes two rows: “transfer out” leaves the source for in-transit, “transfer in” arrives at the destination, so the two rows are not a gain and a loss."
        />
        <DataTable
          columns={movementColumns}
          rows={movements}
          getKey={(row) => row.id}
          caption="Recent stock movements"
          emptyTitle="No movements yet"
          emptyDescription="Every receipt, transfer and adjustment is recorded here."
        />
      </Panel>
    </div>
  );
}
