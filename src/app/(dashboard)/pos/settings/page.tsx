import Link from "next/link";
import { Store } from "lucide-react";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  getPosSettings,
  listLocationSalesAssociates,
  listLocationStations,
  listPosLocations,
} from "@/modules/pos/server";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  backLinkClass,
  buttonLinkClass,
  secondaryLinkClass,
} from "@/components/shared/form";
import { LocationPicker } from "../location-picker";
import { PosSettingsWorkspace } from "./settings-workspace";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PosSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("pos.settings");
  const params = await searchParams;
  const locations = await listPosLocations();

  if (locations.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Point of sale" title="Receipt settings" />
        <Panel>
          <div className="mx-auto max-w-md px-4 py-10 text-center">
            <div className="bg-surface-muted text-muted-foreground mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full">
              <Store className="size-5" aria-hidden />
            </div>
            <h2 className="text-[15px] font-semibold tracking-tight">
              No POS branch available
            </h2>
            <p className="text-muted-foreground mt-1.5 text-[12.5px] leading-relaxed">
              POS settings apply to retail branches only (warehouses are
              hidden). Assign an active branch to your account or create one in
              Locations.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {can(viewer, "locations.write") ? (
                <Link href="/locations/new" className={buttonLinkClass}>
                  Create branch
                </Link>
              ) : null}
              {can(viewer, "admin.roles") ? (
                <Link href="/admin/users" className={secondaryLinkClass}>
                  Manage staff locations
                </Link>
              ) : null}
            </div>
          </div>
        </Panel>
      </div>
    );
  }

  const requested = firstParam(params.loc);
  const location =
    locations.find((item) => item.id === requested) ?? locations[0];
  const canAdmin = can(viewer, "admin.roles");

  const [settings, stations, associates] = await Promise.all([
    getPosSettings(location.id),
    listLocationStations(location.id),
    listLocationSalesAssociates(location.id),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href={`/pos?loc=${location.id}`} className={backLinkClass}>
          ← Terminal
        </Link>
      </div>

      <PageHeader
        eyebrow="Point of sale"
        title="POS & receipt settings"
        subtitle="Configure receipt header, GSTIN, phone, footer and counter print size."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {locations.length > 1 ? (
              <LocationPicker
                action="/pos/settings"
                locations={locations}
                selectedId={location.id}
                inline
              />
            ) : (
              <span className="border-border bg-surface text-muted-foreground rounded-md border px-2.5 py-1 text-[12px] font-medium">
                {location.code} · {location.name}
              </span>
            )}
            <Link
              href={`/pos/sales?loc=${location.id}`}
              className={secondaryLinkClass}
            >
              Sales
            </Link>
            <Link
              href={`/pos/shift?loc=${location.id}`}
              className={secondaryLinkClass}
            >
              Shift
            </Link>
          </div>
        }
      />

      <PosSettingsWorkspace
        key={location.id}
        location={location}
        settings={settings}
      />

      <div className="grid gap-5 md:grid-cols-2">
        <Panel>
          <PanelHeader
            title="Active POS stations"
            description={`${stations.length} active station${stations.length === 1 ? "" : "s"} at ${location.code}.`}
            actions={
              canAdmin ? (
                <Link href="/admin/stations" className={secondaryLinkClass}>
                  Manage stations
                </Link>
              ) : undefined
            }
          />
          {stations.length === 0 ? (
            <p className="text-muted-foreground px-4 py-4 text-[12.5px] sm:px-5">
              No active stations configured for this branch yet.
            </p>
          ) : (
            <ul className="divide-border divide-y text-[13px]">
              {stations.map((station) => (
                <li
                  key={station.id}
                  className="flex items-center justify-between px-4 py-2.5 sm:px-5"
                >
                  <span className="font-medium">{station.name}</span>
                  <StatusBadge status="active" />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title="Sales associates"
            description={`${associates.length} active associate${associates.length === 1 ? "" : "s"} at ${location.code}.`}
            actions={
              canAdmin ? (
                <Link href="/admin/associates" className={secondaryLinkClass}>
                  Manage associates
                </Link>
              ) : undefined
            }
          />
          {associates.length === 0 ? (
            <p className="text-muted-foreground px-4 py-4 text-[12.5px] sm:px-5">
              No active sales associates configured for this branch yet.
            </p>
          ) : (
            <ul className="divide-border divide-y text-[13px]">
              {associates.map((associate) => (
                <li
                  key={associate.id}
                  className="flex items-center justify-between px-4 py-2.5 sm:px-5"
                >
                  <span className="font-medium">{associate.name}</span>
                  <StatusBadge status="active" />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
