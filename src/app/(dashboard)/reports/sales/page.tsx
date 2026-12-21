import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { getSalesReport, SALES_REPORT_LIMIT } from "@/modules/reporting/server";
import type { DailySalesRow } from "@/modules/reporting/report-rows";
import { appendWindowParams, resolveReportWindow } from "@/lib/date-range";
import { formatDate, formatMoney } from "@/lib/format";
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

const columns: Column<DailySalesRow>[] = [
  {
    key: "day",
    header: "Date",
    primary: true,
    cell: (row) => (
      <span className="font-medium whitespace-nowrap">
        {formatDate(`${row.day}T12:00:00+05:30`)}
      </span>
    ),
  },
  {
    key: "bills",
    header: "Bills",
    align: "right",
    cell: (row) => row.bills,
  },
  {
    key: "voided",
    header: "Void",
    align: "right",
    cell: (row) =>
      row.voidedBills > 0 ? (
        <span className="text-danger">{row.voidedBills}</span>
      ) : (
        <span className="text-muted-foreground">0</span>
      ),
  },
  {
    key: "discounts",
    header: "Discounts",
    align: "right",
    cell: (row) => formatMoney(row.discountTotal),
  },
  {
    key: "taxable",
    header: "Taxable",
    align: "right",
    cell: (row) => formatMoney(row.taxableTotal),
  },
  {
    key: "gst",
    header: "GST",
    align: "right",
    cell: (row) => formatMoney(row.gstTotal),
  },
  {
    key: "gross",
    header: "Gross",
    align: "right",
    cell: (row) => formatMoney(row.grossSales),
  },
  {
    key: "refunds",
    header: "Refunds",
    align: "right",
    cell: (row) =>
      row.refundTotal > 0 ? (
        <span className="text-warning">−{formatMoney(row.refundTotal)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "net",
    header: "Net sales",
    align: "right",
    cell: (row) => (
      <span className="font-semibold">{formatMoney(row.netSales)}</span>
    ),
  },
  {
    key: "due",
    header: "Due",
    align: "right",
    cell: (row) =>
      row.dueTotal > 0 ? (
        <span className="text-warning">{formatMoney(row.dueTotal)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
];

export default async function SalesReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("inventory.read");
  if (!canAny(viewer, ["pos.read", "pos.sell"])) {
    return (
      <div className="space-y-4">
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <Panel>
          <EmptyState
            title="POS access required"
            description="You need POS read permission to view sales summary reports."
          />
        </Panel>
      </div>
    );
  }

  const params = await searchParams;
  const range = resolveReportWindow({
    range: firstParam(params.range),
    from: firstParam(params.from),
    to: firstParam(params.to),
  });
  const locParam = firstParam(params.loc);
  const locations = (await listLocations()).filter(
    (location) => !location.is_system,
  );
  const locationId = locations.some((location) => location.id === locParam)
    ? locParam
    : undefined;

  const report = await getSalesReport({
    fromIso: range.fromIso,
    toIso: range.toIso,
    locationId,
  });

  const exportQuery = appendWindowParams(new URLSearchParams(), range);
  if (locationId) exportQuery.set("loc", locationId);

  return (
    <div className="space-y-4">
      <div>
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Reports · POS only"
            title="Sales summary"
            subtitle={`${range.label} · daily totals, tax, voids & returns`}
            actions={
              <div className="flex items-center gap-2">
                <a
                  href={`/api/v1/reports/sales?${exportQuery.toString()}&format=csv`}
                  className={secondaryLinkClass}
                >
                  CSV
                </a>
                <a
                  href={`/api/v1/reports/sales?${exportQuery.toString()}&format=xlsx`}
                  className={secondaryLinkClass}
                >
                  XLSX
                </a>
              </div>
            }
          />
        </div>
      </div>

      <StatGrid>
        <Stat
          label="Net sales"
          value={formatMoney(report.totals.netSales)}
          hint={`Gross ${formatMoney(report.totals.grossSales)}`}
        />
        <Stat
          label="Bills"
          value={report.totals.bills}
          hint={
            report.totals.voidedBills > 0
              ? `Avg ${formatMoney(report.totals.avgBill)} · ${report.totals.voidedBills} void`
              : `Avg ${formatMoney(report.totals.avgBill)}`
          }
        />
        <Stat
          label="GST collected"
          value={formatMoney(report.totals.gstTotal)}
          hint={`Taxable ${formatMoney(report.totals.taxableTotal)}`}
        />
        <Stat
          label="Refunds & due"
          value={formatMoney(report.totals.refundTotal)}
          hint={`Due balance ${formatMoney(report.totals.dueTotal)}`}
          tone={report.totals.refundTotal > 0 ? "warning" : "default"}
        />
      </StatGrid>

      <Panel>
        <ReportFilterBar
          key={`${range.rangeKey}-${range.startDay}-${range.endDay}-${locationId ?? ""}`}
          action="/reports/sales"
          idPrefix="sales"
          rangeKey={range.rangeKey}
          startDay={range.startDay}
          endDay={range.endDay}
          reversed={range.reversed}
          locations={locations}
          locationId={locationId}
        />

        {report.truncated ? (
          <p
            role="alert"
            className="text-warning border-border border-b px-4 py-2 text-[12px] sm:px-5"
          >
            More than {SALES_REPORT_LIMIT.toLocaleString("en-IN")} sales rows
            matched — narrow the date range or location for exact totals.
          </p>
        ) : null}

        <PanelHeader
          title="Daily breakdown"
          description={`${report.rows.length} day${report.rows.length === 1 ? "" : "s"}`}
        />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => row.day}
          caption="Daily POS sales summary"
          emptyTitle="No sales in this range"
          emptyDescription="Completed POS bills and returns in the selected range appear here."
        />
      </Panel>
    </div>
  );
}
