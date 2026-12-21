import { requireAdmin } from "@/lib/auth/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StaffForm } from "../staff-form";
import {
  getStaff,
  isConsoleManaged,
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
  await requireAdmin();
  const { id } = await params;
  const staff = await getStaff(id);
  if (!staff) notFound();

  const [roles, locations, matrix] = await Promise.all([
    listStaffRoles(),
    listAssignableLocations(),
    listRoleMatrix(),
  ]);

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
        {isConsoleManaged(staff) ? (
          <p className="text-muted-foreground px-4 py-5 text-[12.5px] sm:px-5">
            Owner and multi-role accounts are managed in SQL. This console only
            edits single-role users and admins.
          </p>
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <StaffForm roles={roles} locations={locations} staff={staff} />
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
    </div>
  );
}
