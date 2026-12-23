import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { getGrossMarginReport } from "@/modules/reporting/server";
import type { GrossMarginRow } from "@/modules/reporting/report-rows";
import { appendWindowParams, resolveReportWindow } from "@/lib/date-range";
import { formatMoney } from "@/lib/format";
import { backLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ReportFilterBar } from "../report-filter-bar";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const columns: Column<GrossMarginRow>[] = [
  {
    key: "group",
    header: "Group",
    primary: true,
    cell: (row) => <span className="font-semibold">{row.groupName}</span>,
  },
  {
    key: "bills",
    header: "Bills",
    align: "right",
    cell: (row) => row.billsCount.toLocaleString("en-IN"),
  },
  {
    key: "qty",
    header: "Units",
    align: "right",
    cell: (row) => row.qtySold.toLocaleString("en-IN"),
  },
  {
    key: "revenue",
    header: "Net revenue",
    align: "right",
    cell: (row) => formatMoney(row.netRevenue),
  },
  {
    key: "cogs",
    header: "COGS",
    align: "right",
    cell: (row) => (
      <span className="text-muted-foreground">
        {formatMoney(row.costOfGoods)}
      </span>
    ),
  },
  {
    key: "margin",
    header: "Gross margin",
    align: "right",
    cell: (row) => (
      <span
        className={
          row.grossMargin >= 0
            ? "text-success font-semibold"
            : "text-danger font-semibold"
        }
      >
        {formatMoney(row.grossMargin)}
      </span>
    ),
  },
  {
    key: "pct",
    header: "Margin %",
    align: "right",
    cell: (row) => (
      <span className="font-medium tabular-nums">{row.marginPct}%</span>
    ),
  },
];

export default async function MarginsReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("inventory.read");
  if (!canAny(viewer, ["pos.read", "pos.sell"])) {
    return (
      <EmptyState
        title="No access to margin report"
        description="Requires POS read or sell permissions."
      />
    );
  }

  const sp = await searchParams;
  const window = resolveReportWindow({
    range: firstParam(sp.range) ?? "30d",
    from: firstParam(sp.from),
    to: firstParam(sp.to),
  });
  const rawGroup = firstParam(sp.group);
  const groupBy =
    rawGroup === "category" || rawGroup === "branch" ? rawGroup : "brand";
  const locations = await listLocations();
  const branchOptions = locations.filter((l) => !l.is_system);
  const fixedLocationId =
    branchOptions.length === 1 ? branchOptions[0].id : undefined;
  const locationId = fixedLocationId ?? (firstParam(sp.loc) || undefined);

  const report = await getGrossMarginReport({
    fromIso: window.fromIso,
    toIso: window.toIso,
    locationId,
    groupBy,
  });

  const exportParams = new URLSearchParams();
  appendWindowParams(exportParams, window);
  if (locationId) exportParams.set("loc", locationId);
  exportParams.set("group", groupBy);

  return (
    <div className="space-y-5">
      <div>
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Profitability"
            title="Gross margin & profitability"
            subtitle={`Net revenue vs batch COGS grouped by ${groupBy} · ${window.label}`}
            actions={
              <div className="flex items-center gap-2">
                <a
                  href={`/api/v1/reports/margins?format=csv&${exportParams.toString()}`}
                  className={secondaryLinkClass}
                >
                  Export CSV
                </a>
                <a
                  href={`/api/v1/reports/margins?format=xlsx&${exportParams.toString()}`}
                  className={secondaryLinkClass}
                >
                  Export XLSX
                </a>
              </div>
            }
          />
        </div>
      </div>

      <ReportFilterBar
        action="/reports/margins"
        idPrefix="margins"
        rangeKey={window.mode === "custom" ? "custom" : window.rangeKey}
        startDay={window.startDay}
        endDay={window.endDay}
        locations={fixedLocationId ? [] : branchOptions}
        locationId={locationId}
        extra={
          <div>
            <label
              htmlFor="margin-group"
              className="text-muted-foreground mb-1 block text-[11.5px] font-medium"
            >
              Group by
            </label>
            <select
              id="margin-group"
              name="group"
              defaultValue={groupBy}
              className="border-border bg-surface h-9 rounded-md border px-2.5 text-[12.5px]"
            >
              <option value="brand">Brand</option>
              <option value="category">Category</option>
              <option value="branch">Branch</option>
            </select>
          </div>
        }
      />

      <StatGrid>
        <Stat
          label="Net revenue"
          value={formatMoney(report.totals.netRevenue)}
          hint={`${report.totals.qtySold.toLocaleString("en-IN")} units sold`}
        />
        <Stat
          label="Cost of goods (COGS)"
          value={formatMoney(report.totals.costOfGoods)}
        />
        <Stat
          label="Gross margin"
          value={formatMoney(report.totals.grossMargin)}
          hint={`${report.totals.marginPct}% overall margin`}
          tone={report.totals.grossMargin >= 0 ? "default" : "warning"}
        />
        <Stat
          label="Discounts given"
          value={formatMoney(report.totals.discountTotal)}
        />
      </StatGrid>

      <Panel>
        <PanelHeader
          title={`By ${groupBy}`}
          description={
            report.truncated
              ? "Showing top 5,000 sales in window."
              : `${report.rows.length} group(s)`
          }
        />
        {report.rows.length === 0 ? (
          <EmptyState
            title="No sales in this window"
            description="Try a wider date range or another branch."
          />
        ) : (
          <DataTable
            columns={columns}
            rows={report.rows}
            getKey={(r) => r.groupName}
            emptyTitle="No sales in this window"
          />
        )}
      </Panel>
    </div>
  );
}
