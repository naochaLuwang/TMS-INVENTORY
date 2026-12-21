import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { listGoodsReceipts } from "@/modules/procurement/server";
import { formatDate } from "@/lib/format";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type ReceiptRow = Awaited<ReturnType<typeof listGoodsReceipts>>[number];

const columns: Column<ReceiptRow>[] = [
  {
    key: "grn",
    header: "GRN",
    primary: true,
    cell: (row) => (
      <Link
        href={`/procurement/goods-receipts/${row.id}`}
        className="font-mono text-[12.5px] font-medium hover:underline"
      >
        {row.grnNo}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    key: "po",
    header: "PO",
    cell: (row) => <span className="font-mono text-[12px]">{row.poNo}</span>,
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

export default async function GoodsReceiptsPage() {
  await requireCapability("procurement.read");
  const receipts = await listGoodsReceipts();

  return (
    <div className="space-y-5">
      <div>
        <Link href="/procurement" className={backLinkClass}>
          ← Procurement
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Procurement"
            title="Goods receipts"
            subtitle="Draft receipts do not move stock. Posting a receipt increases stock and updates the purchase order. Direct supplier purchases use purchase invoices."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="All goods receipts"
          description="Accepted units become sellable; damaged units are stored as damaged."
        />
        <DataTable
          columns={columns}
          rows={receipts}
          getKey={(row) => row.id}
          caption="Goods receipts"
          emptyTitle="No goods receipts yet"
          emptyDescription="Open a purchase order and choose “Receive goods” to book stock against it."
        />
      </Panel>
    </div>
  );
}
