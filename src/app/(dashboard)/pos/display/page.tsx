import { requireCapability } from "@/lib/auth/viewer";
import { getPosSettings, listPosLocations } from "@/modules/pos/server";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { CustomerDisplay } from "./customer-display";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PosDisplayPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCapability("pos.read");
  const params = await searchParams;
  const locations = await listPosLocations();

  if (locations.length === 0) {
    return (
      <Panel>
        <EmptyState
          title="No POS branch available"
          description="Assign an active retail branch to use the customer display."
        />
      </Panel>
    );
  }

  const requested = firstParam(params.loc);
  const location =
    locations.find((item) => item.id === requested) ?? locations[0];
  const settings = await getPosSettings(location.id);

  return (
    <CustomerDisplay
      locations={locations.map((l) => ({
        id: l.id,
        code: l.code,
        name: l.name,
      }))}
      initialLocationId={location.id}
      initialLocationName={location.name}
      initialUpiId={settings?.upiId ?? null}
      initialUpiPayeeName={settings?.upiPayeeName ?? null}
    />
  );
}
