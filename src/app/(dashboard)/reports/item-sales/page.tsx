import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import {
  getItemQuantityByLocationReport,
  SALES_REPORT_LIMIT,
} from "@/modules/reporting/server";
import type { ItemQtyByLocationRow } from "@/modules/reporting/report-rows";
import { appendWindowParams, resolveReportWindow } from "@/lib/date-range";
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

  const report = await getItemQuantityByLocationReport({
    fromIso: range.fromIso,
    toIso: range.toIso,
    locationId,
  });

  const exportQuery = appendWindowParams(new URLSearchParams(), range);
  if (locationId) exportQuery.set("loc", locationId);

  const columns: Column<ItemQtyByLocationRow>[] = [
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
    ...report.locations.map((loc): Column<ItemQtyByLocationRow> => ({
      key: `loc-${loc.code}`,
      header: loc.code,
      align: "right",
      cell: (row) => {
        const qty = row.byLocation[loc.code] ?? 0;
        return qty > 0 ? (
          <span className="tabular-nums">{qty.toLocaleString("en-IN")}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        );
      },
    })),
    {
      key: "totalQty",
      header: "Total qty",
      align: "right",
      cell: (row) => (
        <span className="font-semibold tabular-nums">
          {row.totalQty.toLocaleString("en-IN")}
        </span>
      ),
    },
  ];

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
            subtitle={`${range.label} · quantity sold by location`}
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
          label="Units sold"
          value={report.totalQty.toLocaleString("en-IN")}
          hint={`${report.rows.length} SKU${report.rows.length === 1 ? "" : "s"}`}
        />
        {report.locations.map((loc) => (
          <Stat
            key={loc.code}
            label={loc.code}
            value={loc.totalQty.toLocaleString("en-IN")}
            hint={loc.name}
          />
        ))}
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
          caption="Item-wise quantity sold by location"
          emptyTitle="No item sales in this range"
          emptyDescription="Completed POS bill lines in the selected range appear here."
        />
      </Panel>
    </div>
  );
}
