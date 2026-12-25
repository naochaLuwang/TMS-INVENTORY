import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  listLocationPickupFlags,
  listLocations,
} from "@/modules/locations/server";
import { toggleLocationPickupAction } from "@/modules/locations/actions";
import { buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type LocationRow = Awaited<ReturnType<typeof listLocations>>[number] & {
  pickup_enabled: boolean;
};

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
  const canWrite = can(viewer, "locations.write");
  const [rawLocations, pickupFlags] = await Promise.all([
    listLocations(),
    listLocationPickupFlags(),
  ]);
  const locations: LocationRow[] = rawLocations.map((row) => ({
    ...row,
    pickup_enabled: pickupFlags.get(row.id) ?? false,
  }));

  const tableColumns: Column<LocationRow>[] = [
    ...columns,
    {
      key: "pickup",
      header: "Store pickup",
      cell: (row) => {
        if (row.type !== "branch" || !row.is_active) {
          return <span className="text-muted-foreground">—</span>;
        }
        if (!canWrite) {
          return (
            <span className="text-muted-foreground text-[12px]">
              {row.pickup_enabled ? "Enabled" : "Off"}
            </span>
          );
        }
        return (
          <form action={toggleLocationPickupAction}>
            <input type="hidden" name="locationId" value={row.id} />
            <input
              type="hidden"
              name="enabled"
              value={row.pickup_enabled ? "false" : "true"}
            />
            <button
              type="submit"
              className={`rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                row.pickup_enabled
                  ? "border-success/40 bg-success-soft text-success hover:opacity-80"
                  : "border-border bg-surface text-muted-foreground hover:text-foreground"
              }`}
            >
              {row.pickup_enabled ? "Enabled" : "Disabled"}
            </button>
          </form>
        );
      },
    },
    ...(canWrite
      ? [
          {
            key: "actions",
            header: "",
            align: "right" as const,
            cell: (row: LocationRow) =>
              row.is_system ? (
                <span className="text-muted-foreground text-[12px]">
                  System
                </span>
              ) : (
                <Link
                  href={`/locations/${row.id}/edit`}
                  className="text-accent text-[12.5px] font-medium hover:underline"
                >
                  Edit
                </Link>
              ),
          },
        ]
      : []),
  ];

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
          columns={tableColumns}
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
