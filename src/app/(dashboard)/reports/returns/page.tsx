import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import {
  getReturnsVoidsReport,
  SALES_REPORT_LIMIT,
} from "@/modules/reporting/server";
import {
  returnChannelLabel,
  type ReturnVoidRow,
} from "@/modules/reporting/report-rows";
import { appendWindowParams, resolveReportWindow } from "@/lib/date-range";
import { formatDateTime, formatMoney } from "@/lib/format";
import { backLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ReportFilterBar } from "../report-filter-bar";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const columns: Column<ReturnVoidRow>[] = [
  {
    key: "when",
    header: "When",
    primary: true,
    cell: (row) => (
      <span className="text-muted-foreground text-[12px] whitespace-nowrap">
        {formatDateTime(row.occurredAt)}
      </span>
    ),
  },
  {
    key: "kind",
    header: "Type",
    cell: (row) =>
      row.kind === "void" ? (
        <StatusBadge status="cancelled" label="Void" />
      ) : (
        <StatusBadge status="review" label="Return" />
      ),
  },
  {
    key: "doc",
    header: "Document",
    cell: (row) => (
      <Link
        href={`/pos/sales/${row.saleId}`}
        className="font-mono text-[12px] font-medium hover:underline"
      >
        {row.docNo}
      </Link>
    ),
  },
  {
    key: "bill",
    header: "Bill",
    cell: (row) => (
      <span className="text-muted-foreground font-mono text-[12px]">
        {row.saleNo}
      </span>
    ),
  },
  {
    key: "location",
    header: "Location",
    cell: (row) => row.locationName,
  },
  {
    key: "actor",
    header: "By",
    cell: (row) => row.actorName,
  },
  {
    key: "reason",
    header: "Reason",
    cell: (row) => (
      <span className="block max-w-xs truncate" title={row.reason}>
        {row.reason}
      </span>
    ),
  },
  {
    key: "channels",
    header: "Refund channel",
    cell: (row) =>
      row.channels.length === 0 ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        <div className="flex flex-wrap gap-1">
          {row.channels.map((channel) => (
            <span
              key={channel.method}
              className="border-border rounded border px-1.5 py-0.5 text-[11px] whitespace-nowrap"
            >
              {returnChannelLabel(channel.method)} {formatMoney(channel.amount)}
            </span>
          ))}
        </div>
      ),
  },
  {
    key: "amount",
    header: "Amount",
    align: "right",
    cell: (row) => (
      <span className="text-danger font-semibold">
        −{formatMoney(row.amount)}
      </span>
    ),
  },
];

export default async function ReturnsVoidsReportPage({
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
            description="You need POS read permission to view returns and voids reports."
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

  const report = await getReturnsVoidsReport({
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
            title="Returns & voids"
            subtitle={`${range.label} · refunded returns & voided bills`}
            actions={
              <div className="flex items-center gap-2">
                <a
                  href={`/api/v1/reports/returns?${exportQuery.toString()}&format=csv`}
                  className={secondaryLinkClass}
                >
                  CSV
                </a>
                <a
                  href={`/api/v1/reports/returns?${exportQuery.toString()}&format=xlsx`}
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
        <Stat label="Events" value={report.totals.events} />
        <Stat
          label="Returns"
          value={report.totals.returnCount}
          hint={formatMoney(report.totals.returnTotal)}
          tone={report.totals.returnCount > 0 ? "warning" : "default"}
        />
        <Stat
          label="Voided bills"
          value={report.totals.voidCount}
          hint={formatMoney(report.totals.voidTotal)}
          tone={report.totals.voidCount > 0 ? "danger" : "default"}
        />
        <Stat
          label="Total reversed"
          value={formatMoney(report.totals.totalReversal)}
        />
      </StatGrid>

      <Panel>
        <ReportFilterBar
          key={`${range.rangeKey}-${range.startDay}-${range.endDay}-${locationId ?? ""}`}
          action="/reports/returns"
          idPrefix="returns"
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
            More than {SALES_REPORT_LIMIT.toLocaleString("en-IN")} events
            matched — narrow the date range or location for exact totals.
          </p>
        ) : null}

        <PanelHeader
          title="Reversal log"
          description={`${report.rows.length} event${report.rows.length === 1 ? "" : "s"}`}
        />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => row.id}
          caption="POS returns and voids"
          emptyTitle="No returns or voids"
          emptyDescription="Returns and voided bills in the selected range appear here."
        />
      </Panel>
    </div>
  );
}
