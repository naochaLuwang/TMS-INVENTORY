import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import { listPurchaseInvoices } from "@/modules/procurement/server";
import { formatDate } from "@/lib/format";
import {
  backLinkClass,
  buttonLinkClass,
  secondaryLinkClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type InvoiceRow = Awaited<ReturnType<typeof listPurchaseInvoices>>[number];

const columns: Column<InvoiceRow>[] = [
  {
    key: "invoice",
    header: "Purchase invoice",
    primary: true,
    cell: (row) => (
      <Link
        href={`/procurement/purchase-invoices/${row.id}`}
        className="font-mono text-[12.5px] font-medium hover:underline"
      >
        {row.invoiceNo}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    key: "supplierInvoice",
    header: "Supplier invoice",
    cell: (row) => (
      <span className="font-mono text-[12px]">
        {row.supplierInvoiceNo ?? "—"}
      </span>
    ),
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
    key: "date",
    header: "Receipt date",
    cell: (row) => (
      <span className="text-muted-foreground">
        {formatDate(row.receiptDate)}
      </span>
    ),
  },
];

export default async function PurchaseInvoicesPage() {
  const viewer = await requireCapability("procurement.read");
  const invoices = await listPurchaseInvoices();

  return (
    <div className="space-y-5">
      <div>
        <Link href="/procurement" className={backLinkClass}>
          ← Procurement
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Procurement"
            title="Purchase invoices"
            subtitle="Direct supplier purchases without a purchase order. Draft invoices do not move stock; posting adds accepted units to stock."
            actions={
              can(viewer, "procurement.receive") ? (
                <Link
                  href="/procurement/purchase-invoices/new"
                  className={buttonLinkClass}
                >
                  New purchase invoice
                </Link>
              ) : null
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="All purchase invoices"
          description="Accepted units become sellable; damaged units are stored as damaged. Posted invoices are corrected through purchase returns."
        />
        <DataTable
          columns={columns}
          rows={invoices}
          getKey={(row) => row.id}
          caption="Purchase invoices"
          emptyTitle="No purchase invoices yet"
          emptyDescription="Record a direct supplier invoice to add stock without a purchase order."
          emptyAction={
            can(viewer, "procurement.receive") ? (
              <Link
                href="/procurement/purchase-invoices/new"
                className={secondaryLinkClass}
              >
                New purchase invoice
              </Link>
            ) : undefined
          }
        />
      </Panel>
    </div>
  );
}
