import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { getConversionReport } from "@/modules/reporting/server";
import type { ConversionReportRow } from "@/modules/reporting/report-rows";
import { appendWindowParams, resolveReportWindow } from "@/lib/date-range";
import { formatDateTime } from "@/lib/format";
import { backLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DataTable, type Column } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ReportFilterBar } from "../report-filter-bar";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const TARGET_LABEL: Record<string, string> = {
  tester: "Tester",
  gwp: "Gift with purchase",
  sample: "Sample",
};

const columns: Column<ConversionReportRow>[] = [
  {
    key: "document",
    header: "Document",
    primary: true,
    cell: (row) => (
      <div>
        <Link
          href={`/stock/conversions/${row.conversionId}`}
          className="font-mono text-[12.5px] font-medium hover:underline"
        >
          {row.conversionNo}
        </Link>
        <p className="text-muted-foreground text-[11px]">
          {formatDateTime(row.submittedAt)}
        </p>
      </div>
    ),
  },
  {
    key: "product",
    header: "Product",
    cell: (row) => (
      <div>
        <p className="font-medium">{row.productName}</p>
        <p className="text-muted-foreground font-mono text-[11px]">
          {row.sku}
          {row.batchNo !== "—" ? ` · Batch ${row.batchNo}` : ""}
        </p>
      </div>
    ),
  },
  {
    key: "location",
    header: "Location",
    cell: (row) => <span className="text-[12px]">{row.locationLabel}</span>,
  },
  {
    key: "target",
    header: "Converted to",
    cell: (row) => (
      <span className="text-[12px]">
        {TARGET_LABEL[row.toClassification] ?? row.toClassification}
      </span>
    ),
  },
  {
    key: "qty",
    header: "Qty",
    align: "right",
    cell: (row) => <span className="font-medium tabular-nums">{row.qty}</span>,
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    key: "reason",
    header: "Reason",
    hideOnMobile: true,
    cell: (row) => (
      <span className="text-muted-foreground text-[12px]">{row.reason}</span>
    ),
  },
];

export default async function ConversionsReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("inventory.read");
  if (!canAny(viewer, ["inventory.convert", "inventory.convert.approve"])) {
    return (
      <div className="space-y-4">
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <Panel>
          <EmptyState
            title="Conversion access required"
            description="You need stock conversion permissions to view conversion reports."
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

  const report = await getConversionReport({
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
            eyebrow="Reports"
            title="Product conversions"
            subtitle={`Sellable units converted to tester, GWP or sample · ${range.label}`}
            actions={
              <>
                <a
                  href={`/api/v1/reports/conversions?${exportQuery.toString()}&format=csv`}
                  className={secondaryLinkClass}
                >
                  Download CSV
                </a>
                <a
                  href={`/api/v1/reports/conversions?${exportQuery.toString()}&format=xlsx`}
                  className={secondaryLinkClass}
                >
                  Download XLSX
                </a>
              </>
            }
          />
        </div>
      </div>

      <ReportFilterBar
        action="/reports/conversions"
        idPrefix="conversions"
        rangeKey={range.mode === "custom" ? "custom" : range.rangeKey}
        startDay={range.startDay}
        endDay={range.endDay}
        locations={locations.map((l) => ({
          id: l.id,
          code: l.code,
          name: l.name,
        }))}
        locationId={locationId}
      />

      <StatGrid>
        <Stat label="Documents" value={report.totals.documents} />
        <Stat label="Posted units" value={report.totals.postedQty} />
        <Stat label="Tester" value={report.totals.testerQty} />
        <Stat label="GWP" value={report.totals.gwpQty} />
        <Stat label="Sample" value={report.totals.sampleQty} />
        <Stat
          label="Pending approval"
          value={report.totals.pendingQty}
          tone={report.totals.pendingQty > 0 ? "warning" : "default"}
        />
      </StatGrid>

      <Panel>
        <PanelHeader
          title="Conversion lines"
          description={`${report.rows.length} line${report.rows.length === 1 ? "" : "s"} in range`}
        />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => row.id}
          caption="Product conversions"
          emptyTitle="No conversions in this range"
          emptyDescription="Conversions submitted in the selected window will appear here."
        />
      </Panel>
    </div>
  );
}
