import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminSalesAssociate } from "@/modules/pos/server";
import { listLocations } from "@/modules/locations/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { SalesAssociateForm } from "../associate-form";

export default async function EditAssociatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const [associate, locations] = await Promise.all([
    getAdminSalesAssociate(id),
    listLocations(),
  ]);
  if (!associate) notFound();

  const locationOptions = locations
    .filter((location) => !location.is_system)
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
            title={associate.name}
            subtitle={`${associate.locationCode} · ${associate.locationName}`}
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Edit associate" />
        <div className="px-4 py-4 sm:px-5">
          <SalesAssociateForm
            locations={locationOptions}
            associate={associate}
          />
        </div>
      </Panel>
    </div>
  );
}
