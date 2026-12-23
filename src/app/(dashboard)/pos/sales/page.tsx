import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  getPosSalesBreakdowns,
  getPosSalesMetrics,
  listPosLocations,
  listSalesPage,
  type SaleListRow,
  type SaleStageFilter,
} from "@/modules/pos/server";
import {
  getDateRangePresets,
  isDayKey,
  istDayKey,
  shiftDayKey,
} from "@/lib/date-range";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { BarList } from "@/components/ui/bar-chart";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Pager } from "@/components/ui/pager";
import { SegmentedLinks } from "@/components/ui/segmented-links";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
} from "@/components/shared/form";
import { ResponsiveFilterForm } from "@/components/shared/filter-form";
import { LocationPicker } from "../location-picker";

const PAGE_SIZE = 25;
const STAGES: readonly SaleStageFilter[] = [
  "all",
  "completed",
  "due",
  "voided",
  "returned",
];

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function bills(count: number) {
  return `${count} bill${count === 1 ? "" : "s"}`;
}

const columns: Column<SaleListRow>[] = [
  {
    key: "sale",
    header: "Sale",
    primary: true,
    cell: (sale) => (
      <div>
        <Link
          href={`/pos/sales/${sale.id}`}
          className="font-mono text-[12.5px] font-medium hover:underline"
        >
          {sale.saleNo}
        </Link>
        <p className="text-muted-foreground text-[11px] whitespace-nowrap">
          {formatDateTime(sale.createdAt)}
        </p>
      </div>
    ),
  },
  {
    key: "customer",
    header: "Customer",
    cell: (sale) => (
      <div className="min-w-0">
        <p className="truncate font-medium">{sale.customerName ?? "Walk-in"}</p>
        {sale.customerPhone ? (
          <p className="text-muted-foreground font-mono text-[11px]">
            {sale.customerPhone}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "associate",
    header: "Associate",
    cell: (sale) => sale.salesAssociateName ?? "—",
  },
  {
    key: "payment",
    header: "Payment",
    cell: (sale) => (
      <span className="text-muted-foreground text-[12px]">
        {sale.paymentLabel}
      </span>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (sale) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusBadge status={sale.status} />
        {sale.returnedTotal > 0 ? (
          <span className="border-warning/30 bg-warning/15 text-warning inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold">
            {sale.returnedTotal >= sale.grandTotal - 0.01
              ? "Returned"
              : "Partial return"}
          </span>
        ) : null}
      </div>
    ),
  },
  {
    key: "total",
    header: "Total",
    align: "right",
    cell: (sale) => (
      <div>
        <p className="font-semibold">{formatMoney(sale.grandTotal)}</p>
        <p className="text-muted-foreground text-[11px]">
          {sale.itemCount} unit{sale.itemCount === 1 ? "" : "s"}
        </p>
        {sale.returnedTotal > 0 ? (
          <p className="text-warning text-[11px] font-medium tabular-nums">
            −{formatMoney(sale.returnedTotal)} returned
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "due",
    header: "Due",
    align: "right",
    cell: (sale) =>
      sale.dueTotal > 0 ? (
        <span className="text-warning font-medium">
          {formatMoney(sale.dueTotal)}
        </span>
      ) : (
        "—"
      ),
  },
];

export default async function PosSalesPage({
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
        <PageHeader eyebrow="Point of sale" title="Sales" />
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

  const stageParam = firstParam(params.stage);
  const stage: SaleStageFilter = STAGES.includes(stageParam as SaleStageFilter)
    ? (stageParam as SaleStageFilter)
    : "all";
  const search = (firstParam(params.q) ?? "").trim();
  const rawFrom = firstParam(params.from);
  const rawTo = firstParam(params.to);
  const datesMode = firstParam(params.dates);
  const todayIst = istDayKey();
  const useDefaultToday = !rawFrom && !rawTo && datesMode !== "all";
  const validFrom = useDefaultToday
    ? todayIst
    : isDayKey(rawFrom)
      ? rawFrom
      : undefined;
  const validTo = useDefaultToday
    ? todayIst
    : isDayKey(rawTo)
      ? rawTo
      : undefined;
  const reversed = Boolean(validFrom && validTo && validFrom > validTo);
  const fromDay = reversed ? validTo : validFrom;
  const toDay = reversed ? validFrom : validTo;
  const fromIso = fromDay ? `${fromDay}T00:00:00+05:30` : undefined;
  const toIso = toDay ? `${shiftDayKey(toDay, 1)}T00:00:00+05:30` : undefined;

  const pageParam = Number.parseInt(firstParam(params.page) ?? "1", 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;

  const [salesPage, metrics, breakdowns] = await Promise.all([
    listSalesPage({
      locationId: location.id,
      search,
      stage,
      fromIso,
      toIso,
      page,
      pageSize: PAGE_SIZE,
    }),
    getPosSalesMetrics(location.id),
    getPosSalesBreakdowns(location.id),
  ]);

  const canSell = can(viewer, "pos.sell");
  const canReports = can(viewer, "inventory.read");
  const datePresets = getDateRangePresets();
  const hasFilters = Boolean(
    search ||
    stage !== "all" ||
    datesMode === "all" ||
    (fromDay && fromDay !== todayIst) ||
    (toDay && toDay !== todayIst),
  );
  const pageCount = Math.max(1, Math.ceil(salesPage.total / PAGE_SIZE));

  function buildHref(overrides: {
    stage?: SaleStageFilter;
    q?: string | null;
    from?: string | null;
    to?: string | null;
    dates?: "all" | null;
    page?: number;
  }) {
    const query = new URLSearchParams({ loc: location.id });
    const nextStage = overrides.stage ?? stage;
    const nextQ = overrides.q === undefined ? search : (overrides.q ?? "");
    const nextDates =
      overrides.dates === undefined ? datesMode : overrides.dates;
    const nextFrom = overrides.from === undefined ? fromDay : overrides.from;
    const nextTo = overrides.to === undefined ? toDay : overrides.to;
    if (nextStage !== "all") query.set("stage", nextStage);
    if (nextQ) query.set("q", nextQ);
    if (nextDates === "all" && !nextFrom && !nextTo) {
      query.set("dates", "all");
    } else {
      if (nextFrom) query.set("from", nextFrom);
      if (nextTo) query.set("to", nextTo);
    }
    if (overrides.page && overrides.page > 1) {
      query.set("page", String(overrides.page));
    }
    return `/pos/sales?${query.toString()}`;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[22px] font-semibold tracking-tight">Sales</h1>
          {locations.length === 1 ? (
            <span className="border-border bg-surface text-muted-foreground rounded-md border px-2 py-0.5 text-[11.5px] font-medium">
              {location.code} · {location.name}
            </span>
          ) : (
            <LocationPicker
              action="/pos/sales"
              locations={locations}
              selectedId={location.id}
              inline
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canSell ? (
            <Link
              href={`/pos/sales/new?loc=${location.id}`}
              className={primaryButtonClass}
            >
              New sale
            </Link>
          ) : null}
          <Link href={`/pos?loc=${location.id}`} className={secondaryLinkClass}>
            Terminal
          </Link>
          <Link
            href={`/pos/shift?loc=${location.id}`}
            className={secondaryLinkClass}
          >
            Shift
          </Link>
          <Link href="/pos/customers" className={secondaryLinkClass}>
            Customers
          </Link>
          {canReports ? (
            <Link
              href={`/reports/sales?loc=${location.id}`}
              className={secondaryLinkClass}
            >
              Reports
            </Link>
          ) : null}
        </div>
      </div>

      <StatGrid>
        <Stat
          label="Today's sales"
          value={formatMoney(metrics.todayTotal)}
          hint={`${bills(metrics.todayCount)} · avg ${formatMoney(metrics.todayAvgBill)}`}
        />
        <Stat
          label="This month"
          value={formatMoney(metrics.monthTotal)}
          hint={`${bills(metrics.monthCount)} · avg ${formatMoney(metrics.monthAvgBill)}`}
        />
        <Stat
          label="Open dues"
          value={formatMoney(breakdowns.openDueTotal)}
          hint={
            breakdowns.openDueCount > 0
              ? `${bills(breakdowns.openDueCount)} unpaid`
              : "No unpaid bills"
          }
          href={buildHref({ stage: "due", page: 1 })}
          tone={breakdowns.openDueCount > 0 ? "warning" : "default"}
        />
        <Stat
          label="Refunded today"
          value={formatMoney(metrics.todayRefundTotal)}
          hint={`${metrics.todayRefundCount} return${metrics.todayRefundCount === 1 ? "" : "s"}`}
          href={buildHref({ stage: "returned", page: 1 })}
          tone={metrics.todayRefundTotal > 0 ? "warning" : "default"}
        />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-[290px_minmax(0,1fr)] lg:items-start">
        <div className="space-y-4">
          <Panel>
            <PanelHeader title="Today's collections" />
            <BarList
              items={[
                {
                  key: "cash",
                  label: "Cash",
                  value: metrics.todayCash,
                  formatted: formatMoney(metrics.todayCash),
                },
                {
                  key: "upi",
                  label: "UPI",
                  value: metrics.todayUpi,
                  formatted: formatMoney(metrics.todayUpi),
                },
                {
                  key: "card",
                  label: "Card",
                  value: metrics.todayCard,
                  formatted: formatMoney(metrics.todayCard),
                },
                {
                  key: "mwallet",
                  label: "MWallet",
                  value: breakdowns.todayMwallet,
                  formatted: formatMoney(breakdowns.todayMwallet),
                },
                {
                  key: "mcoins",
                  label: "MCoins",
                  value: breakdowns.todayMcoins,
                  formatted: formatMoney(breakdowns.todayMcoins),
                },
              ]}
              emptyLabel="No sales collected today."
              barClassName="bg-accent/40"
            />
          </Panel>

          <Panel>
            <PanelHeader title="Today by associate" />
            <BarList
              items={breakdowns.todayByAssociate.map((row) => ({
                key: row.key,
                label: row.label,
                value: row.value,
                formatted: formatMoney(row.value),
                hint: `${row.billCount} ${row.billCount === 1 ? "bill" : "bills"} · ${row.qtySold.toLocaleString("en-IN")} ${row.qtySold === 1 ? "unit" : "units"}`,
              }))}
              emptyLabel="No completed sales today."
              barClassName="bg-primary/25"
            />
          </Panel>
        </div>

        <Panel>
          <div className="border-border space-y-2.5 border-b px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SegmentedLinks
                label="Sale status"
                items={[
                  {
                    label: "All",
                    href: buildHref({ stage: "all", page: 1 }),
                    active: stage === "all",
                  },
                  {
                    label: "Completed",
                    href: buildHref({ stage: "completed", page: 1 }),
                    active: stage === "completed",
                  },
                  {
                    label: "Due / Unpaid",
                    href: buildHref({ stage: "due", page: 1 }),
                    active: stage === "due",
                    count:
                      breakdowns.openDueCount > 0
                        ? breakdowns.openDueCount
                        : undefined,
                    tone: "warning",
                  },
                  {
                    label: "Voided",
                    href: buildHref({ stage: "voided", page: 1 }),
                    active: stage === "voided",
                  },
                  {
                    label: "Returned",
                    href: buildHref({ stage: "returned", page: 1 }),
                    active: stage === "returned",
                    tone: "warning",
                  },
                ]}
              />
              {hasFilters ? (
                <Link
                  href={`/pos/sales?loc=${location.id}`}
                  className="text-muted-foreground hover:text-foreground text-[12px] font-medium"
                >
                  Clear filters
                </Link>
              ) : null}
            </div>

            <ResponsiveFilterForm
              action="/pos/sales"
              variant="plain"
              sheetTitle="Sale filters"
              filterCount={
                [Boolean(fromDay), Boolean(toDay), stage !== "all"].filter(
                  Boolean,
                ).length
              }
              hasFilters={hasFilters}
              resetHref={`/pos/sales?loc=${location.id}`}
              hiddenFields={
                <>
                  <input type="hidden" name="loc" value={location.id} />
                  {stage !== "all" ? (
                    <input type="hidden" name="stage" value={stage} />
                  ) : null}
                </>
              }
              search={
                <div className="w-full space-y-1 sm:min-w-48 sm:flex-1">
                  <label
                    htmlFor="sales-q"
                    className="sm:text-muted-foreground sr-only sm:not-sr-only sm:text-[10px] sm:font-medium sm:tracking-[0.08em] sm:uppercase"
                  >
                    Search
                  </label>
                  <input
                    id="sales-q"
                    name="q"
                    type="search"
                    defaultValue={search}
                    placeholder="Bill no., customer, phone or associate…"
                    className={`${inputClass} min-h-11 text-[14px] sm:min-h-9 sm:text-[13px]`}
                  />
                </div>
              }
            >
              <div className="w-full space-y-1 sm:w-36">
                <label
                  htmlFor="sales-from"
                  className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
                >
                  From
                </label>
                <input
                  id="sales-from"
                  name="from"
                  type="date"
                  defaultValue={fromDay}
                  className={inputClass}
                />
              </div>
              <div className="w-full space-y-1 sm:w-36">
                <label
                  htmlFor="sales-to"
                  className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
                >
                  To
                </label>
                <input
                  id="sales-to"
                  name="to"
                  type="date"
                  defaultValue={toDay}
                  className={inputClass}
                />
              </div>
            </ResponsiveFilterForm>

            <div className="flex flex-wrap items-center gap-1.5">
              {datePresets.map((preset) => {
                const active = fromDay === preset.from && toDay === preset.to;
                return (
                  <Link
                    key={preset.key}
                    href={
                      active
                        ? buildHref({
                            from: null,
                            to: null,
                            dates: "all",
                            page: 1,
                          })
                        : buildHref({
                            from: preset.from,
                            to: preset.to,
                            dates: null,
                            page: 1,
                          })
                    }
                    className={`rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                      active
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground"
                    }`}
                  >
                    {preset.label}
                  </Link>
                );
              })}
            </div>
          </div>

          {reversed ? (
            <p
              role="alert"
              className="text-warning border-border border-b px-4 py-2 text-[11.5px] sm:px-5"
            >
              From date was after To date; the range was applied in reverse.
            </p>
          ) : null}

          <DataTable
            columns={columns}
            rows={salesPage.rows}
            getKey={(sale) => sale.id}
            caption="POS sales"
            emptyTitle={
              hasFilters ? "No sales match these filters" : "No sales yet"
            }
            emptyDescription={
              hasFilters
                ? "Try clearing the search or widening the date range."
                : canSell
                  ? "Create a new sale to see it here."
                  : "Completed sales at this location will appear here."
            }
            emptyAction={
              hasFilters ? (
                <Link
                  href={`/pos/sales?loc=${location.id}`}
                  className={secondaryLinkClass}
                >
                  Clear filters
                </Link>
              ) : canSell ? (
                <Link
                  href={`/pos/sales/new?loc=${location.id}`}
                  className={primaryButtonClass}
                >
                  New sale
                </Link>
              ) : undefined
            }
          />
          <Pager
            page={page}
            pageCount={pageCount}
            total={salesPage.total}
            label="sales"
            href={(target) => buildHref({ page: target })}
          />
        </Panel>
      </div>
    </div>
  );
}
