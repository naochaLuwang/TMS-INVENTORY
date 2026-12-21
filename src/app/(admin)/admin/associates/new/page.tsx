import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listLocations } from "@/modules/locations/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { SalesAssociateForm } from "../associate-form";

export default async function NewAssociatePage() {
  await requireAdmin();
  const locations = (await listLocations())
    .filter((location) => location.is_active && !location.is_system)
    .map((location) => ({
      id: location.id,
      code: location.code,
      name: location.name,
    }));

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin/associates" className={backLinkClass}>
          ← Sales associates
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Admin"
            title="Add sales associate"
            subtitle="Associates appear in the checkout dropdown for their assigned location."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Associate details" />
        <div className="px-4 py-4 sm:px-5">
          <SalesAssociateForm locations={locations} />
        </div>
      </Panel>
    </div>
  );
}
