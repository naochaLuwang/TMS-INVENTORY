import { requireAdmin } from "@/lib/auth/session";
import Link from "next/link";
import { StaffForm } from "../staff-form";
import {
  isCurrentViewerOwner,
  listAssignableLocations,
  listRoleMatrix,
  listStaffRoles,
} from "@/modules/staff/server";
import { RoleCapabilityMatrix } from "@/components/shared/role-capability-matrix";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";

export default async function NewStaffPage() {
  await requireAdmin();
  const [roles, locations, matrix, canAssignOwner] = await Promise.all([
    listStaffRoles(),
    listAssignableLocations(),
    listRoleMatrix(),
    isCurrentViewerOwner(),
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
            title="Add staff"
            subtitle="Create the username sign-in, then assign one role and the locations the person may work in."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Account details" />
        <div className="px-4 py-4 sm:px-5">
          <StaffForm
            roles={roles}
            locations={locations}
            canAssignOwner={canAssignOwner}
          />
        </div>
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
