import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import {
  getTenderMixReport,
  SALES_REPORT_LIMIT,
} from "@/modules/reporting/server";
import type { TenderMixRow } from "@/modules/reporting/report-rows";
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

const columns: Column<TenderMixRow>[] = [
  {
    key: "method",
    header: "Method",
    primary: true,
    cell: (row) => <span className="font-semibold">{row.label}</span>,
  },
  {
    key: "payments",
    header: "Payments",
    align: "right",
    cell: (row) => row.paymentCount.toLocaleString("en-IN"),
  },
  {
    key: "collected",
    header: "Collected",
    align: "right",
    cell: (row) => formatMoney(row.collected),
  },
  {
    key: "refunded",
    header: "Refunded",
    align: "right",
    cell: (row) =>
      row.refunded > 0 ? (
        <span className="text-warning">−{formatMoney(row.refunded)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "net",
    header: "Net",
    align: "right",
    cell: (row) => (
      <span className="font-semibold">{formatMoney(row.net)}</span>
    ),
  },
  {
    key: "share",
    header: "Share",
    align: "right",
    cell: (row) => `${row.sharePct}%`,
  },
];

export default async function TenderMixReportPage({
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
            description="You need POS read permission to view payment tender reports."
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

  const report = await getTenderMixReport({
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
            title="Tender mix"
            subtitle={`${range.label} · collections & refunds by payment method`}
            actions={
              <div className="flex items-center gap-2">
                <a
                  href={`/api/v1/reports/tenders?${exportQuery.toString()}&format=csv`}
                  className={secondaryLinkClass}
                >
                  CSV
                </a>
                <a
                  href={`/api/v1/reports/tenders?${exportQuery.toString()}&format=xlsx`}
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
          label="Collected"
          value={formatMoney(report.totals.collected)}
          hint={`${report.rows.length} method${report.rows.length === 1 ? "" : "s"}`}
        />
        <Stat
          label="Refunded"
          value={formatMoney(report.totals.refunded)}
          tone={report.totals.refunded > 0 ? "warning" : "default"}
        />
        <Stat label="Net collected" value={formatMoney(report.totals.net)} />
        <Stat
          label="Due balance"
          value={formatMoney(report.totals.dueTotal)}
          hint="Unpaid portion of bills"
          tone={report.totals.dueTotal > 0 ? "warning" : "default"}
        />
      </StatGrid>

      <Panel>
        <ReportFilterBar
          key={`${range.rangeKey}-${range.startDay}-${range.endDay}-${locationId ?? ""}`}
          action="/reports/tenders"
          idPrefix="tenders"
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
            More than {SALES_REPORT_LIMIT.toLocaleString("en-IN")} tender rows
            matched — narrow the date range or location for exact totals.
          </p>
        ) : null}

        <PanelHeader
          title="Payment methods"
          description="Share is based on gross collections before refunds."
        />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => row.method}
          caption="POS tender mix"
          emptyTitle="No payments in this range"
          emptyDescription="Completed POS tenders and return refunds in the selected range appear here."
        />
      </Panel>
    </div>
  );
}
