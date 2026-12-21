import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import {
  getStockInsights,
  getStockValuationReport,
} from "@/modules/reporting/server";
import type {
  CategoryValuationRow,
  DeadStockRow,
  StockValuationRow,
} from "@/modules/reporting/report-rows";
import { formatMoney } from "@/lib/format";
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

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function qty(value: number) {
  return value.toLocaleString("en-IN");
}

const columns: Column<StockValuationRow>[] = [
  {
    key: "product",
    header: "Product",
    primary: true,
    cell: (row) => (
      <div className="min-w-0">
        <p className="font-mono text-[12px] font-medium">{row.sku}</p>
        <p className="truncate font-medium">
          {row.productName}
          {row.variantName && row.variantName !== row.productName
            ? ` · ${row.variantName}`
            : ""}
        </p>
      </div>
    ),
  },
  {
    key: "location",
    header: "Location",
    cell: (row) => (
      <span className="text-muted-foreground">
        {row.locationCode} · {row.locationName}
      </span>
    ),
  },
  {
    key: "sellable",
    header: "Sellable",
    align: "right",
    cell: (row) => row.sellable,
  },
  {
    key: "reserved",
    header: "Reserved",
    align: "right",
    cell: (row) => (
      <span
        className={row.reserved > 0 ? "text-warning" : "text-muted-foreground"}
      >
        {row.reserved}
      </span>
    ),
  },
  {
    key: "available",
    header: "Available",
    align: "right",
    cell: (row) => <span className="font-medium">{row.available}</span>,
  },
  {
    key: "nonSellable",
    header: "Non-sellable",
    align: "right",
    hideOnMobile: true,
    cell: (row) => (
      <span className="text-muted-foreground">{row.nonSellable}</span>
    ),
  },
  {
    key: "value",
    header: "Value",
    align: "right",
    cell: (row) => (
      <span className="tabular-nums">{formatMoney(row.value)}</span>
    ),
  },
];

export default async function StockValuationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCapability("inventory.read");
  const params = await searchParams;
  const locParam = firstParam(params.loc) ?? "";

  const locations = (await listLocations()).filter(
    (location) => location.is_active && location.type !== "in_transit",
  );
  const location = locations.find((option) => option.id === locParam) ?? null;
  const report = await getStockValuationReport({ locationId: location?.id });
  const insights = await getStockInsights(report.rows, location?.id);
  const suffix = location ? `&loc=${location.id}` : "";

  return (
    <div className="space-y-5">
      <div>
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Reports"
            title="Stock valuation"
            subtitle={`Owned stock at moving average cost · ${location ? `${location.code} · ${location.name}` : "all your locations"}`}
            actions={
              <>
                <a
                  href={`/api/v1/reports/stock?format=csv${suffix}`}
                  className={secondaryLinkClass}
                >
                  Export CSV
                </a>
                <a
                  href={`/api/v1/reports/stock?format=xlsx${suffix}`}
                  className={secondaryLinkClass}
                >
                  Export XLSX
                </a>
              </>
            }
          />
        </div>
      </div>

      <form
        method="get"
        className="border-border bg-surface shadow-card flex flex-wrap items-end gap-2 rounded-lg border p-3"
      >
        <div className="w-full space-y-1.5 sm:w-72">
          <label
            htmlFor="valuation-location"
            className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
          >
            Location
          </label>
          <select
            id="valuation-location"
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

      <StatGrid>
        <Stat label="Stock value" value={formatMoney(report.totals.value)} />
        <Stat
          label="Sellable units"
          value={qty(report.totals.sellable)}
          hint={`${qty(report.totals.available)} available after reservations`}
        />
        <Stat
          label="Reserved"
          value={qty(report.totals.reserved)}
          hint="Promised to open documents"
        />
        <Stat
          label="Non-sellable"
          value={qty(report.totals.nonSellable)}
          hint="Testers, GWP, samples, damaged, expired, quarantined"
        />
      </StatGrid>

      {report.truncated ? (
        <p className="border-warning/30 bg-warning/10 text-warning rounded-md border px-3 py-2 text-[12.5px]">
          Only the first 5,000 balance rows could be read, so these totals may
          be incomplete and export is disabled. Narrow the report to one
          location.
        </p>
      ) : null}

      <Panel>
        <PanelHeader
          title="By product and location"
          description="Value is every classification's on-hand at its moving average cost; non-sellable stock keeps its own balance."
        />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => `${row.variantId}:${row.locationCode}`}
          caption="Stock valuation by product and location"
          emptyTitle="No stock at this location"
          emptyDescription="Post opening stock or receive a purchase to see value here."
        />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title="By category"
            description="Stock value grouped by product category."
          />
          <DataTable<CategoryValuationRow>
            columns={[
              {
                key: "cat",
                header: "Category",
                primary: true,
                cell: (r) => (
                  <span className="font-medium">{r.categoryName}</span>
                ),
              },
              {
                key: "skus",
                header: "SKUs",
                align: "right",
                cell: (r) => r.skuCount.toLocaleString("en-IN"),
              },
              {
                key: "qty",
                header: "Sellable",
                align: "right",
                cell: (r) => r.sellableQty.toLocaleString("en-IN"),
              },
              {
                key: "value",
                header: "Value",
                align: "right",
                cell: (r) => (
                  <span className="font-medium tabular-nums">
                    {formatMoney(r.value)}
                  </span>
                ),
              },
              {
                key: "share",
                header: "Share",
                align: "right",
                cell: (r) => `${r.sharePct}%`,
              },
            ]}
            rows={insights.categories}
            getKey={(r) => r.categoryName}
            caption="Stock valuation by category"
            emptyTitle="No category data"
            emptyDescription="Assign categories to products to see rollups."
          />
        </Panel>

        <Panel>
          <PanelHeader
            title="Dead stock (no sales in 90d)"
            description="Top 50 sellable SKUs by stock value with zero POS sales in the last 90 days."
          />
          <DataTable<DeadStockRow>
            columns={[
              {
                key: "sku",
                header: "Product",
                primary: true,
                cell: (r) => (
                  <div className="min-w-0">
                    <p className="font-mono text-[11.5px] font-medium">
                      {r.sku}
                    </p>
                    <p className="truncate">{r.productName}</p>
                  </div>
                ),
              },
              {
                key: "loc",
                header: "Location",
                cell: (r) => (
                  <span className="text-muted-foreground">
                    {r.locationCode}
                  </span>
                ),
              },
              {
                key: "qty",
                header: "Sellable",
                align: "right",
                cell: (r) => r.sellable.toLocaleString("en-IN"),
              },
              {
                key: "value",
                header: "Value",
                align: "right",
                cell: (r) => (
                  <span className="text-warning font-medium tabular-nums">
                    {formatMoney(r.value)}
                  </span>
                ),
              },
            ]}
            rows={insights.deadStock}
            getKey={(r) => `${r.sku}:${r.locationCode}`}
            caption="Dead stock with zero sales in 90 days"
            emptyTitle="No dead stock"
            emptyDescription="All stocked SKUs recorded at least one sale in the last 90 days."
          />
        </Panel>
      </div>
    </div>
  );
}
