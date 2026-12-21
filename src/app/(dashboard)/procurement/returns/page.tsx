import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import { listPurchaseReturns } from "@/modules/procurement/server";
import { postPurchaseReturnAction } from "@/modules/procurement/actions";
import { formatDate } from "@/lib/format";
import {
  backLinkClass,
  buttonLinkClass,
  secondaryButtonSmClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type ReturnRow = Awaited<ReturnType<typeof listPurchaseReturns>>[number];

const columns: Column<ReturnRow>[] = [
  {
    key: "returnNo",
    header: "Return",
    primary: true,
    cell: (row) => (
      <span className="font-mono text-[12.5px] font-medium">
        {row.returnNo}
      </span>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    key: "grn",
    header: "Receipt",
    cell: (row) => <span className="font-mono text-[12px]">{row.grnNo}</span>,
  },
  {
    key: "supplier",
    header: "Supplier",
    cell: (row) => row.supplierName,
  },
  {
    key: "reason",
    header: "Reason",
    cell: (row) => <span className="text-muted-foreground">{row.reason}</span>,
  },
  {
    key: "date",
    header: "Date",
    cell: (row) => (
      <span className="text-muted-foreground">
        {formatDate(row.returnDate)}
      </span>
    ),
  },
  {
    key: "actions",
    header: "",
    cell: (row) =>
      row.status === "draft" ? (
        <form action={postPurchaseReturnAction}>
          <input type="hidden" name="id" value={row.id} />
          <button type="submit" className={secondaryButtonSmClass}>
            Post return
          </button>
        </form>
      ) : null,
  },
];

export default async function PurchaseReturnsPage() {
  const viewer = await requireCapability("procurement.read");
  const returns = await listPurchaseReturns();
  const visibleColumns = can(viewer, "procurement.return")
    ? columns
    : columns.filter((column) => column.key !== "actions");

  return (
    <div className="space-y-5">
      <div>
        <Link href="/procurement" className={backLinkClass}>
          ← Procurement
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Procurement"
            title="Purchase returns"
            subtitle="A return references a posted goods receipt or purchase invoice and moves stock out of the location when posted."
            actions={
              can(viewer, "procurement.return") ? (
                <Link
                  href="/procurement/returns/new"
                  className={buttonLinkClass}
                >
                  New return
                </Link>
              ) : null
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="All purchase returns"
          description="Draft returns do not affect stock until they are posted."
        />
        <DataTable
          columns={visibleColumns}
          rows={returns}
          getKey={(row) => row.id}
          caption="Purchase returns"
          emptyTitle="No purchase returns yet"
          emptyDescription="Return damaged or wrong stock against a posted goods receipt or purchase invoice."
          emptyAction={
            can(viewer, "procurement.return") ? (
              <Link href="/procurement/returns/new" className={buttonLinkClass}>
                New return
              </Link>
            ) : undefined
          }
        />
      </Panel>
    </div>
  );
}
