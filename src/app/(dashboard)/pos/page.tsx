import Link from "next/link";
import { Store } from "lucide-react";
import { can, isBeautyAdvisorUser, requireCapability } from "@/lib/auth/viewer";
import {
  getNextPosInvoicePreview,
  getOpenShift,
  getPosSettings,
  listActiveLocationPromos,
  listLocationPosCoupons,
  listLocationSalesAssociates,
  listLocationStations,
  listPosLocations,
  listPosProducts,
} from "@/modules/pos/server";
import { getPosStationSession } from "@/modules/pos/station-session";
import { istDayKey } from "@/lib/date-range";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { buttonLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { StatusBadge } from "@/components/ui/status-badge";
import { listLocationPickupFlags } from "@/modules/locations/server";
import { listActivePickupOrders } from "@/modules/pos/pickup";
import { LocationPicker } from "./location-picker";
import { OpenShiftForm } from "./pos-forms";
import { PickupQueueDrawer } from "./pickup-drawer";
import { LockStationButton, StationGate } from "./station-gate";
import { PosTerminal } from "./terminal";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PosPage({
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
        <PageHeader eyebrow="Point of sale" title="POS" />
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
  const [shift, nextInvoiceNo, pickupFlags] = station
    ? await Promise.all([
        getOpenShift(location.id),
        getNextPosInvoicePreview(location.id),
        listLocationPickupFlags(),
      ])
    : [null, null, new Map<string, boolean>()];

  const pickupEnabled = pickupFlags.get(location.id) ?? false;
  const pickupOrders =
    station && pickupEnabled
      ? await listActivePickupOrders(location.id, location.name, location.code)
      : [];

  const header = (
    <div className="flex min-h-9 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h1 className="text-[20px] font-semibold tracking-tight">POS</h1>
        {locations.length === 1 ? (
          <span className="border-border bg-surface text-muted-foreground rounded-md border px-2 py-0.5 text-[11.5px] font-medium">
            {location.code} · {location.name}
          </span>
        ) : (
          <LocationPicker
            action="/pos"
            locations={locations}
            selectedId={location.id}
            inline
          />
        )}
        {station ? (
          <span className="text-muted-foreground hidden text-[12px] sm:inline">
            {station.stationName}
          </span>
        ) : null}
        {shift ? (
          <>
            <StatusBadge status={shift.status} />
            <span className="text-muted-foreground hidden font-mono text-[11.5px] sm:inline">
              {shift.shiftNo}
            </span>
          </>
        ) : null}
        {nextInvoiceNo ? (
          <span className="border-border bg-surface-muted text-foreground hidden rounded border px-2 py-0.5 font-mono text-[11.5px] font-medium sm:inline">
            Invoice: {nextInvoiceNo}
          </span>
        ) : null}
        {location.inventoryFrozen ? (
          <StatusBadge status="frozen" label="Stock frozen" />
        ) : null}
      </div>

      <div className="flex w-full items-center gap-1.5 overflow-x-auto pb-1 sm:ml-auto sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0">
        {pickupEnabled && station ? (
          <PickupQueueDrawer
            orders={pickupOrders}
            locationId={location.id}
            locationName={location.name}
            shiftId={shift?.id ?? null}
          />
        ) : null}
        <Link
          href={`/pos/display?loc=${location.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className={`${secondaryLinkClass} hidden h-10 whitespace-nowrap sm:inline-flex sm:h-9`}
        >
          Customer display
        </Link>
        <Link
          href={`/pos/sales?loc=${location.id}`}
          className={`${secondaryLinkClass} h-10 whitespace-nowrap sm:h-9`}
        >
          Sales
        </Link>
        <Link
          href={`/pos/shift?loc=${location.id}`}
          className={`${secondaryLinkClass} h-10 whitespace-nowrap sm:h-9`}
        >
          Shift
        </Link>
        {can(viewer, "pos.settings") ? (
          <Link
            href="/pos/settings"
            className={`${secondaryLinkClass} h-10 whitespace-nowrap sm:h-9`}
          >
            Settings
          </Link>
        ) : null}
        {station ? (
          <LockStationButton locationId={location.id} redirectTo="/pos" />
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
          redirectTo="/pos"
          locationLabel={`${location.code} · ${location.name}`}
          canManageStations={can(viewer, "admin.roles")}
        />
      </div>
    );
  }

  const [settings, products, associates, promos, coupons] = shift
    ? await Promise.all([
        getPosSettings(location.id),
        listPosProducts(location.id),
        listLocationSalesAssociates(location.id),
        listActiveLocationPromos(location.id),
        listLocationPosCoupons(location.id),
      ])
    : [null, [], [], [], []];

  const exchangeFrom = firstParam(params.exchangeFrom);
  const initialExchange = exchangeFrom
    ? {
        saleNo: exchangeFrom,
        customerId: firstParam(params.customerId) ?? null,
        customerName: firstParam(params.customerName) ?? null,
        customerPhone: firstParam(params.customerPhone) ?? null,
      }
    : null;

  const beautyAdvisor = await isBeautyAdvisorUser();

  return (
    <div className="space-y-3">
      {header}

      {shift ? (
        <PosTerminal
          locationId={location.id}
          locationName={location.name}
          stationName={station?.stationName ?? null}
          products={products}
          associates={associates}
          promos={promos}
          coupons={coupons}
          settings={settings}
          canDiscount={can(viewer, "pos.discount") && !beautyAdvisor}
          canBillDiscount={
            can(viewer, "pos.discount") || can(viewer, "pos.sell")
          }
          canOverride={can(viewer, "pos.price_override")}
          todayIst={istDayKey()}
          nextInvoiceNo={nextInvoiceNo}
          initialExchange={initialExchange}
        />
      ) : (
        <div className="bg-background/70 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="open-shift-title"
            className="border-border bg-surface w-full max-w-sm rounded-xl border p-5 shadow-2xl"
          >
            <div className="mb-5 text-center">
              <h2 id="open-shift-title" className="text-[15px] font-semibold">
                Open shift to start billing
              </h2>
              <p className="text-muted-foreground mt-1 text-[12px]">
                {station.stationName} · {location.code} · {location.name}.
                <br />
                One shift stays open per branch.
              </p>
            </div>

            {can(viewer, "pos.shift") ? (
              <OpenShiftForm centered />
            ) : (
              <div className="space-y-4 text-center">
                <p className="text-muted-foreground text-[12.5px]">
                  Ask a manager or cashier to open a shift at this branch before
                  selling.
                </p>
                <Link
                  href={`/pos/sales?loc=${location.id}`}
                  className={`${secondaryLinkClass} w-full justify-center`}
                >
                  View sales history
                </Link>
              </div>
            )}

            <div className="mt-3 text-center">
              <Link
                href={`/pos/sales?loc=${location.id}`}
                className="text-muted-foreground hover:text-foreground text-[11.5px] hover:underline"
              >
                View sales history
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
