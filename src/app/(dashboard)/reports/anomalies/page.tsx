import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { getAnomalyRadarReport } from "@/modules/reporting/server";
import type {
  NegativeAdjustmentAnomalyRow,
  ShiftVarianceAnomalyRow,
  StaffAnomalyRow,
} from "@/modules/reporting/report-rows";
import { resolveReportWindow } from "@/lib/date-range";
import { formatDateTime, formatMoney } from "@/lib/format";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ReportFilterBar } from "../report-filter-bar";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const staffCols: Column<StaffAnomalyRow>[] = [
  {
    key: "staff",
    header: "Cashier / Staff",
    primary: true,
    cell: (r) => (
      <div className="flex items-center gap-2">
        <span className="font-medium">{r.actorName}</span>
        {r.flagged ? (
          <span className="bg-danger-soft text-danger rounded px-1.5 py-0.5 text-[10.5px] font-semibold">
            Flagged
          </span>
        ) : null}
      </div>
    ),
  },
  {
    key: "bills",
    header: "Completed",
    align: "right",
    cell: (r) => r.completedBills,
  },
  {
    key: "voids",
    header: "Voids",
    align: "right",
    cell: (r) => (
      <span className={r.voidedBills > 0 ? "text-warning font-medium" : ""}>
        {r.voidedBills} ({r.voidRatePct}%)
      </span>
    ),
  },
  {
    key: "discounts",
    header: "Discounts",
    align: "right",
    cell: (r) => (
      <span>
        {formatMoney(r.discountTotal)} ({r.discountRatePct}%)
      </span>
    ),
  },
];

const shiftCols: Column<ShiftVarianceAnomalyRow>[] = [
  {
    key: "shift",
    header: "Shift",
    primary: true,
    cell: (r) => (
      <Link
        href={`/pos/shift/${r.shiftId}`}
        className="text-accent font-mono font-semibold hover:underline"
      >
        {r.shiftNo}
      </Link>
    ),
  },
  {
    key: "branch",
    header: "Branch",
    cell: (r) => r.locationLabel,
  },
  {
    key: "closed",
    header: "Closed at",
    cell: (r) => (r.closedAt ? formatDateTime(r.closedAt) : "—"),
  },
  {
    key: "expected",
    header: "Expected",
    align: "right",
    cell: (r) => formatMoney(r.expectedCash),
  },
  {
    key: "counted",
    header: "Counted",
    align: "right",
    cell: (r) => formatMoney(r.countedCash),
  },
  {
    key: "variance",
    header: "Variance",
    align: "right",
    cell: (r) => (
      <span
        className={
          r.variance < 0
            ? "text-danger font-semibold"
            : "text-warning font-semibold"
        }
      >
        {formatMoney(r.variance)}
      </span>
    ),
  },
];

const adjCols: Column<NegativeAdjustmentAnomalyRow>[] = [
  {
    key: "doc",
    header: "Document",
    primary: true,
    cell: (r) => (
      <Link
        href={`/stock/adjustments/${r.id}`}
        className="text-accent font-mono font-semibold hover:underline"
      >
        {r.adjustmentNo}
      </Link>
    ),
  },
  {
    key: "branch",
    header: "Branch",
    cell: (r) => r.locationLabel,
  },
  {
    key: "reason",
    header: "Reason",
    cell: (r) => r.reason,
  },
  {
    key: "units",
    header: "Units removed",
    align: "right",
    cell: (r) => (
      <span className="text-danger font-semibold">−{r.unitsRemoved}</span>
    ),
  },
  {
    key: "proof",
    header: "Photo proof",
    cell: (r) =>
      r.hasProof ? (
        <span className="text-success text-[12px] font-medium">Attached</span>
      ) : (
        <span className="text-muted-foreground text-[12px]">None</span>
      ),
  },
];

export default async function AnomalyRadarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("inventory.read");
  if (!canAny(viewer, ["pos.read", "pos.sell"])) {
    return (
      <EmptyState
        title="Access required"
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
  const locations = await listLocations();
  const branchOptions = locations.filter((l) => !l.is_system);
  const fixedLocationId =
    branchOptions.length === 1 ? branchOptions[0].id : undefined;
  const locationId = fixedLocationId ?? (firstParam(sp.loc) || undefined);

  const report = await getAnomalyRadarReport({
    fromIso: window.fromIso,
    toIso: window.toIso,
    locationId,
  });

  const flaggedStaff = report.staffAnomalies.filter((s) => s.flagged).length;
  const totalRemoved = report.negativeAdjustments.reduce(
    (s, a) => s + a.unitsRemoved,
    0,
  );

  return (
    <div className="space-y-5">
      <div>
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Risk & shrinkage"
            title="Shrinkage & anomaly radar"
            subtitle={`Flags high void/discount rates, cash drawer variances and negative stock write-offs · ${window.label}`}
          />
        </div>
      </div>

      <ReportFilterBar
        action="/reports/anomalies"
        idPrefix="anomalies"
        rangeKey={window.mode === "custom" ? "custom" : window.rangeKey}
        startDay={window.startDay}
        endDay={window.endDay}
        locations={fixedLocationId ? [] : branchOptions}
        locationId={locationId}
      />

      <StatGrid>
        <Stat
          label="Flagged staff"
          value={flaggedStaff}
          hint="≥5% void rate, ≥3 voids or ≥15% discounts"
          tone={flaggedStaff > 0 ? "warning" : "default"}
        />
        <Stat
          label="Cash drawer variances"
          value={report.shiftVariances.length}
          hint="Closed shifts with ₹1+ discrepancy"
          tone={report.shiftVariances.length > 0 ? "warning" : "default"}
        />
        <Stat
          label="Negative write-offs"
          value={totalRemoved.toLocaleString("en-IN")}
          hint={`${report.negativeAdjustments.length} approved adjustment(s)`}
          tone={totalRemoved > 0 ? "warning" : "default"}
        />
      </StatGrid>

      <Panel>
        <PanelHeader
          title="Staff void & discount watch"
          description="Monitor void rates and discount percentages per cashier."
        />
        <DataTable
          columns={staffCols}
          rows={report.staffAnomalies}
          getKey={(r) => r.actorId}
          emptyTitle="No POS activity in this window"
        />
      </Panel>

      <Panel>
        <PanelHeader
          title="Cash drawer discrepancies"
          description="Closed shifts where counted cash differed from expected."
        />
        <DataTable
          columns={shiftCols}
          rows={report.shiftVariances}
          getKey={(r) => r.shiftId}
          emptyTitle="No cash discrepancies in this window"
        />
      </Panel>

      <Panel>
        <PanelHeader
          title="Negative stock adjustments"
          description="Approved stock write-offs and breakage removals."
        />
        <DataTable
          columns={adjCols}
          rows={report.negativeAdjustments}
          getKey={(r) => r.id}
          emptyTitle="No negative adjustments in this window"
        />
      </Panel>
    </div>
  );
}
