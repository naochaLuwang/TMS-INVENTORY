import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { LocationForm } from "../location-form";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";

export default async function NewLocationPage() {
  await requireCapability("locations.write");
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/locations" className={backLinkClass}>
          ← Locations
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Settings"
            title="New location"
            subtitle="Warehouses, branches and operational zones. Staff access is granted per location."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Location details" />
        <div className="px-4 py-4 sm:px-5">
          <LocationForm />
        </div>
      </Panel>
    </div>
  );
}
