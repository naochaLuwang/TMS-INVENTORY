import Link from "next/link";
import { can, canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { getEodDigestReport } from "@/modules/reporting/server";
import type { EodBranchRow } from "@/modules/reporting/report-rows";
import { formatMoney } from "@/lib/format";
import {
  backLinkClass,
  inputClass,
  primaryButtonClass,
  selectClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { EodActions } from "./eod-actions";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function todayIst(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
}

const branchColumns: Column<EodBranchRow>[] = [
  {
    key: "branch",
    header: "Branch",
    primary: true,
    cell: (row) => (
      <div>
        <div className="font-semibold">{row.locationName}</div>
        <div className="text-muted-foreground font-mono text-[11.5px]">
          {row.locationCode}
        </div>
      </div>
    ),
  },
  {
    key: "bills",
    header: "Bills",
    align: "right",
    cell: (row) => row.billsCount.toLocaleString("en-IN"),
  },
  {
    key: "gross",
    header: "Gross",
    align: "right",
    cell: (row) => formatMoney(row.grossSales),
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
    key: "net",
    header: "Net sales",
    align: "right",
    cell: (row) => (
      <span className="font-semibold">{formatMoney(row.netSales)}</span>
    ),
  },
  {
    key: "voids",
    header: "Voids",
    align: "right",
    cell: (row) =>
      row.voidCount > 0 ? (
        <span className="text-warning">
          {row.voidCount} ({formatMoney(row.voidTotal)})
        </span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "variance",
    header: "Cash variance",
    align: "right",
    cell: (row) => (
      <span
        className={
          Math.abs(row.cashVariance) > 0.01
            ? row.cashVariance < 0
              ? "text-danger font-medium"
              : "text-warning font-medium"
            : "text-muted-foreground"
        }
      >
        {formatMoney(row.cashVariance)}
      </span>
    ),
  },
  {
    key: "shifts",
    header: "Shifts",
    align: "right",
    cell: (row) => (
      <span className="text-muted-foreground text-[12px]">
        {row.closedShifts} closed
        {row.openShifts > 0 ? ` · ${row.openShifts} open` : ""}
      </span>
    ),
  },
];

export default async function EodDigestPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("inventory.read");
  if (!canAny(viewer, ["pos.read", "pos.sell"])) {
    return (
      <EmptyState
        title="No access to EOD digest"
        description="Requires POS read or sell permissions."
      />
    );
  }

  const sp = await searchParams;
  const rawDay = firstParam(sp.day);
  const day =
    rawDay && /^\d{4}-\d{2}-\d{2}$/.test(rawDay) ? rawDay : todayIst();
  const rawLoc = firstParam(sp.loc);
  const locations = await listLocations();
  const branchOptions = locations.filter((l) => !l.is_system);
  const fixedLocationId =
    branchOptions.length === 1 ? branchOptions[0].id : undefined;
  const locationId = fixedLocationId ?? (rawLoc || undefined);

  const report = await getEodDigestReport({ day, locationId });
  const canSendDigest = can(viewer, "admin.roles");

  return (
    <div className="space-y-5">
      <div>
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="End of day"
            title={`Owner EOD Digest · ${day}`}
            subtitle="Daily branch revenue, tender split, cash variance, voids/returns and expiring stock alerts."
            actions={
              <EodActions
                day={day}
                whatsappText={report.whatsappText}
                canSendDigest={canSendDigest}
              />
            }
          />
        </div>
      </div>

      <Panel>
        <form
          method="get"
          className="flex flex-wrap items-end gap-3 px-4 py-3.5 sm:px-5"
        >
          <div>
            <label
              htmlFor="eod-day"
              className="text-muted-foreground mb-1 block text-[11.5px] font-medium"
            >
              Business date (IST)
            </label>
            <input
              id="eod-day"
              name="day"
              type="date"
              defaultValue={day}
              className={inputClass}
            />
          </div>

          {!fixedLocationId ? (
            <div>
              <label
                htmlFor="eod-loc"
                className="text-muted-foreground mb-1 block text-[11.5px] font-medium"
              >
                Branch
              </label>
              <select
                id="eod-loc"
                name="loc"
                defaultValue={locationId ?? ""}
                className={selectClass}
              >
                <option value="">All branches</option>
                {branchOptions.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.code} · {loc.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <button type="submit" className={primaryButtonClass}>
            Load digest
          </button>
        </form>
      </Panel>

      <StatGrid>
        {report.online ? (
          <Stat
            label="Total sales"
            value={formatMoney(report.totals.netSales + report.online.total)}
            hint={`POS ${formatMoney(report.totals.netSales)} · Online ${formatMoney(report.online.total)}`}
          />
        ) : null}
        <Stat
          label={report.online ? "POS net sales" : "Net sales"}
          value={formatMoney(report.totals.netSales)}
          hint={`${report.totals.billsCount} completed bill(s)`}
        />
        <Stat
          label="Returns & voids"
          value={formatMoney(
            report.totals.returnsTotal + report.totals.voidTotal,
          )}
          hint={`${report.totals.voidCount} void(s)`}
          tone={
            report.totals.returnsTotal + report.totals.voidTotal > 0
              ? "warning"
              : "default"
          }
        />
        <Stat
          label="Cash variance"
          value={formatMoney(report.totals.cashVariance)}
          hint="Closed shifts counted − expected"
          tone={
            Math.abs(report.totals.cashVariance) > 0.01 ? "warning" : "default"
          }
        />
        <Stat
          label="Dues created"
          value={formatMoney(report.totals.dueTotal)}
          hint={
            report.totals.expiring30Count > 0
              ? `${report.totals.expiring30Count} batch(es) expiring ≤30d`
              : "No batches expiring ≤30d"
          }
          tone={report.totals.expiring30Count > 0 ? "warning" : "default"}
        />
      </StatGrid>

      <Panel>
        <PanelHeader
          title="Tender breakdown"
          description="Collected across completed bills for the selected day."
        />
        <div className="grid grid-cols-2 gap-3 px-4 py-4 sm:grid-cols-5 sm:px-5">
          {[
            { label: "Cash", value: report.tenders.cash },
            { label: "UPI", value: report.tenders.upi },
            { label: "Card", value: report.tenders.card },
            { label: "mWallet", value: report.tenders.mwallet },
            { label: "mCoins", value: report.tenders.mcoins },
          ].map((item) => (
            <div
              key={item.label}
              className="border-border bg-muted/30 rounded-lg border px-3 py-2.5"
            >
              <div className="text-muted-foreground text-[11.5px]">
                {item.label}
              </div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums">
                {formatMoney(item.value)}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {report.online ? (
        <Panel>
          <PanelHeader
            title="Online store"
            description={`${report.online.ordersCount} non-cancelled order(s) · ${report.online.pendingCount} pending`}
            actions={
              <Link
                href="/online-orders"
                className="text-accent text-[12px] font-medium hover:underline"
              >
                Open online orders →
              </Link>
            }
          />
          <div className="grid grid-cols-2 gap-3 px-4 py-4 sm:grid-cols-4 sm:px-5">
            <div className="border-border bg-muted/30 rounded-lg border px-3 py-2.5">
              <div className="text-muted-foreground text-[11.5px]">
                Online sales
              </div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums">
                {formatMoney(report.online.total)}
              </div>
            </div>
            {report.online.paymentBreakdown.map((item) => (
              <div
                key={item.method}
                className="border-border bg-muted/30 rounded-lg border px-3 py-2.5"
              >
                <div className="text-muted-foreground text-[11.5px] uppercase">
                  {item.method}
                </div>
                <div className="mt-0.5 text-[15px] font-semibold tabular-nums">
                  {formatMoney(item.total)}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}

      <Panel>
        <PanelHeader
          title="By branch"
          description="Sales, returns, voids and shift reconciliation per location."
        />
        {report.branches.length === 0 ? (
          <EmptyState
            title="No POS activity on this date"
            description="No completed sales, returns, voids or shifts recorded for the selected filters."
          />
        ) : (
          <DataTable
            columns={branchColumns}
            rows={report.branches}
            getKey={(r) => r.locationId}
            emptyTitle="No POS activity on this date"
          />
        )}
      </Panel>

      <Panel>
        <PanelHeader
          title="WhatsApp digest preview"
          description="Ready to paste into your owner or manager group."
        />
        <pre className="text-foreground bg-muted/20 overflow-x-auto px-4 py-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap sm:px-5">
          {report.whatsappText}
        </pre>
      </Panel>
    </div>
  );
}
