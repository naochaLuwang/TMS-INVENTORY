import Link from "next/link";
import { redirect } from "next/navigation";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import { listAdjustments } from "@/modules/inventory/server";
import { formatDateTime } from "@/lib/format";
import { backLinkClass, buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type Row = Awaited<ReturnType<typeof listAdjustments>>[number];

const columns: Column<Row>[] = [
  {
    key: "document",
    header: "Document",
    primary: true,
    cell: (row) => (
      <Link
        href={`/stock/adjustments/${row.id}`}
        className="font-mono text-[12.5px] font-medium hover:underline"
      >
        {row.adjustmentNo}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    key: "location",
    header: "Location",
    cell: (row) => row.locationName,
  },
  {
    key: "reason",
    header: "Reason",
    cell: (row) => row.reason,
  },
  {
    key: "requested",
    header: "Submitted by",
    hideOnMobile: true,
    cell: (row) => row.requestedByName,
  },
  {
    key: "submitted",
    header: "Submitted",
    cell: (row) => (
      <span className="text-muted-foreground">
        {formatDateTime(row.submittedAt)}
      </span>
    ),
  },
];

export default async function AdjustmentsPage() {
  const viewer = await getViewer();
  if (!canAny(viewer, ["inventory.adjust", "inventory.adjust.approve"])) {
    redirect("/dashboard");
  }

  const adjustments = await listAdjustments();
  const canCreate = can(viewer, "inventory.adjust");

  return (
    <div className="space-y-5">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Inventory"
            title="Adjustments"
            subtitle="Corrections waiting for approval, and the history of those already decided."
            actions={
              canCreate ? (
                <Link href="/stock/adjustment" className={buttonLinkClass}>
                  New adjustment
                </Link>
              ) : null
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="All adjustments"
          description="A submitted adjustment moves no stock until an approver at its location approves it."
        />
        <DataTable
          columns={columns}
          rows={adjustments}
          getKey={(row) => row.id}
          caption="Stock adjustments"
          emptyTitle="No adjustments yet"
          emptyDescription={
            canCreate
              ? "Record a signed correction and send it for approval."
              : "Approved and submitted adjustments will appear here."
          }
          emptyAction={
            canCreate ? (
              <Link href="/stock/adjustment" className={buttonLinkClass}>
                New adjustment
              </Link>
            ) : null
          }
        />
      </Panel>
    </div>
  );
}
