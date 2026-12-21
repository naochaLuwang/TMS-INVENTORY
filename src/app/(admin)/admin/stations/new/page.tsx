import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listPosLocations } from "@/modules/pos/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StationForm } from "../station-form";

export default async function NewStationPage() {
  await requireAdmin();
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
            title="Add station"
            subtitle="Give this counter a name and a passcode that staff use to unlock it."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Station details" />
        <div className="px-4 py-4 sm:px-5">
          <StationForm locations={locations} />
        </div>
      </Panel>
    </div>
  );
}
