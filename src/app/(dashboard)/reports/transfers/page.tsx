import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { getTransferSummaryReport } from "@/modules/reporting/server";
import type { TransferSummaryRow } from "@/modules/reporting/report-rows";
import { appendWindowParams, resolveReportWindow } from "@/lib/date-range";
import { formatDateTime, formatMoney } from "@/lib/format";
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

const columns: Column<TransferSummaryRow>[] = [
  {
    key: "transfer",
    header: "Transfer",
    primary: true,
    cell: (row) => (
      <div>
        <Link
          href={`/transfers/${row.id}`}
          className="font-mono text-[12.5px] font-medium hover:underline"
        >
          {row.transferNo}
        </Link>
        <p className="text-muted-foreground text-[11px]">
          {formatDateTime(row.createdAt)}
        </p>
      </div>
    ),
  },
  {
    key: "route",
    header: "Route",
    cell: (row) => (
      <span className="text-[12px]">
        {row.fromLabel} → {row.toLabel}
      </span>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    key: "qty",
    header: "Req / Disp / Rec",
    align: "right",
    cell: (row) => (
      <span className="tabular-nums">
        {row.requestedQty} / {row.dispatchedQty} / {row.receivedQty}
      </span>
    ),
  },
  {
    key: "discrepancy",
    header: "Discrepancy",
    align: "right",
    cell: (row) =>
      row.discrepancyQty > 0 ? (
        <span className="text-warning font-semibold">{row.discrepancyQty}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "value",
    header: "Est. value",
    align: "right",
    cell: (row) => (
      <span className="font-medium tabular-nums">
        {formatMoney(row.estimatedValue)}
      </span>
    ),
  },
];

export default async function TransfersReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("inventory.read");
  if (
    !canAny(viewer, [
      "inventory.transfer",
      "transfer.request",
      "transfer.approve",
    ])
  ) {
    return (
      <div className="space-y-4">
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <Panel>
          <EmptyState
            title="Transfer access required"
            description="You need transfer permissions to view inter-branch transfer reports."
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

  const report = await getTransferSummaryReport({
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
            title="Inter-branch transfers"
            subtitle={`Dispatched, received & discrepancies · ${range.label}`}
            actions={
              <>
                <a
                  href={`/api/v1/reports/transfers?format=csv&${exportQuery.toString()}`}
                  className={secondaryLinkClass}
                >
                  CSV
                </a>
                <a
                  href={`/api/v1/reports/transfers?format=xlsx&${exportQuery.toString()}`}
                  className={secondaryLinkClass}
                >
                  XLSX
                </a>
              </>
            }
          />
        </div>
      </div>

      <StatGrid>
        <Stat
          label="Transfers"
          value={report.totals.count.toLocaleString("en-IN")}
          hint="Non-cancelled"
        />
        <Stat
          label="Dispatched units"
          value={report.totals.dispatchedQty.toLocaleString("en-IN")}
          hint={`${report.totals.receivedQty.toLocaleString("en-IN")} received`}
        />
        <Stat
          label="Discrepancy units"
          value={report.totals.discrepancyQty.toLocaleString("en-IN")}
          tone={report.totals.discrepancyQty > 0 ? "warning" : "default"}
        />
        <Stat
          label="Est. transfer value"
          value={formatMoney(report.totals.estimatedValue)}
        />
      </StatGrid>

      <Panel>
        <ReportFilterBar
          action="/reports/transfers"
          idPrefix="transfers-report"
          rangeKey={range.rangeKey}
          startDay={range.startDay}
          endDay={range.endDay}
          reversed={range.reversed}
          locations={locations}
          locationId={locationId}
        />
        <PanelHeader title="Transfers" />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => row.id}
          caption="Inter-branch transfers"
          emptyTitle="No transfers in this window"
          emptyDescription="No stock transfers were created in this date range."
        />
      </Panel>
    </div>
  );
}
