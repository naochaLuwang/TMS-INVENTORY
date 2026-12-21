import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listAdminPosStations } from "@/modules/pos/server";
import { buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type StationRow = Awaited<ReturnType<typeof listAdminPosStations>>[number];

const columns: Column<StationRow>[] = [
  {
    key: "name",
    header: "Station",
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
        href={`/admin/stations/${row.id}`}
        className="text-accent text-[12.5px] font-medium hover:underline"
      >
        Edit
      </Link>
    ),
  },
];

export default async function AdminStationsPage() {
  await requireAdmin();
  const stations = await listAdminPosStations();
  const active = stations.filter((station) => station.isActive).length;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Admin"
        title="POS stations"
        subtitle="Create passcode-protected terminals at each location and switch them off when needed."
        actions={
          <Link href="/admin/stations/new" className={buttonLinkClass}>
            Add station
          </Link>
        }
        meta={
          <span>
            {stations.length} station{stations.length === 1 ? "" : "s"} ·{" "}
            {active} active
          </span>
        }
      />

      <Panel>
        <PanelHeader
          title="Stations"
          description="Staff still sign in with their own account and permissions. A station passcode only unlocks the terminal at that location."
        />
        <DataTable
          columns={columns}
          rows={stations}
          getKey={(row) => row.id}
          caption="POS stations"
          emptyTitle="No POS stations yet"
          emptyDescription="Add the first counter or till so staff can unlock a terminal."
          emptyAction={
            <Link href="/admin/stations/new" className={buttonLinkClass}>
              Add station
            </Link>
          }
        />
      </Panel>
    </div>
  );
}
