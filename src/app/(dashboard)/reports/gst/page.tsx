import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { getGstReport, SALES_REPORT_LIMIT } from "@/modules/reporting/server";
import type { GstSlabRow } from "@/modules/reporting/report-rows";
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

const columns: Column<GstSlabRow>[] = [
  {
    key: "rate",
    header: "GST rate",
    primary: true,
    cell: (row) => <span className="font-semibold">{row.gstRate}%</span>,
  },
  {
    key: "hsn",
    header: "HSN",
    cell: (row) => <span className="font-mono text-[12px]">{row.hsnCode}</span>,
  },
  {
    key: "qty",
    header: "Qty",
    align: "right",
    cell: (row) => row.qty.toLocaleString("en-IN"),
  },
  {
    key: "taxable",
    header: "Taxable",
    align: "right",
    cell: (row) => formatMoney(row.taxableValue),
  },
  {
    key: "cgst",
    header: "CGST",
    align: "right",
    cell: (row) => formatMoney(row.cgst),
  },
  {
    key: "sgst",
    header: "SGST",
    align: "right",
    cell: (row) => formatMoney(row.sgst),
  },
  {
    key: "gst",
    header: "Total GST",
    align: "right",
    cell: (row) => (
      <span className="font-medium">{formatMoney(row.gstAmount)}</span>
    ),
  },
  {
    key: "gross",
    header: "Gross",
    align: "right",
    cell: (row) => (
      <span className="font-semibold">{formatMoney(row.grossValue)}</span>
    ),
  },
];

export default async function GstReportPage({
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
            description="You need POS read permission to view GST summary reports."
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

  const report = await getGstReport({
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
            title="GST summary"
            subtitle={`${range.label} · rate & HSN breakup (CGST / SGST split 50/50)`}
            actions={
              <div className="flex items-center gap-2">
                <a
                  href={`/api/v1/reports/gst?${exportQuery.toString()}&format=csv`}
                  className={secondaryLinkClass}
                >
                  CSV
                </a>
                <a
                  href={`/api/v1/reports/gst?${exportQuery.toString()}&format=xlsx`}
                  className={secondaryLinkClass}
                >
                  XLSX
                </a>
                <a
                  href={`/api/v1/reports/gstr1?${exportQuery.toString()}&format=xlsx`}
                  className={secondaryLinkClass}
                >
                  GSTR-1 XLSX
                </a>
              </div>
            }
          />
        </div>
      </div>

      <StatGrid>
        <Stat
          label="Taxable value"
          value={formatMoney(report.totals.taxableValue)}
          hint={`${report.totals.qty.toLocaleString("en-IN")} units`}
        />
        <Stat label="CGST" value={formatMoney(report.totals.cgst)} />
        <Stat label="SGST" value={formatMoney(report.totals.sgst)} />
        <Stat
          label="Total GST"
          value={formatMoney(report.totals.gstAmount)}
          hint={`Gross ${formatMoney(report.totals.grossValue)}`}
        />
      </StatGrid>

      <Panel>
        <ReportFilterBar
          key={`${range.rangeKey}-${range.startDay}-${range.endDay}-${locationId ?? ""}`}
          action="/reports/gst"
          idPrefix="gst"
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
            More than {SALES_REPORT_LIMIT.toLocaleString("en-IN")} sale lines
            matched — narrow the date range or location for exact totals.
          </p>
        ) : null}

        <PanelHeader
          title="Rate & HSN breakup"
          description={`${report.rows.length} slab${report.rows.length === 1 ? "" : "s"}`}
        />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => row.key}
          caption="GST slab summary"
          emptyTitle="No taxable sales in this range"
          emptyDescription="Completed POS bills in the selected range appear here."
        />
      </Panel>
    </div>
  );
}
