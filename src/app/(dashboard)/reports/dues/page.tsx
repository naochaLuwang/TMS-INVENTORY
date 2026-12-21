import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { getDuesAgingReport } from "@/modules/reporting/server";
import type { DueAgingRow } from "@/modules/reporting/report-rows";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  backLinkClass,
  primaryButtonClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const columns: Column<DueAgingRow>[] = [
  {
    key: "bill",
    header: "Bill",
    primary: true,
    cell: (row) => (
      <div>
        <Link
          href={`/pos/sales/${row.saleId}`}
          className="font-mono text-[12.5px] font-medium hover:underline"
        >
          {row.saleNo}
        </Link>
        <p className="text-muted-foreground text-[11px]">
          {formatDateTime(row.createdAt)}
        </p>
      </div>
    ),
  },
  {
    key: "customer",
    header: "Customer",
    cell: (row) => (
      <div>
        <p className="font-medium">{row.customerName}</p>
        {row.customerPhone ? (
          <p className="text-muted-foreground text-[11px]">
            {row.customerPhone}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "location",
    header: "Location",
    hideOnMobile: true,
    cell: (row) => (
      <span className="text-muted-foreground">{row.locationLabel}</span>
    ),
  },
  {
    key: "age",
    header: "Age",
    align: "right",
    cell: (row) => (
      <span
        className={
          row.bucket === "30+d"
            ? "text-danger font-medium"
            : row.bucket === "8-30d"
              ? "text-warning font-medium"
              : "text-muted-foreground"
        }
      >
        {row.ageDays}d ({row.bucket})
      </span>
    ),
  },
  {
    key: "paid",
    header: "Paid",
    align: "right",
    hideOnMobile: true,
    cell: (row) => formatMoney(row.paidTotal),
  },
  {
    key: "due",
    header: "Balance due",
    align: "right",
    cell: (row) => (
      <span className="text-warning font-semibold">
        {formatMoney(row.dueTotal)}
      </span>
    ),
  },
];

export default async function DuesAgingReportPage({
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
            description="You need POS read permission to view customer dues."
          />
        </Panel>
      </div>
    );
  }

  const params = await searchParams;
  const locParam = firstParam(params.loc) ?? "";
  const locations = (await listLocations()).filter(
    (location) => !location.is_system,
  );
  const location = locations.find((item) => item.id === locParam) ?? null;

  const report = await getDuesAgingReport({ locationId: location?.id });
  const suffix = location ? `&loc=${location.id}` : "";

  return (
    <div className="space-y-4">
      <div>
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Reports"
            title="Customer dues & aging"
            subtitle="Open partial / unpaid POS bills"
            actions={
              <>
                <a
                  href={`/api/v1/reports/dues?format=csv${suffix}`}
                  className={secondaryLinkClass}
                >
                  CSV
                </a>
                <a
                  href={`/api/v1/reports/dues?format=xlsx${suffix}`}
                  className={secondaryLinkClass}
                >
                  XLSX
                </a>
              </>
            }
          />
        </div>
      </div>

      {locations.length > 1 ? (
        <form
          action="/reports/dues"
          method="get"
          className="bg-surface shadow-card flex flex-wrap items-end gap-2.5 rounded-lg border px-4 py-3 sm:px-5"
        >
          <div className="min-w-48 space-y-1">
            <label
              htmlFor="dues-loc"
              className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
            >
              Location
            </label>
            <select
              id="dues-loc"
              name="loc"
              defaultValue={location?.id ?? ""}
              className={selectClass}
            >
              <option value="">All locations</option>
              {locations.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.code} · {option.name}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className={primaryButtonClass}>
            Apply
          </button>
        </form>
      ) : null}

      <StatGrid>
        <Stat
          label="Total due"
          value={formatMoney(report.totals.dueTotal)}
          hint={`${report.totals.openBills} open bill${report.totals.openBills === 1 ? "" : "s"}`}
          tone={report.totals.dueTotal > 0 ? "warning" : "default"}
        />
        <Stat label="0–7 days" value={formatMoney(report.totals.bucket0to7)} />
        <Stat
          label="8–30 days"
          value={formatMoney(report.totals.bucket8to30)}
          tone={report.totals.bucket8to30 > 0 ? "warning" : "default"}
        />
        <Stat
          label="30+ days"
          value={formatMoney(report.totals.bucket30Plus)}
          tone={report.totals.bucket30Plus > 0 ? "danger" : "default"}
        />
      </StatGrid>

      <Panel>
        <PanelHeader
          title="Open due bills"
          description="Ordered oldest first. Click any bill to record a payment."
        />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => row.saleId}
          caption="Open customer dues"
          emptyTitle="No open dues"
          emptyDescription="All completed bills at this scope are fully paid."
        />
      </Panel>
    </div>
  );
}
