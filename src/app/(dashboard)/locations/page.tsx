import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type LocationRow = Awaited<ReturnType<typeof listLocations>>[number];

const columns: Column<LocationRow>[] = [
  {
    key: "code",
    header: "Code",
    primary: true,
    cell: (row) => (
      <span className="font-mono text-[12.5px] font-medium">{row.code}</span>
    ),
  },
  {
    key: "name",
    header: "Name",
    cell: (row) => row.name,
  },
  {
    key: "type",
    header: "Type",
    cell: (row) => (
      <span className="text-muted-foreground capitalize">
        {row.type.replaceAll("_", " ")}
      </span>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => (
      <StatusBadge
        status={
          row.inventory_frozen
            ? "frozen"
            : row.is_active
              ? "active"
              : "inactive"
        }
      />
    ),
  },
];

export default async function LocationsPage() {
  const viewer = await requireCapability("locations.read");
  const locations = await listLocations();

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Settings"
        title="Locations"
        subtitle="Warehouses, branches and operational zones. Stock and access are scoped per location."
        actions={
          can(viewer, "locations.write") ? (
            <Link href="/locations/new" className={buttonLinkClass}>
              Add location
            </Link>
          ) : null
        }
      />

      <Panel>
        <PanelHeader
          title="Your locations"
          description={`${locations.length} location${locations.length === 1 ? "" : "s"} visible to you.`}
        />
        <DataTable
          columns={columns}
          rows={locations}
          getKey={(row) => row.id}
          caption="Locations"
          emptyTitle="No locations yet"
          emptyDescription="Add the first warehouse or branch before posting stock."
          emptyAction={
            can(viewer, "locations.write") ? (
              <Link href="/locations/new" className={buttonLinkClass}>
                Add location
              </Link>
            ) : undefined
          }
        />
      </Panel>
    </div>
  );
}
