import { requireAdmin } from "@/lib/auth/session";
import Link from "next/link";
import { listLocations } from "@/modules/locations/server";
import {
  getManagerPasscodes,
  isAdminStaff,
  isConsoleManaged,
  isCurrentViewerOwner,
  listStaff,
} from "@/modules/staff/server";
import { DeleteStaffButton } from "./delete-staff-button";
import { ManagerPasscodeCard } from "./manager-passcode-card";
import { buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type StaffRow = Awaited<ReturnType<typeof listStaff>>[number];

function getColumns(
  viewerId: string,
  canManageOwner: boolean,
): Column<StaffRow>[] {
  return [
    {
      key: "name",
      header: "Staff",
      primary: true,
      cell: (row) => (
        <span className="block min-w-0">
          <span className="font-medium">{row.fullName || "Unnamed"}</span>
          <span className="text-muted-foreground block truncate text-[12px]">
            @{row.username ?? row.email ?? "unknown"}
          </span>
        </span>
      ),
    },
    {
      key: "type",
      header: "Type",
      cell: (row) =>
        isAdminStaff(row) ? (
          <span className="text-accent font-medium">Admin</span>
        ) : (
          <span>
            {row.roles.map((role) => role.name).join(", ") || "No role"}
          </span>
        ),
    },
    {
      key: "locations",
      header: "Locations",
      cell: (row) =>
        row.locations.length > 0 ? (
          <span className="text-muted-foreground">
            {row.locations.map((location) => location.code).join(", ")}
          </span>
        ) : (
          <span className="text-muted-foreground">All (admin)</span>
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
      cell: (row) => {
        const isOwnerRow = row.roles.some((r) => r.code === "owner");
        const locked = isConsoleManaged(row) || (isOwnerRow && !canManageOwner);
        if (locked) {
          return (
            <span className="text-muted-foreground text-[12px]">
              {isConsoleManaged(row) ? "Managed in SQL" : "Owner"}
            </span>
          );
        }
        return (
          <span className="inline-flex items-start justify-end gap-3">
            <Link
              href={`/admin/users/${row.id}`}
              className="text-accent text-[12.5px] font-medium hover:underline"
            >
              Edit
            </Link>
            {row.id !== viewerId ? (
              <DeleteStaffButton
                userId={row.id}
                label={row.fullName || row.username || "this user"}
                compact
              />
            ) : null}
          </span>
        );
      },
    },
  ];
}

export default async function AdminUsersPage() {
  const viewer = await requireAdmin();
  const [staff, allLocations, passcodes, canManageOwner] = await Promise.all([
    listStaff(),
    listLocations(),
    getManagerPasscodes(),
    isCurrentViewerOwner(),
  ]);
  const columns = getColumns(viewer.id, canManageOwner);
  const locations = allLocations.filter(
    (l) => !l.is_system && l.type !== "in_transit",
  );
  const active = staff.filter((row) => row.isActive).length;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Admin"
        title="Staff"
        subtitle="Create admin and user accounts, assign roles and locations, and switch access off."
        actions={
          <Link href="/admin/users/new" className={buttonLinkClass}>
            Add staff
          </Link>
        }
        meta={
          <span>
            {staff.length} account{staff.length === 1 ? "" : "s"} · {active}{" "}
            active
          </span>
        }
      />

      <Panel>
        <PanelHeader
          title="Accounts"
          description="Only owners and super admins can open this console. Owner and multi-role accounts stay SQL-managed."
        />
        <DataTable
          columns={columns}
          rows={staff}
          getKey={(row) => row.id}
          caption="Staff accounts"
          emptyTitle="No staff yet"
          emptyDescription="Create the first admin or branch user."
          emptyAction={
            <Link href="/admin/users/new" className={buttonLinkClass}>
              Add staff
            </Link>
          }
        />
      </Panel>

      <Panel>
        <PanelHeader
          title="1-hour Manager Unlock Passcode"
          description="Allows counter staff to unlock Branch Manager permissions for 1 hour without signing out. Does not grant Admin console access."
        />
        <ManagerPasscodeCard
          locations={locations.map((l) => ({
            id: l.id,
            code: l.code,
            name: l.name,
          }))}
          passcodes={passcodes}
        />
      </Panel>
    </div>
  );
}
