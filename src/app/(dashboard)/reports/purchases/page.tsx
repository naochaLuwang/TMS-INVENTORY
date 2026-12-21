import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import {
  getPurchaseRegisterReport,
  SALES_REPORT_LIMIT,
} from "@/modules/reporting/server";
import type { PurchaseRegisterRow } from "@/modules/reporting/report-rows";
import { appendWindowParams, resolveReportWindow } from "@/lib/date-range";
import { formatDate, formatMoney } from "@/lib/format";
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

const columns: Column<PurchaseRegisterRow>[] = [
  {
    key: "doc",
    header: "Document",
    primary: true,
    cell: (row) => (
      <Link
        href={
          row.source === "direct_invoice"
            ? `/procurement/purchase-invoices/${row.id}`
            : `/procurement/goods-receipts/${row.id}`
        }
        className="font-mono text-[12px] font-medium hover:underline"
      >
        {row.docNo}
      </Link>
    ),
  },
  {
    key: "date",
    header: "Date",
    cell: (row) => (
      <span className="text-muted-foreground text-[12px] whitespace-nowrap">
        {formatDate(`${row.receiptDate}T12:00:00+05:30`)}
      </span>
    ),
  },
  {
    key: "source",
    header: "Source",
    cell: (row) =>
      row.source === "direct_invoice" ? "Direct invoice" : "PO receipt",
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    key: "supplier",
    header: "Supplier",
    cell: (row) => (
      <div className="min-w-0">
        <p className="truncate font-medium">{row.supplierName}</p>
        {row.supplierGstin ? (
          <p className="text-muted-foreground font-mono text-[10.5px]">
            {row.supplierGstin}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "inv",
    header: "Supplier inv",
    cell: (row) => (
      <span className="font-mono text-[12px]">
        {row.supplierInvoiceNo ?? "—"}
      </span>
    ),
  },
  {
    key: "location",
    header: "Location",
    cell: (row) => row.locationName,
  },
  {
    key: "units",
    header: "Acc / Dmg",
    align: "right",
    cell: (row) => (
      <span>
        {row.acceptedQty}
        {row.damagedQty > 0 ? (
          <span className="text-warning ml-1 text-[11px]">
            / {row.damagedQty}
          </span>
        ) : null}
      </span>
    ),
  },
  {
    key: "charges",
    header: "Charges",
    align: "right",
    cell: (row) =>
      row.landedCharges > 0 ? (
        formatMoney(row.landedCharges)
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "total",
    header: "Total",
    align: "right",
    cell: (row) => (
      <span className="font-semibold">{formatMoney(row.total)}</span>
    ),
  },
];

export default async function PurchaseRegisterReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("inventory.read");
  if (!can(viewer, "procurement.read")) {
    return (
      <div className="space-y-4">
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <Panel>
          <EmptyState
            title="Procurement access required"
            description="You need procurement read permission to view the purchase register."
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

  const report = await getPurchaseRegisterReport({
    startDay: range.startDay,
    endDay: range.endDay,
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
            eyebrow="Reports · Procurement"
            title="Purchase register"
            subtitle={`${range.label} · direct invoices & PO receipts (cancelled excluded from totals)`}
            actions={
              <div className="flex items-center gap-2">
                <a
                  href={`/api/v1/reports/purchases?${exportQuery.toString()}&format=csv`}
                  className={secondaryLinkClass}
                >
                  CSV
                </a>
                <a
                  href={`/api/v1/reports/purchases?${exportQuery.toString()}&format=xlsx`}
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
          label="Total value"
          value={formatMoney(report.totals.total)}
          hint={`${report.totals.count} active doc${report.totals.count === 1 ? "" : "s"}`}
        />
        <Stat label="Subtotal" value={formatMoney(report.totals.subtotal)} />
        <Stat
          label="Landed charges"
          value={formatMoney(report.totals.landedCharges)}
        />
        <Stat
          label="Units received"
          value={report.totals.acceptedQty.toLocaleString("en-IN")}
          hint={
            report.totals.damagedQty > 0
              ? `${report.totals.damagedQty} damaged`
              : "No damage recorded"
          }
          tone={report.totals.damagedQty > 0 ? "warning" : "default"}
        />
      </StatGrid>

      <Panel>
        <ReportFilterBar
          key={`${range.rangeKey}-${range.startDay}-${range.endDay}-${locationId ?? ""}`}
          action="/reports/purchases"
          idPrefix="purchases"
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
            More than {SALES_REPORT_LIMIT.toLocaleString("en-IN")} documents
            matched — narrow the date range or location for exact totals.
          </p>
        ) : null}

        <PanelHeader
          title="Documents"
          description={`${report.rows.length} document${report.rows.length === 1 ? "" : "s"}`}
        />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => row.id}
          caption="Purchase register"
          emptyTitle="No purchases in this range"
          emptyDescription="Direct purchase invoices and GRNs dated in the selected range appear here."
        />
      </Panel>
    </div>
  );
}
