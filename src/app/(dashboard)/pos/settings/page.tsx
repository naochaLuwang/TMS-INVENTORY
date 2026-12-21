import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { getPosSettings, listPosLocations } from "@/modules/pos/server";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { backLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { LocationPicker } from "../location-picker";
import { PosSettingsForm } from "../pos-forms";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PosSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCapability("pos.settings");
  const params = await searchParams;
  const locations = await listPosLocations();

  if (locations.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Point of sale" title="Receipt settings" />
        <Panel>
          <EmptyState
            title="No POS location available"
            description="Your account is not assigned to an active branch or warehouse."
          />
        </Panel>
      </div>
    );
  }

  const requested = firstParam(params.loc);
  const location =
    locations.find((item) => item.id === requested) ?? locations[0];
  const settings = await getPosSettings(location.id);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/pos" className={backLinkClass}>
          ← Terminal
        </Link>
      </div>

      <PageHeader
        eyebrow="Point of sale"
        title="Receipt settings"
        subtitle="Header, GSTIN, phone and footer printed on this location's receipts."
        meta={
          <span>
            {location.code} · {location.name}
          </span>
        }
        actions={
          <Link href="/pos/shift" className={secondaryLinkClass}>
            Shift
          </Link>
        }
      />

      <LocationPicker
        action="/pos/settings"
        locations={locations}
        selectedId={location.id}
      />

      <Panel>
        <PanelHeader
          title="Receipt details"
          description={
            settings
              ? "These values are used on every printed receipt at this location."
              : "No settings saved yet. The location name is used as the receipt header until you save."
          }
        />
        <PosSettingsForm locationId={location.id} settings={settings} />
      </Panel>
    </div>
  );
}
