import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCapability } from "@/lib/auth/viewer";
import { getLocation } from "@/modules/locations/server";
import { LocationForm } from "../../location-form";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";

export default async function EditLocationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireCapability("locations.write");
  const { id } = await params;
  const location = await getLocation(id);
  if (!location) notFound();

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <Link href="/locations" className={backLinkClass}>
          ← Locations
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Settings"
            title={`Edit ${location.name}`}
            subtitle="Update location details, online fulfillment eligibility, and active status."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Location details" />
        {location.is_system ? (
          <p className="text-muted-foreground px-4 py-5 text-[12.5px] sm:px-5">
            System locations (such as in-transit) cannot be edited.
          </p>
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <LocationForm location={location} />
          </div>
        )}
      </Panel>
    </div>
  );
}
