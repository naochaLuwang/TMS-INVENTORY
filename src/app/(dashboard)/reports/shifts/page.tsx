import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import {
  getShiftReconciliationReport,
  SALES_REPORT_LIMIT,
} from "@/modules/reporting/server";
import type { ShiftReconciliationRow } from "@/modules/reporting/report-rows";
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

const columns: Column<ShiftReconciliationRow>[] = [
  {
    key: "shift",
    header: "Shift",
    primary: true,
    cell: (row) => (
      <Link
        href={`/pos/shift/${row.id}`}
        className="font-mono text-[12px] font-medium hover:underline"
      >
        {row.shiftNo}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    key: "location",
    header: "Location",
    cell: (row) => row.locationName,
  },
  {
    key: "cashier",
    header: "Opened by",
    cell: (row) => row.openedByName,
  },
  {
    key: "opened",
    header: "Opened",
    cell: (row) => (
      <span className="text-muted-foreground text-[12px] whitespace-nowrap">
        {formatDateTime(row.openedAt)}
      </span>
    ),
  },
  {
    key: "float",
    header: "Float",
    align: "right",
    cell: (row) => formatMoney(row.openingFloat),
  },
  {
    key: "expected",
    header: "Expected",
    align: "right",
    cell: (row) =>
      row.expectedCash == null ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        formatMoney(row.expectedCash)
      ),
  },
  {
    key: "counted",
    header: "Counted",
    align: "right",
    cell: (row) =>
      row.countedCash == null ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        formatMoney(row.countedCash)
      ),
  },
  {
    key: "variance",
    header: "Variance",
    align: "right",
    cell: (row) => {
      if (row.cashDifference == null) {
        return <span className="text-muted-foreground">—</span>;
      }
      if (Math.abs(row.cashDifference) < 0.01) {
        return <span className="text-success">{formatMoney(0)}</span>;
      }
      return (
        <span
          className={`font-semibold ${row.cashDifference < 0 ? "text-danger" : "text-warning"}`}
        >
          {row.cashDifference > 0 ? "+" : ""}
          {formatMoney(row.cashDifference)}
        </span>
      );
    },
  },
];

export default async function ShiftReportPage({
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
            description="You need POS read permission to view shift reconciliation reports."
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

  const report = await getShiftReconciliationReport({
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
            title="Shift reconciliation"
            subtitle={`${range.label} · cash drawer expected vs counted`}
            actions={
              <div className="flex items-center gap-2">
                <a
                  href={`/api/v1/reports/shifts?${exportQuery.toString()}&format=csv`}
                  className={secondaryLinkClass}
                >
                  CSV
                </a>
                <a
                  href={`/api/v1/reports/shifts?${exportQuery.toString()}&format=xlsx`}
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
        <Stat label="Shifts" value={report.totals.shifts} />
        <Stat
          label="Open"
          value={report.totals.openShifts}
          tone={report.totals.openShifts > 0 ? "warning" : "default"}
        />
        <Stat
          label="With variance"
          value={report.totals.varianceShifts}
          hint="Closed shifts off by ≥ ₹0.01"
          tone={report.totals.varianceShifts > 0 ? "danger" : "default"}
        />
        <Stat
          label="Net variance"
          value={formatMoney(report.totals.netVariance)}
          tone={
            report.totals.netVariance < 0
              ? "danger"
              : report.totals.netVariance > 0
                ? "warning"
                : "success"
          }
        />
      </StatGrid>

      <Panel>
        <ReportFilterBar
          key={`${range.rangeKey}-${range.startDay}-${range.endDay}-${locationId ?? ""}`}
          action="/reports/shifts"
          idPrefix="shifts"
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
            More than {SALES_REPORT_LIMIT.toLocaleString("en-IN")} shifts
            matched — narrow the date range or location for exact totals.
          </p>
        ) : null}

        <PanelHeader
          title="Shifts"
          description="Open shifts show — until closed."
        />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => row.id}
          caption="POS shift reconciliation"
          emptyTitle="No shifts in this range"
          emptyDescription="POS shifts opened in the selected range appear here."
        />
      </Panel>
    </div>
  );
}
