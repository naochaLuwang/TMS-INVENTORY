import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import {
  getItemSaleReport,
  SALES_REPORT_LIMIT,
} from "@/modules/reporting/server";
import type { ItemSalesRow } from "@/modules/reporting/report-rows";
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

const columns: Column<ItemSalesRow>[] = [
  {
    key: "product",
    header: "Product",
    primary: true,
    cell: (row) => (
      <div className="min-w-0">
        <p className="font-mono text-[11.5px] font-medium">{row.sku}</p>
        <p className="truncate font-medium">
          {row.productName}
          {row.variantName &&
          row.variantName.toLowerCase() !== row.productName.toLowerCase()
            ? ` · ${row.variantName}`
            : ""}
        </p>
      </div>
    ),
  },
  {
    key: "qty",
    header: "Qty",
    align: "right",
    cell: (row) => row.qty.toLocaleString("en-IN"),
  },
  {
    key: "discounts",
    header: "Discounts",
    align: "right",
    cell: (row) =>
      row.discountAmount > 0 ? (
        formatMoney(row.discountAmount)
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "taxable",
    header: "Taxable",
    align: "right",
    cell: (row) => formatMoney(row.taxableValue),
  },
  {
    key: "gst",
    header: "GST",
    align: "right",
    cell: (row) => formatMoney(row.gstAmount),
  },
  {
    key: "revenue",
    header: "Revenue",
    align: "right",
    cell: (row) => (
      <span className="font-semibold">{formatMoney(row.revenue)}</span>
    ),
  },
  {
    key: "cost",
    header: "Cost",
    align: "right",
    cell: (row) => formatMoney(row.costAmount),
  },
  {
    key: "margin",
    header: "Margin ex-GST",
    align: "right",
    cell: (row) => (
      <span className={row.margin < 0 ? "text-danger" : "text-success"}>
        {formatMoney(row.margin)}
        {row.marginPct != null ? (
          <span className="text-muted-foreground ml-1 text-[11px]">
            ({row.marginPct}%)
          </span>
        ) : null}
      </span>
    ),
  },
];

export default async function ItemSaleReportPage({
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
            description="You need POS read permission to view item sales reports."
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

  const report = await getItemSaleReport({
    fromIso: range.fromIso,
    toIso: range.toIso,
    locationId,
  });

  const exportQuery = appendWindowParams(new URLSearchParams(), range);
  if (locationId) exportQuery.set("loc", locationId);

  const marginPct =
    report.totals.taxableValue > 0
      ? Math.round(
          (report.totals.margin / report.totals.taxableValue) * 10000,
        ) / 100
      : null;

  return (
    <div className="space-y-4">
      <div>
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Reports · POS only"
            title="Item sales"
            subtitle={`${range.label} · completed bills ranked by revenue`}
            actions={
              <div className="flex items-center gap-2">
                <a
                  href={`/api/v1/reports/item-sales?${exportQuery.toString()}&format=csv`}
                  className={secondaryLinkClass}
                >
                  CSV
                </a>
                <a
                  href={`/api/v1/reports/item-sales?${exportQuery.toString()}&format=xlsx`}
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
          label="Revenue"
          value={formatMoney(report.totals.revenue)}
          hint={`${report.totals.skus} SKU${report.totals.skus === 1 ? "" : "s"}`}
        />
        <Stat
          label="Units sold"
          value={report.totals.qty.toLocaleString("en-IN")}
          hint={`Discounts ${formatMoney(report.totals.discountAmount)}`}
        />
        <Stat
          label="Cost of goods"
          value={formatMoney(report.totals.costAmount)}
          hint={`Taxable ${formatMoney(report.totals.taxableValue)}`}
        />
        <Stat
          label="Margin ex-GST"
          value={formatMoney(report.totals.margin)}
          hint={marginPct != null ? `${marginPct}% of taxable` : "—"}
          tone={
            report.totals.margin < 0
              ? "danger"
              : report.totals.margin > 0
                ? "success"
                : "default"
          }
        />
      </StatGrid>

      <Panel>
        <ReportFilterBar
          key={`${range.rangeKey}-${range.startDay}-${range.endDay}-${locationId ?? ""}`}
          action="/reports/item-sales"
          idPrefix="item-sales"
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
            More than {SALES_REPORT_LIMIT.toLocaleString("en-IN")} sale lines
            matched — narrow the date range or location for exact totals.
          </p>
        ) : null}

        <PanelHeader
          title="Products"
          description={`${report.rows.length} SKU${report.rows.length === 1 ? "" : "s"}`}
        />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => row.variantId}
          caption="Item-wise POS sales"
          emptyTitle="No item sales in this range"
          emptyDescription="Completed POS bill lines in the selected range appear here."
        />
      </Panel>
    </div>
  );
}
