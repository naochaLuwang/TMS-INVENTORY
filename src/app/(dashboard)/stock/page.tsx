import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import { can, canAny, requireCapability } from "@/lib/auth/viewer";
import { listBalances, listMovementsPage } from "@/modules/inventory/server";
import type { BalanceRow, MovementRow } from "@/modules/inventory/server";
import { listLocations } from "@/modules/locations/server";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { movementRouteLabel, movementTypeLabel } from "@/lib/movements";
import {
  groupByProduct,
  pageOf,
  rowMatches,
  searchTerm,
  sortStockProducts,
  STOCK_PAGE_SIZE,
  type StockProductRow,
  type StockSort,
} from "@/lib/stock-view";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DataTable, type Column } from "@/components/ui/data-table";
import { MovementQuantity } from "@/components/ui/movement-quantity";
import { SegmentedLinks } from "@/components/ui/segmented-links";
import { Pager } from "@/components/ui/pager";
import { BatchPriceEditor } from "@/components/shared/batch-price-editor";
import { ResponsiveFilterForm } from "@/components/shared/filter-form";
import {
  buttonLinkClass,
  inputClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";

const IN_TRANSIT_LOCATION_CODE = "IN-TRANSIT";

type StockView = "products" | "batches" | "movements";

const VIEW_LABELS: Record<StockView, string> = {
  products: "Products",
  batches: "Batches",
  movements: "Movements",
};

function qty(value: number) {
  return value.toLocaleString("en-IN");
}

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function parseView(value: string | undefined): StockView {
  return value === "batches" || value === "movements" ? value : "products";
}

function stockHref(params: {
  view: StockView;
  q: string;
  loc: string;
  page: number;
  multi?: boolean;
  cls?: string;
  stock?: string;
  sort?: StockSort;
}) {
  const search = new URLSearchParams({ view: params.view });
  if (params.q) search.set("q", params.q);
  if (params.loc) search.set("loc", params.loc);
  if (params.view === "batches" && params.multi) search.set("multi", "1");
  if (params.view === "batches" && params.cls) search.set("cls", params.cls);
  if (params.view === "batches" && params.stock && params.stock !== "all") {
    search.set("stock", params.stock);
  }
  if (params.view !== "movements" && params.sort && params.sort !== "value") {
    search.set("sort", params.sort);
  }
  if (params.page > 1) search.set("page", String(params.page));
  return `/stock?${search.toString()}`;
}

const productColumns: Column<StockProductRow>[] = [
  {
    key: "product",
    header: "Product",
    primary: true,
    cell: (row) => (
      <div className="min-w-0">
        <p className="font-mono text-[12px] font-medium">{row.sku}</p>
        <p className="truncate font-medium">
          <Link
            href={`/stock?view=batches&q=${encodeURIComponent(row.sku)}`}
            className="hover:underline"
          >
            {row.productName}
          </Link>
        </p>
        {row.variantName && row.variantName !== row.productName ? (
          <p className="text-muted-foreground truncate text-[11.5px]">
            {row.variantName}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "locations",
    header: "Where",
    cell: (row) => {
      const shown = row.locations.slice(0, 3);
      const rest = row.locations.length - shown.length;
      return (
        <span className="text-muted-foreground text-[12px]">
          {shown
            .map((location) => `${location.code} ${qty(location.onHand)}`)
            .join(" · ")}
          {rest > 0 ? ` · +${rest} more` : ""}
        </span>
      );
    },
  },
  {
    key: "expiry",
    header: "Earliest expiry",
    hideOnMobile: true,
    cell: (row) => (
      <span className="text-muted-foreground tabular-nums">
        {row.earliestExpiry ? formatDate(row.earliestExpiry) : "—"}
      </span>
    ),
  },
  {
    key: "onHand",
    header: "On hand",
    align: "right",
    cell: (row) => row.onHand,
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
    key: "value",
    header: "Value",
    align: "right",
    hideOnMobile: true,
    cell: (row) => formatMoney(row.value),
  },
];

function getBatchColumns(canEditBatchPrice: boolean): Column<BalanceRow>[] {
  return [
    {
      key: "product",
      header: "Product",
      primary: true,
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-mono text-[12px] font-medium">{row.sku}</p>
          <p className="truncate">
            {row.productId ? (
              <Link
                href={`/catalogue/${row.productId}`}
                className="hover:underline"
              >
                {row.productName}
              </Link>
            ) : (
              row.productName
            )}
          </p>
          {row.variantName && row.variantName !== row.productName ? (
            <p className="text-muted-foreground truncate text-[11.5px]">
              {row.variantName}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "location",
      header: "Location",
      cell: (row) => row.locationCode,
    },
    {
      key: "batch",
      header: "Batch · expiry",
      cell: (row) => (
        <>
          <span className="tabular-nums">{row.batchNo ?? "—"}</span>
          {row.expiryDate ? (
            <span className="text-muted-foreground">
              {" "}
              · {formatDate(row.expiryDate)}
            </span>
          ) : null}
        </>
      ),
    },
    {
      key: "avgCost",
      header: "Avg cost",
      align: "right",
      hideOnMobile: true,
      cell: (row) => (
        <span className="text-muted-foreground tabular-nums">
          {row.avgUnitCost > 0 ? formatMoney(row.avgUnitCost) : "—"}
        </span>
      ),
    },
    {
      key: "salesPrice",
      header: "Sales price",
      align: "right",
      cell: (row) =>
        canEditBatchPrice && row.batchId ? (
          <BatchPriceEditor
            batchId={row.batchId}
            variantId={row.variantId}
            batchNo={row.batchNo}
            currentPrice={row.hasBatchPriceOverride ? row.sellingPrice : null}
            fallbackPrice={row.hasBatchPriceOverride ? null : row.sellingPrice}
          />
        ) : (
          <div className="text-right tabular-nums">
            <p className="font-medium">
              {row.sellingPrice !== null ? formatMoney(row.sellingPrice) : "—"}
            </p>
            <p
              className={`text-[10.5px] ${
                row.hasBatchPriceOverride
                  ? "text-accent font-medium"
                  : "text-muted-foreground"
              }`}
            >
              {row.hasBatchPriceOverride ? "Batch price" : "Default"}
            </p>
          </div>
        ),
    },
    {
      key: "onHand",
      header: "On hand",
      align: "right",
      cell: (row) => row.onHand,
    },
    {
      key: "reserved",
      header: "Reserved",
      align: "right",
      cell: (row) => (
        <span
          className={
            row.reserved > 0 ? "text-warning" : "text-muted-foreground"
          }
        >
          {row.reserved}
        </span>
      ),
    },
    {
      key: "available",
      header: "Available",
      align: "right",
      cell: (row) => row.onHand - row.reserved,
    },
    {
      key: "class",
      header: "Class",
      hideOnMobile: true,
      cell: (row) => (
        <span className="text-muted-foreground capitalize">
          {row.classification}
        </span>
      ),
    },
  ];
}

const movementColumns: Column<MovementRow>[] = [
  {
    key: "when",
    header: "When",
    primary: true,
    cell: (row) => (
      <span className="text-muted-foreground text-[12.5px]">
        {formatDateTime(row.createdAt)}
      </span>
    ),
  },
  {
    key: "type",
    header: "Type",
    cell: (row) => movementTypeLabel(row.movementType),
  },
  {
    key: "sku",
    header: "SKU",
    cell: (row) => <span className="font-mono text-[12px]">{row.sku}</span>,
  },
  {
    key: "route",
    header: "From / to",
    cell: (row) => movementRouteLabel(row),
  },
  {
    key: "qty",
    header: "Qty",
    align: "right",
    cell: (row) => (
      <MovementQuantity
        movementType={row.movementType}
        signedQty={row.signedQty}
      />
    ),
  },
  {
    key: "reference",
    header: "Reference",
    hideOnMobile: true,
    cell: (row) => (
      <span className="text-muted-foreground">
        {row.referenceNo ?? row.reason ?? "—"}
      </span>
    ),
  },
];

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("inventory.read");
  const params = await searchParams;
  const view = parseView(firstParam(params.view));
  const q = (firstParam(params.q) ?? "").trim();
  const locParam = firstParam(params.loc) ?? "";
  const multiOnly = view === "batches" && firstParam(params.multi) === "1";
  const rawCls = firstParam(params.cls) ?? "";
  const clsFilter =
    rawCls === "sellable" ||
    rawCls === "quarantined" ||
    rawCls === "damaged" ||
    rawCls === "expired" ||
    rawCls === "tester"
      ? rawCls
      : "";
  const rawStock = firstParam(params.stock) ?? "";
  const stockFilter =
    rawStock === "in_stock" || rawStock === "zero" ? rawStock : "all";
  const rawSort = firstParam(params.sort);
  const sort: StockSort =
    rawSort === "available_desc" ||
    rawSort === "available_asc" ||
    rawSort === "expiry" ||
    rawSort === "name"
      ? rawSort
      : "value";
  const pageParam = Number.parseInt(firstParam(params.page) ?? "1", 10);
  const requestedPage =
    Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;

  const [balances, locations] = await Promise.all([
    listBalances(),
    listLocations(),
  ]);

  const locationOptions = locations.filter(
    (location) => location.type !== "in_transit",
  );
  const location = locationOptions.find((row) => row.id === locParam) ?? null;
  const locationId = location?.id ?? "";
  const emptyStockAction = can(viewer, "inventory.opening_balance") ? (
    <Link href="/stock/opening" className={secondaryLinkClass}>
      Post opening stock
    </Link>
  ) : can(viewer, "inventory.receive") ? (
    <Link href="/stock/receipt" className={secondaryLinkClass}>
      Receive stock
    </Link>
  ) : undefined;

  // In-transit stock belongs to a transfer, not to a location's shelf; the
  // overview and the transfers screen already account for it.
  const onShelf = balances.rows.filter(
    (row) => row.locationCode !== IN_TRANSIT_LOCATION_CODE,
  );
  const scoped = locationId
    ? onShelf.filter((row) => row.locationId === locationId)
    : onShelf;

  const sellable = scoped.filter((row) => row.classification === "sellable");
  const unitsOnHand = sellable.reduce((sum, row) => sum + row.onHand, 0);
  const unitsReserved = sellable.reduce((sum, row) => sum + row.reserved, 0);
  const stockValue = sellable.reduce(
    (sum, row) => sum + row.onHand * row.avgUnitCost,
    0,
  );
  const productCount = new Set(
    sellable.filter((row) => row.onHand > 0).map((row) => row.variantId),
  ).size;
  const reservedShare =
    unitsOnHand > 0 ? Math.round((unitsReserved / unitsOnHand) * 100) : 0;

  const term = searchTerm(q);

  const products = pageOf(
    sortStockProducts(
      groupByProduct(sellable.filter((row) => rowMatches(row, term))),
      sort,
    ),
    requestedPage,
  );

  const pricesByVariant = new Map<string, Set<number>>();
  for (const row of scoped) {
    if (row.onHand <= 0 || row.sellingPrice === null) continue;
    let set = pricesByVariant.get(row.variantId);
    if (!set) {
      set = new Set<number>();
      pricesByVariant.set(row.variantId, set);
    }
    set.add(row.sellingPrice);
  }
  const multiPriceVariantIds = new Set(
    [...pricesByVariant.entries()]
      .filter(([, prices]) => prices.size > 1)
      .map(([variantId]) => variantId),
  );
  const multiPriceCount = multiPriceVariantIds.size;

  const batches = pageOf(
    scoped
      .filter((row) => {
        if (!rowMatches(row, term)) return false;
        if (multiOnly && !multiPriceVariantIds.has(row.variantId)) return false;
        if (clsFilter && row.classification !== clsFilter) return false;
        if (stockFilter === "in_stock" && row.onHand <= 0) return false;
        if (stockFilter === "zero" && row.onHand > 0) return false;
        return true;
      })
      .sort((a, b) => {
        if (sort === "value") {
          const diff = b.onHand * b.avgUnitCost - a.onHand * a.avgUnitCost;
          if (diff !== 0) return diff;
        } else if (sort === "available_desc") {
          const diff = b.onHand - b.reserved - (a.onHand - a.reserved);
          if (diff !== 0) return diff;
        } else if (sort === "available_asc") {
          const diff = a.onHand - a.reserved - (b.onHand - b.reserved);
          if (diff !== 0) return diff;
        } else if (sort === "expiry") {
          const diff = (a.expiryDate ?? "9999").localeCompare(
            b.expiryDate ?? "9999",
          );
          if (diff !== 0) return diff;
        }
        return (
          a.productName.localeCompare(b.productName) ||
          a.sku.localeCompare(b.sku) ||
          (a.expiryDate ?? "9999").localeCompare(b.expiryDate ?? "9999") ||
          a.locationCode.localeCompare(b.locationCode)
        );
      }),
    requestedPage,
  );

  const movements =
    view === "movements"
      ? await listMovementsPage({
          term: q,
          locationId,
          page: requestedPage,
          pageSize: STOCK_PAGE_SIZE,
        })
      : { rows: [], total: 0, searchLimited: false };

  const movementPageCount = Math.max(
    1,
    Math.ceil(movements.total / STOCK_PAGE_SIZE),
  );
  const movementPage = Math.min(requestedPage, movementPageCount);

  const hasFilters =
    q !== "" ||
    locationId !== "" ||
    multiOnly ||
    clsFilter !== "" ||
    stockFilter !== "all" ||
    sort !== "value";
  const activeFilterCount = [
    locationId !== "",
    multiOnly,
    clsFilter !== "",
    stockFilter !== "all",
    sort !== "value",
  ].filter(Boolean).length;
  const resetHref = stockHref({ view, q: "", loc: "", page: 1 });

  const tabs = (["products", "batches", "movements"] as StockView[]).map(
    (item) => ({
      label: VIEW_LABELS[item],
      href: stockHref({ view: item, q, loc: locationId, page: 1 }),
      active: item === view,
    }),
  );

  const pageHref = (next: number) =>
    stockHref({
      view,
      q,
      loc: locationId,
      page: next,
      multi: multiOnly,
      cls: clsFilter,
      stock: stockFilter,
      sort,
    });

  const secondaryHeaderActions = [
    can(viewer, "inventory.opening_balance")
      ? { href: "/stock/opening", label: "Opening stock" }
      : null,
    canAny(viewer, ["inventory.convert", "inventory.convert.approve"])
      ? { href: "/stock/conversions", label: "Conversions" }
      : null,
    can(viewer, "inventory.replenish")
      ? { href: "/stock/replenishment", label: "Replenishment" }
      : null,
    can(viewer, "inventory.quarantine")
      ? { href: "/stock/quarantine", label: "Quarantine" }
      : null,
  ].filter((item): item is { href: string; label: string } => item !== null);

  return (
    <div className="space-y-6 sm:space-y-7">
      <PageHeader
        eyebrow="Inventory"
        title="Stock"
        subtitle="Find a product, see where it sits, and read the ledger behind it."
        meta={
          <span>
            {location
              ? `${location.code} · ${location.name}`
              : "All your locations"}{" "}
            · snapshot as of {formatDateTime(new Date().toISOString())}
          </span>
        }
        actions={
          <>
            {canAny(viewer, [
              "inventory.adjust",
              "inventory.adjust.approve",
            ]) ? (
              <Link href="/stock/adjustments" className={secondaryLinkClass}>
                Adjustments
              </Link>
            ) : null}
            {canAny(viewer, ["inventory.count", "inventory.count.approve"]) ? (
              <Link href="/stock/counts" className={secondaryLinkClass}>
                Counts
              </Link>
            ) : null}
            <Link href="/stock/expiry" className={secondaryLinkClass}>
              Expiry
            </Link>
            <Link href="/stock/bins" className={secondaryLinkClass}>
              Bins
            </Link>
            {secondaryHeaderActions.length > 0 ? (
              <details className="relative">
                <summary
                  className={`${secondaryLinkClass} cursor-pointer list-none gap-1 [&::-webkit-details-marker]:hidden`}
                >
                  More
                  <ChevronDown className="size-3.5" aria-hidden />
                </summary>
                <div className="border-border bg-surface shadow-raised absolute right-0 z-30 mt-1.5 w-44 rounded-md border py-1">
                  {secondaryHeaderActions.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="hover:bg-surface-muted block px-3 py-1.5 text-[12.5px]"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </details>
            ) : null}
            {can(viewer, "inventory.receive") ? (
              <Link href="/stock/receipt" className={buttonLinkClass}>
                Receive stock
              </Link>
            ) : null}
          </>
        }
      />

      <StatGrid>
        <Stat
          label="On hand"
          value={`${qty(unitsOnHand)} pcs`}
          hint={`${qty(productCount)} product${productCount === 1 ? "" : "s"} with stock`}
        />
        <Stat
          label="Available"
          value={`${qty(unitsOnHand - unitsReserved)} pcs`}
          hint="On hand minus reserved"
        />
        <Stat
          label="Reserved"
          value={`${qty(unitsReserved)} pcs`}
          hint={
            unitsOnHand > 0
              ? `${reservedShare}% of on hand`
              : "Nothing reserved"
          }
          tone={reservedShare >= 20 ? "warning" : "default"}
        />
        <Stat
          label="Value at cost"
          value={formatMoney(stockValue)}
          hint="Moving weighted average"
        />
      </StatGrid>

      <div className="space-y-3">
        <SegmentedLinks items={tabs} label="Stock view" />

        <ResponsiveFilterForm
          action="/stock"
          sheetTitle="Stock filters"
          filterCount={activeFilterCount}
          hasFilters={hasFilters}
          resetHref={resetHref}
          hiddenFields={
            <>
              <input type="hidden" name="view" value={view} />
              {multiOnly ? (
                <input type="hidden" name="multi" value="1" />
              ) : null}
            </>
          }
          search={
            <div className="w-full space-y-1.5 sm:min-w-[12rem] sm:flex-1">
              <label
                htmlFor="stock-search"
                className="sm:text-muted-foreground sr-only sm:not-sr-only sm:text-[11px] sm:font-medium sm:tracking-[0.08em] sm:uppercase"
              >
                Search
              </label>
              <input
                id="stock-search"
                name="q"
                type="search"
                defaultValue={q}
                placeholder={
                  view === "batches"
                    ? "SKU, product, shade or batch"
                    : "SKU, product or shade"
                }
                className={`${inputClass} min-h-11 text-[14px] sm:min-h-9 sm:text-[13px]`}
              />
            </div>
          }
        >
          <div className="w-full space-y-1.5 sm:w-48">
            <label
              htmlFor="stock-location"
              className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
            >
              Location
            </label>
            <select
              id="stock-location"
              name="loc"
              defaultValue={locationId}
              className={selectClass}
            >
              <option value="">All locations</option>
              {locationOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.code} · {option.name}
                </option>
              ))}
            </select>
          </div>
          {view === "batches" ? (
            <>
              <div className="w-full space-y-1.5 sm:w-36">
                <label
                  htmlFor="stock-cls"
                  className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
                >
                  Class
                </label>
                <select
                  id="stock-cls"
                  name="cls"
                  defaultValue={clsFilter}
                  className={selectClass}
                >
                  <option value="">All classes</option>
                  <option value="sellable">Sellable</option>
                  <option value="quarantined">Quarantined</option>
                  <option value="damaged">Damaged</option>
                  <option value="expired">Expired</option>
                  <option value="tester">Tester</option>
                </select>
              </div>
              <div className="w-full space-y-1.5 sm:w-36">
                <label
                  htmlFor="stock-qty"
                  className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
                >
                  Stock
                </label>
                <select
                  id="stock-qty"
                  name="stock"
                  defaultValue={stockFilter}
                  className={selectClass}
                >
                  <option value="all">All rows</option>
                  <option value="in_stock">In stock (&gt; 0)</option>
                  <option value="zero">Zero stock (0)</option>
                </select>
              </div>
            </>
          ) : null}
          {view !== "movements" ? (
            <div className="w-full space-y-1.5 sm:w-40">
              <label
                htmlFor="stock-sort"
                className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
              >
                Sort
              </label>
              <select
                id="stock-sort"
                name="sort"
                defaultValue={sort}
                className={selectClass}
              >
                <option value="value">Value (high → low)</option>
                <option value="available_desc">Available (high → low)</option>
                <option value="available_asc">Available (low → high)</option>
                <option value="expiry">Earliest expiry</option>
                <option value="name">Name (A–Z)</option>
              </select>
            </div>
          ) : null}
        </ResponsiveFilterForm>

        {movements.searchLimited ? (
          <p className="border-warning/30 bg-warning/10 text-warning rounded-md border px-3 py-2 text-[12.5px]">
            More than 150 products match that search, so these movements cover
            the first 150. Type more characters to narrow it.
          </p>
        ) : null}

        {balances.truncated ? (
          <p className="border-warning/30 bg-warning/10 text-warning rounded-md border px-3 py-2 text-[12.5px]">
            Only the first 5,000 balance rows could be read, so these totals may
            be incomplete. Narrow the list with a search or a location.
          </p>
        ) : null}
      </div>

      <Panel>
        <PanelHeader
          title={
            view === "products"
              ? "Stock by product"
              : view === "batches"
                ? "Stock by batch"
                : "Movements"
          }
          description={
            view === "products"
              ? `One row per product with every location combined · sorted by value at cost · showing ${products.from}–${products.to} of ${products.total}`
              : view === "batches"
                ? `One row per product, location, batch and classification · showing ${batches.from}–${batches.to} of ${batches.total}`
                : `Newest first · showing ${movements.total === 0 ? 0 : (movementPage - 1) * STOCK_PAGE_SIZE + 1}–${Math.min(movementPage * STOCK_PAGE_SIZE, movements.total)} of ${movements.total}`
          }
          actions={
            view === "batches" ? (
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedLinks
                  label="Batch price filter"
                  items={[
                    {
                      label: "All batches",
                      href: stockHref({
                        view: "batches",
                        q,
                        loc: locationId,
                        page: 1,
                        multi: false,
                        cls: clsFilter,
                        stock: stockFilter,
                        sort,
                      }),
                      active: !multiOnly,
                    },
                    {
                      label: `Multiple prices (${multiPriceCount})`,
                      href: stockHref({
                        view: "batches",
                        q,
                        loc: locationId,
                        page: 1,
                        multi: true,
                        cls: clsFilter,
                        stock: stockFilter,
                        sort,
                      }),
                      active: multiOnly,
                    },
                  ]}
                />
                <Link
                  href={
                    locationId
                      ? `/reports/stock?loc=${locationId}`
                      : "/reports/stock"
                  }
                  className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
                >
                  Valuation report <ArrowRight className="size-3" aria-hidden />
                </Link>
              </div>
            ) : (
              <Link
                href={
                  view === "movements"
                    ? locationId
                      ? `/reports/movements?loc=${locationId}`
                      : "/reports/movements"
                    : locationId
                      ? `/reports/stock?loc=${locationId}`
                      : "/reports/stock"
                }
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
              >
                {view === "movements" ? "Movement report" : "Valuation report"}{" "}
                <ArrowRight className="size-3" aria-hidden />
              </Link>
            )
          }
        />

        {view === "products" ? (
          <>
            <DataTable
              columns={productColumns}
              rows={products.items}
              getKey={(row) => row.variantId}
              caption="Stock by product"
              emptyTitle={hasFilters ? "No product matches" : "No stock yet"}
              emptyDescription={
                hasFilters
                  ? "Try another SKU, product or shade, or clear the location filter."
                  : "Post opening stock or receive a purchase order to create balances."
              }
              emptyAction={
                hasFilters ? (
                  <Link href={resetHref} className={secondaryLinkClass}>
                    Clear filters
                  </Link>
                ) : (
                  emptyStockAction
                )
              }
            />
            <Pager
              page={products.page}
              pageCount={products.pageCount}
              total={products.total}
              label="products"
              href={pageHref}
            />
          </>
        ) : null}

        {view === "batches" ? (
          <>
            <DataTable
              columns={getBatchColumns(
                canAny(viewer, ["catalog.write", "inventory.adjust"]),
              )}
              rows={batches.items}
              getKey={(row) => row.id}
              caption="Stock by batch"
              emptyTitle={hasFilters ? "No batch matches" : "No stock yet"}
              emptyDescription={
                hasFilters
                  ? "Try another SKU, product or shade, or clear the location filter."
                  : "Post opening stock or receive a purchase order to create balances."
              }
              emptyAction={
                hasFilters ? (
                  <Link href={resetHref} className={secondaryLinkClass}>
                    Clear filters
                  </Link>
                ) : (
                  emptyStockAction
                )
              }
            />
            <Pager
              page={batches.page}
              pageCount={batches.pageCount}
              total={batches.total}
              label="rows"
              href={pageHref}
            />
          </>
        ) : null}

        {view === "movements" ? (
          <>
            <DataTable
              columns={movementColumns}
              rows={movements.rows}
              getKey={(row) => row.id}
              caption="Stock movements"
              emptyTitle={q ? "No movement matches" : "No movements yet"}
              emptyDescription={
                q
                  ? "Search matches the SKU, product, reference or reason."
                  : "Every receipt, transfer and adjustment is recorded here."
              }
              emptyAction={
                q ? (
                  <Link href={resetHref} className={secondaryLinkClass}>
                    Clear search
                  </Link>
                ) : undefined
              }
            />
            <Pager
              page={movementPage}
              pageCount={movementPageCount}
              total={movements.total}
              label="movements"
              href={pageHref}
            />
          </>
        ) : null}
      </Panel>
    </div>
  );
}
