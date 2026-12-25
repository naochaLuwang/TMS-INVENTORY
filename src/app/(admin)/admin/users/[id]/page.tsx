import { requireAdmin } from "@/lib/auth/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StaffForm } from "../staff-form";
import { DeleteStaffButton } from "../delete-staff-button";
import {
  getStaff,
  isConsoleManaged,
  isCurrentViewerOwner,
  listAssignableLocations,
  listRoleMatrix,
  listStaffRoles,
} from "@/modules/staff/server";
import { RoleCapabilityMatrix } from "@/components/shared/role-capability-matrix";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";

export default async function EditStaffPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await requireAdmin();
  const { id } = await params;
  const staff = await getStaff(id);
  if (!staff) notFound();

  const [roles, locations, matrix, canAssignOwner] = await Promise.all([
    listStaffRoles(),
    listAssignableLocations(),
    listRoleMatrix(),
    isCurrentViewerOwner(),
  ]);
  const locked =
    isConsoleManaged(staff) ||
    (staff.roles.some((r) => r.code === "owner") && !canAssignOwner);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/admin/users" className={backLinkClass}>
          ← Staff
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Admin"
            title={staff.fullName || staff.username || "Staff"}
            subtitle="Saving replaces the role and location set. Deactivating also blocks sign-in."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Access" />
        {locked ? (
          <p className="text-muted-foreground px-4 py-5 text-[12.5px] sm:px-5">
            Multi-role accounts (and Owner accounts for non-owners) are managed
            outside this console.
          </p>
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <StaffForm
              roles={roles}
              locations={locations}
              staff={staff}
              canAssignOwner={canAssignOwner}
            />
          </div>
        )}
      </Panel>

      <Panel>
        <PanelHeader
          title="What each role can do"
          description="Everyone works from one location: stock, transfers and procurement are limited to it. The catalogue and suppliers are shared."
        />
        <RoleCapabilityMatrix matrix={matrix} />
      </Panel>

      {!locked && staff.id !== viewer.id ? (
        <Panel>
          <PanelHeader title="Danger zone" />
          <div className="px-4 py-4 sm:px-5">
            <DeleteStaffButton
              userId={staff.id}
              label={staff.fullName || staff.username || "this user"}
            />
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
