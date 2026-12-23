import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { formatDateTime } from "@/lib/format";
import { RANGE_OPTIONS, resolveReportWindow } from "@/lib/date-range";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { SegmentedLinks } from "@/components/ui/segmented-links";
import {
  buttonLinkClass,
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";
import {
  dashboardHref,
  parseDashboardTab,
  type DashboardTab,
} from "./dashboard-shared";
import { OverviewTab } from "./overview-tab";
import { SalesTab } from "./sales-tab";
import { InventoryTab } from "./inventory-tab";
import { MobileDashboardBar } from "./mobile-dashboard-bar";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function TabSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="border-border bg-surface h-24 animate-pulse rounded-lg border"
          />
        ))}
      </div>
      <Panel>
        <div className="h-56 animate-pulse" />
      </Panel>
    </div>
  );
}

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const tab = parseDashboardTab(params.tab);
  const window = resolveReportWindow({
    range: firstParam(params.range),
    from: firstParam(params.from),
    to: firstParam(params.to),
  });
  const renderedAt = new Date();

  const [viewer, allLocations] = await Promise.all([
    getViewer(),
    listLocations(),
  ]);
  if (viewer.posKiosk) redirect("/pos");

  const locationOptions = allLocations.filter(
    (location) =>
      location.is_active &&
      !location.is_system &&
      location.type !== "in_transit",
  );
  const locParam = firstParam(params.loc);
  const selectedLocation =
    locationOptions.find((location) => location.id === locParam) ??
    (locationOptions.length === 1 ? locationOptions[0] : null);
  const locationId = selectedLocation?.id ?? null;

  const canUseTransfers = canAny(viewer, [
    "inventory.transfer",
    "transfer.request",
    "transfer.approve",
  ]);
  const canCreateTransfer =
    can(viewer, "inventory.transfer") && viewer.locationCount >= 2;
  const canRequestTransfer = can(viewer, "transfer.request");
  const canReceive = can(viewer, "inventory.receive");
  const canUsePos = can(viewer, "pos.read") || can(viewer, "pos.sell");
  const canReadOnline = can(viewer, "pos.read");
  const canSell = can(viewer, "pos.sell");
  const canReadProcurement = can(viewer, "procurement.read");
  const canApproveAdjustments = can(viewer, "inventory.adjust.approve");
  const canApproveCounts = can(viewer, "inventory.count.approve");
  const canReplenish = can(viewer, "inventory.replenish");

  const viewTabs: {
    id: DashboardTab;
    label: string;
    mobileLabel?: string;
  }[] = [
    { id: "overview", label: "Overview" },
    ...(canUsePos || canReadOnline
      ? [{ id: "sales" as const, label: "Sales" }]
      : []),
    { id: "inventory", label: "Inventory & Ops", mobileLabel: "Inventory" },
  ];

  const resetHref = dashboardHref({
    window: resolveReportWindow({}),
    tab,
  });
  const tabLinks = viewTabs.map((item) => ({
    label: item.label,
    mobileLabel: item.mobileLabel ?? item.label,
    href: dashboardHref({ window, locationId, tab: item.id }),
    active: item.id === tab,
  }));
  const presetLinks = RANGE_OPTIONS.map((option) => ({
    label: option.label,
    href: dashboardHref({
      window: resolveReportWindow({ range: option.key }),
      locationId,
      tab,
    }),
    active: window.mode === "preset" && window.rangeKey === option.key,
  }));
  const mobileTitle =
    tab === "sales" ? "Sales" : tab === "inventory" ? "Inventory" : "Overview";
  const mobileLocationLabel = selectedLocation
    ? selectedLocation.code
    : "All locations";

  return (
    <div className="space-y-4 lg:space-y-6">
      <MobileDashboardBar
        title={mobileTitle}
        tab={tab}
        tabs={tabLinks.map(({ mobileLabel, ...item }) => ({
          ...item,
          label: mobileLabel,
        }))}
        reportWindow={window}
        locationLabel={mobileLocationLabel}
        locationOptions={locationOptions}
        selectedLocationId={locationId}
        presetLinks={presetLinks}
        resetHref={resetHref}
        showReset={window.mode === "custom" || Boolean(locationId)}
      />

      <div className="hidden space-y-5 lg:block">
        <PageHeader
          eyebrow="Operations"
          title="Overview"
          subtitle="Alerts, sales, stock health and movement across your branches."
          meta={
            <span>
              {selectedLocation
                ? `${selectedLocation.code} · ${selectedLocation.name}`
                : "All locations"}{" "}
              · {window.label} · {formatDateTime(renderedAt.toISOString())}
            </span>
          }
          actions={
            canReceive ||
            canCreateTransfer ||
            canRequestTransfer ||
            canSell ||
            canReadOnline ? (
              <>
                {canSell ? (
                  <Link href="/pos" className={buttonLinkClass}>
                    New sale
                  </Link>
                ) : null}
                {canReadOnline ? (
                  <Link href="/online-orders" className={secondaryLinkClass}>
                    Online orders
                  </Link>
                ) : null}
                {canReceive ? (
                  <Link href="/stock/receipt" className={secondaryLinkClass}>
                    Receive stock
                  </Link>
                ) : null}
                {canCreateTransfer ? (
                  <Link href="/transfers/new" className={secondaryLinkClass}>
                    New transfer
                  </Link>
                ) : canRequestTransfer ? (
                  <Link
                    href="/transfers/request"
                    className={secondaryLinkClass}
                  >
                    Request stock
                  </Link>
                ) : null}
              </>
            ) : undefined
          }
        />

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedLinks label="Dashboard view" items={tabLinks} />
            <SegmentedLinks label="Dashboard period" items={presetLinks} />
          </div>

          <form
            action="/dashboard"
            method="get"
            className="border-border bg-surface shadow-card flex flex-wrap items-end gap-2 rounded-lg border p-3"
          >
            <input type="hidden" name="tab" value={tab} />
            <input type="hidden" name="range" value="custom" />
            {locationOptions.length > 1 ? (
              <div className="w-full space-y-1 sm:w-52">
                <label
                  htmlFor="dash-loc"
                  className="text-muted-foreground text-[10.5px] font-medium tracking-[0.08em] uppercase"
                >
                  Location
                </label>
                <select
                  id="dash-loc"
                  name="loc"
                  defaultValue={locationId ?? ""}
                  className={selectClass}
                >
                  <option value="">All locations</option>
                  {locationOptions.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.code} · {loc.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="w-36 space-y-1">
              <label
                htmlFor="dash-from"
                className="text-muted-foreground text-[10.5px] font-medium tracking-[0.08em] uppercase"
              >
                From
              </label>
              <input
                id="dash-from"
                name="from"
                type="date"
                defaultValue={window.startDay}
                className={inputClass}
              />
            </div>
            <div className="w-36 space-y-1">
              <label
                htmlFor="dash-to"
                className="text-muted-foreground text-[10.5px] font-medium tracking-[0.08em] uppercase"
              >
                To
              </label>
              <input
                id="dash-to"
                name="to"
                type="date"
                defaultValue={window.endDay}
                className={inputClass}
              />
            </div>
            <div className="flex items-center gap-2">
              <button type="submit" className={primaryButtonClass}>
                Apply
              </button>
              {window.mode === "custom" || locationId ? (
                <Link href={resetHref} className={secondaryLinkClass}>
                  Reset
                </Link>
              ) : null}
            </div>
          </form>

          {window.reversed ? (
            <p className="border-warning/30 bg-warning/10 text-warning rounded-md border px-3 py-2 text-[12px]">
              Start and end dates were swapped so the range runs
              chronologically.
            </p>
          ) : null}
        </div>
      </div>

      <Suspense
        key={`${tab}-${locationId ?? "all"}-${window.startDay}-${window.endDay}`}
        fallback={<TabSkeleton />}
      >
        {tab === "sales" ? (
          <SalesTab
            window={window}
            locationId={locationId}
            canUsePos={canUsePos}
            canReadOnline={canReadOnline}
          />
        ) : tab === "inventory" ? (
          <InventoryTab
            window={window}
            locationId={locationId}
            canUseTransfers={canUseTransfers}
            canReadProcurement={canReadProcurement}
          />
        ) : (
          <OverviewTab
            window={window}
            locationId={locationId}
            canUsePos={canUsePos}
            canReadOnline={canReadOnline}
            canUseTransfers={canUseTransfers}
            canApproveAdjustments={canApproveAdjustments}
            canApproveCounts={canApproveCounts}
            canReplenish={canReplenish}
          />
        )}
      </Suspense>
    </div>
  );
}
