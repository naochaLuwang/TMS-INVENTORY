import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import {
  getMovementReport,
  MOVEMENT_REPORT_LIMIT,
} from "@/modules/reporting/server";
import type { MovementRow } from "@/modules/inventory/server";
import {
  DEFAULT_RANGE_KEY,
  isRangeKey,
  RANGE_OPTIONS,
  resolveRange,
} from "@/lib/date-range";
import { formatDateTime } from "@/lib/format";
import {
  movementRouteLabel,
  movementTypeLabel,
  movementTypeOptions,
} from "@/lib/movements";
import {
  backLinkClass,
  primaryButtonClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { DataTable, type Column } from "@/components/ui/data-table";
import { MovementQuantity } from "@/components/ui/movement-quantity";
import { Pager } from "@/components/ui/pager";
import { EmptyState } from "@/components/ui/empty-state";

const PAGE_SIZE = 50;

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const columns: Column<MovementRow>[] = [
  {
    key: "when",
    header: "When",
    primary: true,
    cell: (row) => (
      <span className="text-muted-foreground text-[12.5px]">
        {formatDateTime(row.createdAt)}
      </span>
    ),
  },
  {
    key: "type",
    header: "Type",
    cell: (row) => movementTypeLabel(row.movementType),
  },
  {
    key: "sku",
    header: "SKU",
    cell: (row) => <span className="font-mono text-[12px]">{row.sku}</span>,
  },
  {
    key: "route",
    header: "From / to",
    cell: (row) => movementRouteLabel(row),
  },
  {
    key: "qty",
    header: "Qty",
    align: "right",
    cell: (row) => (
      <MovementQuantity
        movementType={row.movementType}
        signedQty={row.signedQty}
      />
    ),
  },
  {
    key: "reference",
    header: "Reference",
    hideOnMobile: true,
    cell: (row) => (
      <span className="text-muted-foreground">
        {row.referenceNo ?? row.reason ?? "—"}
      </span>
    ),
  },
];

export default async function MovementReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCapability("inventory.read");
  const params = await searchParams;
  const rangeParam = firstParam(params.range);
  const range = resolveRange(
    isRangeKey(rangeParam) ? rangeParam : DEFAULT_RANGE_KEY,
  );
  const loc = firstParam(params.loc) ?? "";
  const type = firstParam(params.type) ?? "";
  const pageParam = Number.parseInt(firstParam(params.page) ?? "1", 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;

  const locations = (await listLocations()).filter(
    (location) => location.is_active && location.type !== "in_transit",
  );
  const report = await getMovementReport({
    fromIso: range.fromIso,
    toIso: range.toIso,
    locationId: loc || undefined,
    movementType: type || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  const filterParams = new URLSearchParams({ range: range.key });
  if (loc) filterParams.set("loc", loc);
  if (type) filterParams.set("type", type);
  const exportQuery = filterParams.toString();
  const pageHref = (target: number) => {
    const next = new URLSearchParams(filterParams);
    if (target > 1) next.set("page", String(target));
    return `/reports/movements?${next.toString()}`;
  };
  const pageCount = Math.max(1, Math.ceil(report.total / PAGE_SIZE));

  return (
    <div className="space-y-5">
      <div>
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Reports"
            title="Movement history"
            subtitle={`Ledger rows in ${range.label.toLowerCase()} · ${range.startDay} to ${range.endDay} (IST)`}
            actions={
              report.truncated ? null : (
                <>
                  <a
                    href={`/api/v1/reports/movements?format=csv&${exportQuery}`}
                    className={secondaryLinkClass}
                  >
                    Export CSV
                  </a>
                  <a
                    href={`/api/v1/reports/movements?format=xlsx&${exportQuery}`}
                    className={secondaryLinkClass}
                  >
                    Export XLSX
                  </a>
                </>
              )
            }
          />
        </div>
      </div>

      <form
        method="get"
        className="border-border bg-surface shadow-card flex flex-wrap items-end gap-2 rounded-lg border p-3"
      >
        <div className="w-full space-y-1.5 sm:w-40">
          <label
            htmlFor="movement-range"
            className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
          >
            Range
          </label>
          <select
            id="movement-range"
            name="range"
            defaultValue={range.key}
            className={selectClass}
          >
            {RANGE_OPTIONS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="w-full space-y-1.5 sm:w-56">
          <label
            htmlFor="movement-location"
            className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
          >
            Location
          </label>
          <select
            id="movement-location"
            name="loc"
            defaultValue={loc}
            className={selectClass}
          >
            <option value="">All locations</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.code} · {location.name}
              </option>
            ))}
          </select>
        </div>
        <div className="w-full space-y-1.5 sm:w-52">
          <label
            htmlFor="movement-type"
            className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
          >
            Type
          </label>
          <select
            id="movement-type"
            name="type"
            defaultValue={type}
            className={selectClass}
          >
            <option value="">All types</option>
            {movementTypeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={primaryButtonClass}>
          Apply
        </button>
      </form>

      {report.truncated ? (
        <p className="border-warning/30 bg-warning/10 text-warning rounded-md border px-3 py-2 text-[12.5px]">
          More than {MOVEMENT_REPORT_LIMIT.toLocaleString("en-IN")} movements
          match, so export is disabled. Narrow the date range or filters.
        </p>
      ) : null}

      <Panel>
        <PanelHeader
          title="Ledger"
          description={`${report.total.toLocaleString("en-IN")} movement${report.total === 1 ? "" : "s"} in this window, newest first.`}
        />
        {report.total === 0 ? (
          <EmptyState
            title="No movements in this window"
            description="Widen the range or clear the filters."
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={report.rows}
              getKey={(row) => row.id}
              caption="Movement history"
              emptyTitle="No movements"
            />
            <Pager
              page={page}
              pageCount={pageCount}
              total={report.total}
              label="movements"
              href={pageHref}
            />
          </>
        )}
      </Panel>
    </div>
  );
}
