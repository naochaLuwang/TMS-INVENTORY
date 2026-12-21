import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminPosStation, listPosLocations } from "@/modules/pos/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StationForm } from "../station-form";

export default async function EditStationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const station = await getAdminPosStation(id);
  if (!station) notFound();

  const locations = await listPosLocations();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/admin/stations" className={backLinkClass}>
          ← POS stations
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Admin"
            title={station.name}
            subtitle="Rename the station, move it to another location, reset its passcode, or switch it off."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Station details" />
        <div className="px-4 py-4 sm:px-5">
          <StationForm locations={locations} station={station} />
        </div>
      </Panel>
    </div>
  );
}
