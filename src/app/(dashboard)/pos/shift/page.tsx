import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  getNextPosInvoicePreview,
  getOpenShift,
  getShiftSummary,
  listCashMovements,
  listLocationStations,
  listPosLocations,
  listRecentShifts,
  listShiftLoyaltyActivity,
  type PosShiftHistoryRow,
} from "@/modules/pos/server";
import { getPosStationSession } from "@/modules/pos/station-session";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { secondaryLinkClass } from "@/components/shared/form";
import { LocationPicker } from "../location-picker";
import { CashMovementForm, CloseShiftForm, OpenShiftForm } from "../pos-forms";
import { LockStationButton, StationGate } from "../station-gate";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function returns(count: number) {
  return `${count} return${count === 1 ? "" : "s"}`;
}

const metricLabelClass =
  "text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase";

const shiftColumns: Column<PosShiftHistoryRow>[] = [
  {
    key: "shift",
    header: "Shift",
    primary: true,
    cell: (shift) => (
      <div>
        <p className="font-mono text-[12.5px] font-medium">
          {shift.status === "closed" ? (
            <Link
              href={`/pos/shift/${shift.id}`}
              className="hover:underline"
              aria-label={`Open shift receipt ${shift.shiftNo}`}
            >
              {shift.shiftNo}
            </Link>
          ) : (
            shift.shiftNo
          )}
        </p>
        <p className="text-muted-foreground text-[11.5px]">
          {formatDateTime(shift.openedAt)}
        </p>
      </div>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (shift) => <StatusBadge status={shift.status} />,
  },
  {
    key: "transactions",
    header: "Transactions",
    align: "right",
    cell: (shift) => shift.salesCount.toLocaleString("en-IN"),
  },
  {
    key: "quantity",
    header: "Qty sold",
    align: "right",
    cell: (shift) => shift.quantitySold.toLocaleString("en-IN"),
  },
  {
    key: "float",
    header: "Opening float",
    align: "right",
    cell: (shift) => formatMoney(shift.openingFloat),
  },
  {
    key: "expected",
    header: "Expected",
    align: "right",
    cell: (shift) =>
      shift.expectedCash === null ? "—" : formatMoney(shift.expectedCash),
  },
  {
    key: "counted",
    header: "Counted",
    align: "right",
    cell: (shift) =>
      shift.countedCash === null ? "—" : formatMoney(shift.countedCash),
  },
  {
    key: "difference",
    header: "Variance",
    align: "right",
    cell: (shift) => {
      if (shift.cashDifference === null) return "—";
      return (
        <span
          className={
            shift.cashDifference < 0
              ? "text-danger"
              : shift.cashDifference > 0
                ? "text-warning"
                : "text-muted-foreground"
          }
        >
          {formatMoney(shift.cashDifference)}
        </span>
      );
    },
  },
  {
    key: "closed",
    header: "Closed",
    hideOnMobile: true,
    cell: (shift) => (shift.closedAt ? formatDateTime(shift.closedAt) : "Open"),
  },
];

export default async function PosShiftPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("pos.read");
  const params = await searchParams;
  const locations = await listPosLocations();

  if (locations.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Point of sale" title="Shift & drawer" />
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
  const stationSession = await getPosStationSession();
  const station =
    stationSession?.locationId === location.id ? stationSession : null;
  const canShift = can(viewer, "pos.shift");

  const actions = (
    <>
      <Link href="/pos/sales" className={secondaryLinkClass}>
        Sales
      </Link>
      <Link href="/pos" className={secondaryLinkClass}>
        Terminal
      </Link>
      {station ? (
        <LockStationButton locationId={location.id} redirectTo="/pos/shift" />
      ) : null}
    </>
  );

  if (!station) {
    const stations = await listLocationStations(location.id);
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Point of sale"
          title="Shift & drawer"
          meta={
            <>
              <span>
                {location.code} · {location.name}
              </span>
              <span>Station locked</span>
            </>
          }
          actions={actions}
        />

        <LocationPicker
          action="/pos/shift"
          locations={locations}
          selectedId={location.id}
        />

        <StationGate stations={stations} redirectTo="/pos/shift" />
      </div>
    );
  }

  const [openShift, recentShifts, invoiceNo] = await Promise.all([
    getOpenShift(location.id),
    listRecentShifts(location.id),
    getNextPosInvoicePreview(location.id),
  ]);
  const [summary, movements, loyaltyActivity] = openShift
    ? await Promise.all([
        getShiftSummary(openShift.id),
        listCashMovements(openShift.id),
        listShiftLoyaltyActivity(openShift.id),
      ])
    : [null, [], []];

  const cashBreakdown = summary
    ? [
        { label: "Opening float", value: summary.openingFloat },
        { label: "Cash sales", sign: "+", value: summary.salesCash },
        { label: "Cash refunds", sign: "−", value: summary.refundsCash },
        { label: "Cash in", sign: "+", value: summary.payInTotal },
        { label: "Cash out", sign: "−", value: summary.payOutTotal },
      ]
    : [];

  const paymentMix = summary
    ? [
        {
          key: "cash",
          label: "Cash",
          value: summary.salesCash,
          barClass: "bg-primary",
        },
        {
          key: "upi",
          label: "UPI",
          value: summary.salesUpi,
          barClass: "bg-info",
        },
        {
          key: "card",
          label: "Card",
          value: summary.salesCard,
          barClass: "bg-accent",
        },
        {
          key: "mwallet",
          label: "MWallet",
          value: summary.salesMwallet,
          barClass: "bg-success",
        },
        {
          key: "mcoins",
          label: "MCoins",
          value: summary.salesMcoins,
          barClass: "bg-primary/60",
        },
        {
          key: "due",
          label: "Unpaid",
          value: summary.salesDue,
          barClass: "bg-warning",
        },
      ]
    : [];

  const refundBreakdown = summary
    ? [
        { label: "Cash", value: summary.refundsCash },
        { label: "UPI", value: summary.refundsUpi },
        { label: "Card", value: summary.refundsCard },
        { label: "MWallet", value: summary.refundsMwallet },
      ]
    : [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Point of sale"
        title="Shift & drawer"
        meta={
          <>
            <span>
              {location.code} · {location.name}
            </span>
            <span>Station {station.stationName}</span>
            {openShift ? (
              <>
                <span className="font-mono">{openShift.shiftNo}</span>
                <span>Opened {formatDateTime(openShift.openedAt)}</span>
              </>
            ) : (
              <span>No open shift</span>
            )}
          </>
        }
        actions={actions}
      />

      <LocationPicker
        action="/pos/shift"
        locations={locations}
        selectedId={location.id}
      />

      {!openShift || !summary ? (
        <Panel className="max-w-md">
          <PanelHeader title="Open shift" />
          {canShift ? (
            <OpenShiftForm />
          ) : (
            <EmptyState
              title="Shift closed"
              description="You can read shift history, but opening a shift needs the POS shift permission."
            />
          )}
        </Panel>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
          <div className="grid gap-4">
            <Panel>
              <PanelHeader
                title="Cash drawer"
                actions={<StatusBadge status={openShift.status} />}
              />
              <div className="px-4 py-5 sm:px-5">
                <div>
                  <p className={metricLabelClass}>Expected cash in drawer</p>
                  <p className="mt-1.5 text-[34px] leading-none font-semibold tracking-tight tabular-nums sm:text-[40px]">
                    {formatMoney(summary.expectedCash)}
                  </p>
                </div>

                <dl className="border-border bg-border mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-md border sm:grid-cols-5">
                  {cashBreakdown.map((item, index) => (
                    <div
                      key={item.label}
                      className={`bg-surface-muted px-3 py-3 ${
                        index === cashBreakdown.length - 1
                          ? "col-span-2 sm:col-span-1"
                          : ""
                      }`}
                    >
                      <dt className="text-muted-foreground flex items-center gap-1 text-[10.5px] font-medium tracking-[0.06em] uppercase">
                        {item.sign ? (
                          <span aria-hidden="true">{item.sign}</span>
                        ) : null}
                        {item.label}
                      </dt>
                      <dd className="mt-1 text-[13px] font-semibold tabular-nums">
                        {formatMoney(item.value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </Panel>

            {canShift || movements.length > 0 ? (
              <Panel>
                <PanelHeader title="Cash in / out" />
                {canShift ? <CashMovementForm shiftId={openShift.id} /> : null}
                {movements.length > 0 ? (
                  <div className="border-border border-t">
                    <ul className="divide-border divide-y">
                      {movements.map((movement) => (
                        <li
                          key={movement.id}
                          className="flex items-start justify-between gap-4 px-4 py-3 text-[12.5px] sm:px-5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium">{movement.reason}</p>
                              {movement.category ? (
                                <span className="bg-surface-sunken text-muted-foreground rounded px-1.5 py-0.5 text-[10px] font-medium">
                                  {movement.category}
                                </span>
                              ) : null}
                            </div>
                            <p className="text-muted-foreground mt-0.5 text-[11px]">
                              {formatDateTime(movement.createdAt)}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p
                              className={`font-medium tabular-nums ${
                                movement.kind === "pay_in"
                                  ? "text-success"
                                  : "text-danger"
                              }`}
                            >
                              {movement.kind === "pay_in" ? "+" : "−"}{" "}
                              {formatMoney(movement.amount)}
                            </p>
                            <p className="text-muted-foreground mt-0.5 text-[11px]">
                              {movement.kind === "pay_in"
                                ? "Cash in"
                                : "Cash out"}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </Panel>
            ) : null}

            <Panel>
              <PanelHeader
                title="Wallet & loyalty"
                actions={
                  <span className="text-muted-foreground text-[11px]">
                    Non-cash settlement
                  </span>
                }
              />
              <div className="px-4 py-4 sm:px-5">
                <dl className="border-border bg-border grid grid-cols-2 gap-px overflow-hidden rounded-md border sm:grid-cols-4">
                  {[
                    { label: "MWallet redeemed", value: summary.salesMwallet },
                    {
                      label: "MWallet refunded",
                      value: summary.refundsMwallet,
                    },
                    {
                      label: "Net MWallet",
                      value: summary.salesMwallet - summary.refundsMwallet,
                    },
                    { label: "MCoins redeemed", value: summary.salesMcoins },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="bg-surface-muted px-3 py-3"
                    >
                      <dt className="text-muted-foreground text-[10.5px] font-medium tracking-[0.06em] uppercase">
                        {item.label}
                      </dt>
                      <dd className="mt-1 text-[13px] font-semibold tabular-nums">
                        {formatMoney(item.value)}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="text-muted-foreground mt-2.5 text-[11.5px]">
                  MWallet and MCoins settlements do not affect expected cash in
                  the drawer.
                </p>
              </div>
              {loyaltyActivity.length > 0 ? (
                <details className="group border-border border-t">
                  <summary className="hover:bg-surface-muted flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 text-[12px] font-medium transition-colors select-none sm:px-5 [&::-webkit-details-marker]:hidden">
                    <span>Wallet &amp; Coin activity</span>
                    <span className="text-muted-foreground inline-flex items-center gap-1.5 text-[11.5px] font-normal">
                      {loyaltyActivity.length}{" "}
                      {loyaltyActivity.length === 1 ? "entry" : "entries"}
                      <ChevronDown
                        className="size-3.5 transition-transform group-open:rotate-180"
                        aria-hidden="true"
                      />
                    </span>
                  </summary>
                  <ul className="divide-border border-border divide-y border-t">
                    {loyaltyActivity.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-start justify-between gap-4 px-4 py-2.5 text-[12.5px] sm:px-5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/pos/sales/${entry.saleId}`}
                              className="font-mono text-[12px] font-medium hover:underline"
                            >
                              {entry.docNo}
                            </Link>
                            <span className="bg-surface-sunken text-muted-foreground rounded px-1.5 py-0.5 text-[10px] font-medium uppercase">
                              {entry.method === "mcoins" ? "MCoins" : "MWallet"}
                            </span>
                            <span className="text-muted-foreground text-[11px]">
                              {entry.kind === "return"
                                ? "Refunded to wallet"
                                : "Redeemed"}
                            </span>
                          </div>
                          <p className="text-muted-foreground mt-0.5 truncate text-[11px]">
                            {entry.customerName || "Walk-in"}
                            {entry.customerPhone
                              ? ` · ${entry.customerPhone}`
                              : ""}
                            {" · "}
                            {formatDateTime(entry.createdAt)}
                          </p>
                        </div>
                        <p
                          className={`shrink-0 font-medium tabular-nums ${
                            entry.kind === "return"
                              ? "text-success"
                              : "text-foreground"
                          }`}
                        >
                          {entry.kind === "return" ? "+" : "−"}{" "}
                          {formatMoney(entry.amount)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </Panel>
          </div>

          <div className="grid gap-4">
            <Panel>
              <PanelHeader title="Sales" />
              <div className="space-y-5 px-4 py-4 sm:px-5">
                <div>
                  <p className={metricLabelClass}>Total sales</p>
                  <p className="mt-1 text-[26px] leading-none font-semibold tracking-tight tabular-nums">
                    {formatMoney(summary.salesTotal)}
                  </p>
                  <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px]">
                    <span>
                      Transactions{" "}
                      <span className="text-foreground font-semibold tabular-nums">
                        {summary.salesCount.toLocaleString("en-IN")}
                      </span>
                    </span>
                    <span>
                      Quantity sold{" "}
                      <span className="text-foreground font-semibold tabular-nums">
                        {summary.quantitySold.toLocaleString("en-IN")}
                      </span>
                    </span>
                  </div>
                </div>

                <div>
                  <div
                    className="bg-surface-sunken flex h-2 overflow-hidden rounded-full"
                    aria-hidden="true"
                  >
                    {summary.salesTotal > 0
                      ? paymentMix
                          .filter((item) => item.value > 0)
                          .map((item) => (
                            <span
                              key={item.key}
                              className={`h-full ${item.barClass}`}
                              style={{
                                width: `${(item.value / summary.salesTotal) * 100}%`,
                              }}
                            />
                          ))
                      : null}
                  </div>
                  <ul className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2 text-[12.5px]">
                    {paymentMix.map((item) => (
                      <li
                        key={item.key}
                        className="flex items-baseline justify-between gap-3"
                      >
                        <span className="text-muted-foreground inline-flex items-center gap-2">
                          <span
                            className={`size-2 rounded-[2px] ${item.barClass}`}
                            aria-hidden="true"
                          />
                          {item.label}
                        </span>
                        <span
                          className={`font-medium tabular-nums ${
                            item.key === "due" && item.value > 0
                              ? "text-warning"
                              : ""
                          }`}
                        >
                          {formatMoney(item.value)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="border-border border-t pt-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[12.5px] font-medium">
                      Refunds
                      {summary.returnsCount > 0 ? (
                        <span className="text-muted-foreground ml-1.5 text-[11.5px] font-normal">
                          {returns(summary.returnsCount)}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[15px] font-semibold tabular-nums">
                      {formatMoney(summary.refundsTotal)}
                    </p>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-4">
                    {refundBreakdown.map((item) => (
                      <div key={item.label}>
                        <dt className="text-muted-foreground">{item.label}</dt>
                        <dd className="mt-0.5 font-medium tabular-nums">
                          {formatMoney(item.value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            </Panel>

            {canShift ? (
              <Panel>
                <PanelHeader title="Close shift" />
                <CloseShiftForm
                  shiftId={openShift.id}
                  expectedCash={summary.expectedCash}
                  locationCode={location.code}
                  invoiceNo={invoiceNo}
                />
              </Panel>
            ) : null}
          </div>
        </div>
      )}

      {recentShifts.length > 0 ? (
        <details className="group bg-surface shadow-card overflow-hidden rounded-lg border">
          <summary className="hover:bg-surface-muted flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 transition-colors select-none sm:px-5 [&::-webkit-details-marker]:hidden">
            <span className="text-[13px] font-semibold sm:text-sm">
              Shift history
            </span>
            <span className="text-muted-foreground inline-flex items-center gap-1.5 text-[12px]">
              {recentShifts.length}{" "}
              {recentShifts.length === 1 ? "shift" : "shifts"}
              <ChevronDown
                className="size-3.5 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </span>
          </summary>
          <div className="border-border border-t">
            <DataTable
              columns={shiftColumns}
              rows={recentShifts}
              getKey={(shift) => shift.id}
              caption="Recent shifts"
              emptyTitle="No shifts yet"
              emptyDescription="Open a shift to start selling."
            />
          </div>
        </details>
      ) : null}
    </div>
  );
}
