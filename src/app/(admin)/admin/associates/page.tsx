import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listAdminSalesAssociates } from "@/modules/pos/server";
import { buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type AssociateRow = Awaited<
  ReturnType<typeof listAdminSalesAssociates>
>[number];

const columns: Column<AssociateRow>[] = [
  {
    key: "name",
    header: "Associate",
    primary: true,
    cell: (row) => <span className="font-medium">{row.name}</span>,
  },
  {
    key: "location",
    header: "Location",
    cell: (row) => (
      <span className="text-muted-foreground">
        {row.locationCode} · {row.locationName}
      </span>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => (
      <StatusBadge status={row.isActive ? "active" : "inactive"} />
    ),
  },
  {
    key: "actions",
    header: "",
    align: "right",
    cell: (row) => (
      <Link
        href={`/admin/associates/${row.id}`}
        className="text-accent text-[12.5px] font-medium hover:underline"
      >
        Edit
      </Link>
    ),
  },
];

export default async function AdminAssociatesPage() {
  await requireAdmin();
  const associates = await listAdminSalesAssociates();
  const active = associates.filter((row) => row.isActive).length;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Admin"
        title="Sales associates"
        subtitle="Create location-wise associates so cashiers can tag sales at POS checkout."
        actions={
          <Link href="/admin/associates/new" className={buttonLinkClass}>
            Add associate
          </Link>
        }
        meta={
          <span>
            {associates.length} associate{associates.length === 1 ? "" : "s"} ·{" "}
            {active} active
          </span>
        }
      />

      <Panel>
        <PanelHeader
          title="Associates"
          description="Deactivating an associate hides them from checkout while preserving historical sales."
        />
        <DataTable
          columns={columns}
          rows={associates}
          getKey={(row) => row.id}
          caption="Sales associates"
          emptyTitle="No sales associates yet"
          emptyDescription="Add associates for each branch or warehouse to attribute POS sales."
          emptyAction={
            <Link href="/admin/associates/new" className={buttonLinkClass}>
              Add associate
            </Link>
          }
        />
      </Panel>
    </div>
  );
}
