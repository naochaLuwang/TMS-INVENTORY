import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import { listPurchaseOrders } from "@/modules/procurement/server";
import { formatDate, formatMoney } from "@/lib/format";
import { backLinkClass, buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type OrderRow = Awaited<ReturnType<typeof listPurchaseOrders>>[number];

const columns: Column<OrderRow>[] = [
  {
    key: "po",
    header: "PO",
    primary: true,
    cell: (row) => (
      <Link
        href={`/procurement/purchase-orders/${row.id}`}
        className="font-mono text-[12.5px] font-medium hover:underline"
      >
        {row.poNo}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    key: "supplier",
    header: "Supplier",
    cell: (row) => row.supplierName,
  },
  {
    key: "location",
    header: "Location",
    cell: (row) => row.locationName,
  },
  {
    key: "orderDate",
    header: "Order date",
    cell: (row) => (
      <span className="text-muted-foreground">{formatDate(row.orderDate)}</span>
    ),
  },
  {
    key: "expected",
    header: "Expected",
    cell: (row) => (
      <span className="text-muted-foreground">
        {formatDate(row.expectedDate)}
      </span>
    ),
  },
  {
    key: "lines",
    header: "Lines",
    align: "right",
    hideOnMobile: true,
    cell: (row) => row.lineCount,
  },
  {
    key: "value",
    header: "Value",
    align: "right",
    cell: (row) => formatMoney(row.totalValue),
  },
];

export default async function PurchaseOrdersPage() {
  const viewer = await requireCapability("procurement.read");
  const orders = await listPurchaseOrders();

  return (
    <div className="space-y-5">
      <div>
        <Link href="/procurement" className={backLinkClass}>
          ← Procurement
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Procurement"
            title="Purchase orders"
            subtitle="Ordered quantities and the receipts booked against them."
            actions={
              can(viewer, "procurement.write") ? (
                <Link
                  href="/procurement/purchase-orders/new"
                  className={buttonLinkClass}
                >
                  New purchase order
                </Link>
              ) : null
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="All purchase orders"
          description="A purchase order never increases stock; only a posted goods receipt does."
        />
        <DataTable
          columns={columns}
          rows={orders}
          getKey={(row) => row.id}
          caption="Purchase orders"
          emptyTitle="No purchase orders yet"
          emptyDescription="Create one after a requisition is approved, or directly when a supplier is known."
          emptyAction={
            can(viewer, "procurement.write") ? (
              <Link
                href="/procurement/purchase-orders/new"
                className={buttonLinkClass}
              >
                New purchase order
              </Link>
            ) : undefined
          }
        />
      </Panel>
    </div>
  );
}
