import Link from "next/link";
import { Store } from "lucide-react";
import { can, isBeautyAdvisorUser, requireCapability } from "@/lib/auth/viewer";
import {
  getOpenShift,
  getPosSettings,
  listLocationSalesAssociates,
  listLocationStations,
  listPosLocations,
  listPosProducts,
} from "@/modules/pos/server";
import { getPosStationSession } from "@/modules/pos/station-session";
import { istDayKey } from "@/lib/date-range";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  backLinkClass,
  buttonLinkClass,
  primaryButtonClass,
  secondaryLinkClass,
} from "@/components/shared/form";
import { LocationPicker } from "../../location-picker";
import { LockStationButton, StationGate } from "../../station-gate";
import { PosTerminal } from "../../terminal";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function NewSalePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("pos.sell");
  const params = await searchParams;
  const locations = await listPosLocations();

  if (locations.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Point of sale" title="New sale" />
        <Panel>
          <div className="mx-auto max-w-md px-4 py-10 text-center">
            <div className="bg-surface-muted text-muted-foreground mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full">
              <Store className="size-5" aria-hidden />
            </div>
            <h2 className="text-[15px] font-semibold tracking-tight">
              No POS branch available
            </h2>
            <p className="text-muted-foreground mt-1.5 text-[12.5px] leading-relaxed">
              POS is enabled for retail branches only (warehouses are hidden).
              Assign an active branch to your account or create one in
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
  const stationSession = await getPosStationSession();
  const station =
    stationSession?.locationId === location.id ? stationSession : null;
  const shift = station ? await getOpenShift(location.id) : null;

  const header = (
    <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/pos/sales?loc=${location.id}`} className={backLinkClass}>
          ← Sales
        </Link>
        <h1 className="text-[20px] font-semibold tracking-tight">New sale</h1>
        {locations.length === 1 ? (
          <span className="border-border bg-surface text-muted-foreground rounded-md border px-2 py-0.5 text-[11.5px] font-medium">
            {location.code} · {location.name}
          </span>
        ) : (
          <LocationPicker
            action="/pos/sales/new"
            locations={locations}
            selectedId={location.id}
            inline
          />
        )}
        {station ? (
          <span className="text-muted-foreground text-[12px]">
            {station.stationName}
          </span>
        ) : null}
        {shift ? (
          <>
            <StatusBadge status={shift.status} />
            <span className="text-muted-foreground font-mono text-[11.5px]">
              {shift.shiftNo}
            </span>
          </>
        ) : null}
        {location.inventoryFrozen ? (
          <StatusBadge status="frozen" label="Stock frozen" />
        ) : null}
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        {station ? (
          <LockStationButton
            locationId={location.id}
            redirectTo="/pos/sales/new"
          />
        ) : null}
      </div>
    </div>
  );

  if (!station) {
    const stations = await listLocationStations(location.id);
    return (
      <div className="space-y-3">
        {header}
        <StationGate
          stations={stations}
          redirectTo="/pos/sales/new"
          locationLabel={`${location.code} · ${location.name}`}
          canManageStations={can(viewer, "admin.roles")}
        />
      </div>
    );
  }

  const [settings, products, associates] = shift
    ? await Promise.all([
        getPosSettings(location.id),
        listPosProducts(location.id),
        listLocationSalesAssociates(location.id),
      ])
    : [null, [], []];

  return (
    <div className="space-y-3">
      {header}

      {!shift ? (
        <Panel>
          <EmptyState
            title="Open a shift first"
            description="A sale is recorded against the open drawer shift at this location."
            action={
              <Link
                href={`/pos/shift?loc=${location.id}`}
                className={primaryButtonClass}
              >
                Open shift
              </Link>
            }
          />
        </Panel>
      ) : (
        <PosTerminal
          locationId={location.id}
          products={products}
          associates={associates}
          settings={settings}
          canDiscount={
            can(viewer, "pos.discount") && !(await isBeautyAdvisorUser())
          }
          canBillDiscount={
            can(viewer, "pos.discount") || can(viewer, "pos.sell")
          }
          canOverride={can(viewer, "pos.price_override")}
          todayIst={istDayKey()}
        />
      )}
    </div>
  );
}
