import Link from "next/link";
import { redirect } from "next/navigation";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import { listConversions } from "@/modules/inventory/server";
import { formatDateTime } from "@/lib/format";
import { backLinkClass, buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type Row = Awaited<ReturnType<typeof listConversions>>[number];

const columns: Column<Row>[] = [
  {
    key: "document",
    header: "Document",
    primary: true,
    cell: (row) => (
      <Link
        href={`/stock/conversions/${row.id}`}
        className="font-mono text-[12.5px] font-medium hover:underline"
      >
        {row.conversionNo}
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

export default async function ConversionsPage() {
  const viewer = await getViewer();
  if (!canAny(viewer, ["inventory.convert", "inventory.convert.approve"])) {
    redirect("/dashboard");
  }

  const conversions = await listConversions();
  const canCreate = can(viewer, "inventory.convert");

  return (
    <div className="space-y-5">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Inventory"
            title="Conversions"
            subtitle="Sellable stock turned into testers, gifts with purchase or samples, awaiting approval and decided."
            actions={
              canCreate ? (
                <Link href="/stock/conversion" className={buttonLinkClass}>
                  New conversion
                </Link>
              ) : null
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="All conversions"
          description="A submitted conversion moves no stock until an approver at its location approves it."
        />
        <DataTable
          columns={columns}
          rows={conversions}
          getKey={(row) => row.id}
          caption="Stock conversions"
          emptyTitle="No conversions yet"
          emptyDescription={
            canCreate
              ? "Convert sellable units into testers, GWP or samples and send it for approval."
              : "Submitted and approved conversions will appear here."
          }
          emptyAction={
            canCreate ? (
              <Link href="/stock/conversion" className={buttonLinkClass}>
                New conversion
              </Link>
            ) : null
          }
        />
      </Panel>
    </div>
  );
}
