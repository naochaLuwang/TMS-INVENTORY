import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { getAssociateCouponReport } from "@/modules/reporting/server";
import type {
  AssociatePerformanceRow,
  CouponPerformanceRow,
} from "@/modules/reporting/report-rows";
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

const associateColumns: Column<AssociatePerformanceRow>[] = [
  {
    key: "associate",
    header: "Associate",
    primary: true,
    cell: (row) => <span className="font-semibold">{row.associateName}</span>,
  },
  {
    key: "bills",
    header: "Bills",
    align: "right",
    cell: (row) => row.billsCount.toLocaleString("en-IN"),
  },
  {
    key: "qty",
    header: "Units sold",
    align: "right",
    cell: (row) => row.qtySold.toLocaleString("en-IN"),
  },
  {
    key: "avg",
    header: "Avg bill",
    align: "right",
    cell: (row) => formatMoney(row.avgBill),
  },
  {
    key: "returns",
    header: "Returns",
    align: "right",
    cell: (row) =>
      row.returnsTotal > 0 ? (
        <span className="text-danger">{formatMoney(row.returnsTotal)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "sales",
    header: "Net sales",
    align: "right",
    cell: (row) => (
      <span className="font-semibold">{formatMoney(row.netSales)}</span>
    ),
  },
  {
    key: "target",
    header: "Target",
    align: "right",
    cell: (row) =>
      row.monthlyTarget > 0 ? (
        <div className="space-y-1 text-right">
          <div className="text-[12.5px] font-medium tabular-nums">
            {row.targetPct ?? 0}%{" "}
            <span className="text-muted-foreground font-normal">
              of {formatMoney(row.monthlyTarget)}
            </span>
          </div>
          <div className="bg-muted ml-auto h-1.5 w-24 overflow-hidden rounded-full">
            <div
              className={
                (row.targetPct ?? 0) >= 100
                  ? "bg-success h-full rounded-full"
                  : "bg-accent h-full rounded-full"
              }
              style={{ width: `${Math.min(100, row.targetPct ?? 0)}%` }}
            />
          </div>
        </div>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "commission",
    header: "Commission",
    align: "right",
    cell: (row) =>
      row.commissionRatePct > 0 || row.commissionEarned > 0 ? (
        <div className="text-right">
          <div className="text-success font-semibold tabular-nums">
            {formatMoney(row.commissionEarned)}
          </div>
          <div className="text-muted-foreground text-[11px] tabular-nums">
            {row.commissionRatePct}%
            {row.bonusEarned ? ` + ${row.bonusRatePct}% bonus` : ""}
          </div>
        </div>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
];

const couponColumns: Column<CouponPerformanceRow>[] = [
  {
    key: "code",
    header: "Coupon code",
    primary: true,
    cell: (row) => (
      <span className="font-mono text-[12.5px] font-semibold">
        {row.couponCode}
      </span>
    ),
  },
  {
    key: "bills",
    header: "Redemptions",
    align: "right",
    cell: (row) => row.billsCount.toLocaleString("en-IN"),
  },
  {
    key: "discounts",
    header: "Discount given",
    align: "right",
    cell: (row) => (
      <span className="text-warning font-medium">
        {formatMoney(row.discountTotal)}
      </span>
    ),
  },
  {
    key: "sales",
    header: "Gross sales",
    align: "right",
    cell: (row) => (
      <span className="font-semibold">{formatMoney(row.grossSales)}</span>
    ),
  },
];

export default async function AssociatesReportPage({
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
            description="You need POS read permission to view associate & coupon reports."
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

  const report = await getAssociateCouponReport({
    fromIso: range.fromIso,
    toIso: range.toIso,
    locationId,
  });

  const exportQuery = appendWindowParams(new URLSearchParams(), range);
  if (locationId) exportQuery.set("loc", locationId);

  const totalSales = report.associates.reduce((s, r) => s + r.grossSales, 0);
  const totalBills = report.associates.reduce((s, r) => s + r.billsCount, 0);
  const totalQty = report.associates.reduce((s, r) => s + r.qtySold, 0);
  const couponRedemptions = report.coupons.reduce(
    (s, r) => s + r.billsCount,
    0,
  );

  return (
    <div className="space-y-4">
      <div>
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Reports"
            title="Associates & coupons"
            subtitle={`Sales performance & promo usage · ${range.label}`}
            actions={
              <>
                <a
                  href={`/api/v1/reports/associates?format=csv&${exportQuery.toString()}`}
                  className={secondaryLinkClass}
                >
                  CSV
                </a>
                <a
                  href={`/api/v1/reports/associates?format=xlsx&${exportQuery.toString()}`}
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
        <Stat label="Sales" value={formatMoney(totalSales)} />
        <Stat label="Bills" value={totalBills.toLocaleString("en-IN")} />
        <Stat label="Units sold" value={totalQty.toLocaleString("en-IN")} />
        <Stat
          label="Coupon uses"
          value={couponRedemptions.toLocaleString("en-IN")}
          hint={`${report.coupons.length} active code${report.coupons.length === 1 ? "" : "s"}`}
        />
      </StatGrid>

      <Panel>
        <ReportFilterBar
          action="/reports/associates"
          idPrefix="assoc-report"
          rangeKey={range.rangeKey}
          startDay={range.startDay}
          endDay={range.endDay}
          reversed={range.reversed}
          locations={locations}
          locationId={locationId}
        />
        <PanelHeader title="By sales associate" />
        <DataTable
          columns={associateColumns}
          rows={report.associates}
          getKey={(row) => row.associateName}
          caption="Sales performance by associate"
          emptyTitle="No sales in this window"
          emptyDescription="Completed POS bills in this window will appear here."
        />
      </Panel>

      <Panel>
        <PanelHeader
          title="Coupon usage"
          description="Promo codes applied on completed POS bills in this window."
        />
        <DataTable
          columns={couponColumns}
          rows={report.coupons}
          getKey={(row) => row.couponCode}
          caption="Coupon usage"
          emptyTitle="No coupons redeemed"
          emptyDescription="No coupon-discounted bills in this date range."
        />
      </Panel>
    </div>
  );
}
