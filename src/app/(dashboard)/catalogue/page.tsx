import Link from "next/link";
import { ChevronDown, Pencil } from "lucide-react";
import { can, requireCapability } from "@/lib/auth/viewer";
import { listCatalogView } from "@/modules/catalog/server";
import { listBalances } from "@/modules/inventory/server";
import { getOnlineAutoPushEnabled } from "@/modules/integrations/online-stock-sync";
import { formatMoney } from "@/lib/format";
import {
  CATALOG_PAGE_SIZE,
  effectiveCatalogPrice,
  filterCatalogRows,
  sortCatalogRows,
  type CatalogRow,
  type CatalogSort,
  type CatalogStockMap,
} from "@/lib/catalog-view";
import { pageOf } from "@/lib/stock-view";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pager } from "@/components/ui/pager";
import { BarcodeGraphic } from "@/components/ui/barcode";
import {
  buttonLinkClass,
  primaryButtonClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";
import { CatalogueSearch } from "./catalogue-search";
import { OnlineSyncButtons } from "./online-sync-buttons";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function CatalogueFilterFields({
  idPrefix,
  brandOptions,
  categoryOptions,
  brand,
  category,
  status,
  tracking,
  stock,
  hygiene,
  sort,
  canReadStock,
}: {
  idPrefix: string;
  brandOptions: string[];
  categoryOptions: string[];
  brand: string;
  category: string;
  status: string;
  tracking: string;
  stock: string;
  hygiene: string;
  sort: CatalogSort;
  canReadStock: boolean;
}) {
  return (
    <>
      <div className="w-full space-y-1.5 sm:w-36">
        <label
          htmlFor={`${idPrefix}-brand`}
          className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
        >
          Brand
        </label>
        <select
          id={`${idPrefix}-brand`}
          name="brand"
          defaultValue={brand}
          className={selectClass}
        >
          <option value="">All brands</option>
          {brandOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
      <div className="w-full space-y-1.5 sm:w-36">
        <label
          htmlFor={`${idPrefix}-category`}
          className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
        >
          Category
        </label>
        <select
          id={`${idPrefix}-category`}
          name="category"
          defaultValue={category}
          className={selectClass}
        >
          <option value="">All categories</option>
          {categoryOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
      <div className="w-full space-y-1.5 sm:w-28">
        <label
          htmlFor={`${idPrefix}-status`}
          className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
        >
          Status
        </label>
        <select
          id={`${idPrefix}-status`}
          name="status"
          defaultValue={status === "" ? "all" : status}
          className={selectClass}
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="all">All</option>
        </select>
      </div>
      <div className="w-full space-y-1.5 sm:w-32">
        <label
          htmlFor={`${idPrefix}-tracking`}
          className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
        >
          Tracking
        </label>
        <select
          id={`${idPrefix}-tracking`}
          name="tracking"
          defaultValue={tracking}
          className={selectClass}
        >
          <option value="">All tracking</option>
          <option value="batches">Batch tracked</option>
          <option value="expiry">Expiry tracked</option>
        </select>
      </div>
      {canReadStock ? (
        <div className="w-full space-y-1.5 sm:w-32">
          <label
            htmlFor={`${idPrefix}-stock`}
            className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
          >
            Stock
          </label>
          <select
            id={`${idPrefix}-stock`}
            name="stock"
            defaultValue={stock}
            className={selectClass}
          >
            <option value="">All stock</option>
            <option value="in_stock">In stock</option>
            <option value="out_of_stock">Out of stock</option>
          </select>
        </div>
      ) : null}
      <div className="w-full space-y-1.5 sm:w-36">
        <label
          htmlFor={`${idPrefix}-hygiene`}
          className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
        >
          Hygiene
        </label>
        <select
          id={`${idPrefix}-hygiene`}
          name="hygiene"
          defaultValue={hygiene}
          className={selectClass}
        >
          <option value="">All items</option>
          <option value="missing_barcode">Missing barcode</option>
          <option value="missing_price">Missing price</option>
        </select>
      </div>
      <div className="w-full space-y-1.5 sm:w-36">
        <label
          htmlFor={`${idPrefix}-sort`}
          className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
        >
          Sort
        </label>
        <select
          id={`${idPrefix}-sort`}
          name="sort"
          defaultValue={sort}
          className={selectClass}
        >
          <option value="name">Name (A–Z)</option>
          <option value="sku">SKU</option>
          <option value="price_desc">Price (high → low)</option>
          <option value="price_asc">Price (low → high)</option>
          {canReadStock ? (
            <>
              <option value="stock_desc">Stock (high → low)</option>
              <option value="stock_asc">Stock (low → high)</option>
            </>
          ) : null}
        </select>
      </div>
    </>
  );
}

type CatalogHrefParams = {
  q: string;
  brand: string;
  category: string;
  status: string;
  tracking: string;
  stock: "" | "in_stock" | "out_of_stock";
  hygiene: "" | "missing_barcode" | "missing_price";
  sort: CatalogSort;
  page: number;
};

function catalogueSearchParams(params: CatalogHrefParams): URLSearchParams {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.brand) search.set("brand", params.brand);
  if (params.category) search.set("category", params.category);
  if (params.status === "") search.set("status", "all");
  else if (params.status !== "active") search.set("status", params.status);
  if (params.tracking) search.set("tracking", params.tracking);
  if (params.stock) search.set("stock", params.stock);
  if (params.hygiene) search.set("hygiene", params.hygiene);
  if (params.sort !== "name") search.set("sort", params.sort);
  if (params.page > 1) search.set("page", String(params.page));
  return search;
}

function catalogueHref(params: CatalogHrefParams) {
  const query = catalogueSearchParams(params).toString();
  return query ? `/catalogue?${query}` : "/catalogue";
}

export default async function CataloguePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("catalog.read");
  const canWrite = can(viewer, "catalog.write");
  const canReadStock = can(viewer, "inventory.read");
  const params = await searchParams;

  const q = (firstParam(params.q) ?? "").trim();
  const brand = (firstParam(params.brand) ?? "").trim();
  const category = (firstParam(params.category) ?? "").trim();
  const rawStatus = firstParam(params.status);
  const status =
    rawStatus === "all" ? "" : rawStatus === "archived" ? "archived" : "active";
  const rawTracking = firstParam(params.tracking);
  const tracking =
    rawTracking === "batches" || rawTracking === "expiry" ? rawTracking : "";
  const rawStock = firstParam(params.stock);
  const stock: "" | "in_stock" | "out_of_stock" =
    rawStock === "in_stock" || rawStock === "out_of_stock" ? rawStock : "";
  const rawHygiene = firstParam(params.hygiene);
  const hygiene: "" | "missing_barcode" | "missing_price" =
    rawHygiene === "missing_barcode" || rawHygiene === "missing_price"
      ? rawHygiene
      : "";
  const rawSort = firstParam(params.sort);
  const sort: CatalogSort =
    rawSort === "sku" ||
    rawSort === "price_desc" ||
    rawSort === "price_asc" ||
    rawSort === "stock_desc" ||
    rawSort === "stock_asc"
      ? rawSort
      : "name";
  const pageParam = Number.parseInt(firstParam(params.page) ?? "1", 10);
  const requestedPage =
    Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;

  const [rows, balanceSnapshot, autoPushEnabled] = await Promise.all([
    listCatalogView(),
    canReadStock
      ? listBalances()
      : Promise.resolve({ rows: [], truncated: false }),
    canWrite ? getOnlineAutoPushEnabled() : Promise.resolve(false),
  ]);
  const stockByVariant: CatalogStockMap = new Map();
  for (const balance of balanceSnapshot.rows) {
    if (balance.classification !== "sellable") continue;
    const total = stockByVariant.get(balance.variantId) ?? {
      onHand: 0,
      reserved: 0,
    };
    total.onHand += balance.onHand;
    total.reserved += balance.reserved;
    stockByVariant.set(balance.variantId, total);
  }

  const activeRows = rows.filter((row) => row.status === "active");
  const inStockCount = activeRows.filter(
    (row) => (stockByVariant.get(row.id)?.onHand ?? 0) > 0,
  ).length;
  const outOfStockCount = activeRows.length - inStockCount;
  const missingBarcodeCount = activeRows.filter(
    (row) => row.barcodes.length === 0,
  ).length;
  const missingPriceCount = activeRows.filter(
    (row) => effectiveCatalogPrice(row) === null,
  ).length;

  const brandOptions = [
    ...new Set(rows.map((row) => row.brandName).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b));
  const categoryOptions = [
    ...new Set(rows.map((row) => row.categoryName).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b));

  const filtered = filterCatalogRows(
    rows,
    {
      term: q,
      brand,
      category,
      status,
      tracking,
      stock,
      hygiene,
    },
    canReadStock ? stockByVariant : undefined,
  );
  const skus = pageOf(
    sortCatalogRows(filtered, sort, canReadStock ? stockByVariant : undefined),
    requestedPage,
    CATALOG_PAGE_SIZE,
  );

  const base: Omit<CatalogHrefParams, "page"> = {
    q,
    brand,
    category,
    status,
    tracking,
    stock,
    hygiene,
    sort,
  };
  const hasFilters =
    q !== "" ||
    brand !== "" ||
    category !== "" ||
    status !== "active" ||
    tracking !== "" ||
    stock !== "" ||
    hygiene !== "" ||
    sort !== "name";
  const filterCount = [
    brand,
    category,
    status !== "active" ? status || "all" : "",
    tracking,
    stock,
    hygiene,
    sort !== "name" ? sort : "",
  ].filter(Boolean).length;
  const resetHref = "/catalogue";
  const exportParams = catalogueSearchParams({ ...base, page: 1 });
  const exportQuery = exportParams.toString();
  const exportSuffix = exportQuery ? `&${exportQuery}` : "";

  const columns: Column<CatalogRow>[] = [
    {
      key: "product",
      header: "Product",
      primary: true,
      cell: (row) => (
        <div className="min-w-0">
          <Link
            href={`/catalogue/${row.id}`}
            className="text-[13px] font-medium hover:underline"
          >
            {row.productName}
          </Link>
          <p className="text-muted-foreground mt-0.5 font-mono text-[11px]">
            {row.sku}
          </p>
          {row.name !== row.productName ? (
            <p className="text-muted-foreground truncate text-[11.5px]">
              {row.name}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "barcode",
      header: "Barcode",
      cell: (row) =>
        row.barcodes.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <div className="min-w-0">
            <span className="block truncate font-mono text-[11.5px]">
              {row.barcodes[0]}
            </span>
            {row.barcodes.length > 1 ? (
              <span className="text-muted-foreground text-[10.5px]">
                +{row.barcodes.length - 1} more
              </span>
            ) : null}
          </div>
        ),
    },
    {
      key: "brand",
      header: "Brand",
      cell: (row) =>
        row.brandName ? (
          <span className="bg-accent-soft text-accent-foreground rounded-full px-2 py-0.5 text-[10.5px] font-semibold">
            {row.brandName}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "category",
      header: "Category",
      cell: (row) =>
        row.categoryName ? (
          <span className="bg-surface-muted text-muted-foreground rounded-full px-2 py-0.5 text-[10.5px] font-medium">
            {row.categoryName}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "price",
      header: "Price",
      align: "right",
      cell: (row) => {
        const effective = effectiveCatalogPrice(row);
        return (
          <div className="text-right tabular-nums">
            <p className="font-medium">
              {effective == null ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                formatMoney(effective)
              )}
            </p>
            {row.mrp != null &&
            row.sellingPrice != null &&
            row.mrp !== row.sellingPrice ? (
              <p className="text-muted-foreground text-[10.5px]">
                MRP {formatMoney(row.mrp)}
              </p>
            ) : row.defaultCost != null ? (
              <p className="text-muted-foreground text-[10.5px]">
                Cost {formatMoney(row.defaultCost)}
              </p>
            ) : null}
          </div>
        );
      },
    },
    ...(canReadStock
      ? [
          {
            key: "stock",
            header: "Stock",
            align: "right" as const,
            cell: (row: CatalogRow) => {
              const total = stockByVariant.get(row.id);
              return (
                <div>
                  <p className="font-medium tabular-nums">
                    {total?.onHand ?? 0}
                  </p>
                  {total?.reserved ? (
                    <p className="text-muted-foreground text-[10px] tabular-nums">
                      {total.reserved} reserved
                    </p>
                  ) : null}
                </div>
              );
            },
          },
        ]
      : []),
    ...(canWrite
      ? [
          {
            key: "actions",
            header: "",
            align: "right" as const,
            cell: (row: CatalogRow) => (
              <Link
                href={`/catalogue/${row.id}/edit`}
                aria-label={`Edit ${row.productName}`}
                title="Edit product"
                className="text-accent-foreground border-border hover:bg-surface-muted inline-flex size-8 items-center justify-center rounded-md border"
              >
                <Pencil className="size-3.5" aria-hidden />
              </Link>
            ),
          },
        ]
      : []),
  ];

  const mobileRow = (row: CatalogRow) => (
    <div className="flex items-start gap-3 px-4 py-4">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/catalogue/${row.id}`}
            className="truncate text-[14px] font-semibold hover:underline"
          >
            {row.productName}
          </Link>
        </div>
        <p className="text-muted-foreground font-mono text-[11px]">{row.sku}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {row.brandName ? (
            <span className="inline-flex items-center gap-1">
              <span className="text-muted-foreground text-[9.5px] font-medium tracking-[0.08em] uppercase">
                Brand
              </span>
              <span className="bg-accent-soft text-accent-foreground rounded-full px-2 py-0.5 text-[10.5px] font-semibold">
                {row.brandName}
              </span>
            </span>
          ) : null}
          {row.categoryName ? (
            <span className="inline-flex items-center gap-1">
              <span className="text-muted-foreground text-[9.5px] font-medium tracking-[0.08em] uppercase">
                Category
              </span>
              <span className="bg-surface-muted text-muted-foreground rounded-full px-2 py-0.5 text-[10.5px] font-medium">
                {row.categoryName}
              </span>
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
          {row.mrp != null ? (
            <span className="font-medium tabular-nums">
              MRP {formatMoney(row.mrp)}
            </span>
          ) : null}
          {canReadStock ? (
            <span className="font-medium tabular-nums">
              Stock {stockByVariant.get(row.id)?.onHand ?? 0}
              {stockByVariant.get(row.id)?.reserved ? (
                <span className="text-muted-foreground font-normal">
                  {" "}
                  · {stockByVariant.get(row.id)?.reserved} reserved
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex w-28 shrink-0 flex-col items-end gap-2">
        {row.barcodes[0] ? (
          <BarcodeGraphic value={row.barcodes[0]} className="w-full" />
        ) : (
          <p className="text-muted-foreground text-right text-[10px]">
            No barcode
          </p>
        )}
        {canWrite ? (
          <Link
            href={`/catalogue/${row.id}/edit`}
            aria-label={`Edit ${row.productName}`}
            title="Edit product"
            className="text-accent-foreground border-border hover:bg-surface-muted inline-flex size-8 items-center justify-center rounded-md border"
          >
            <Pencil className="size-3.5" aria-hidden />
          </Link>
        ) : null}
      </div>
    </div>
  );

  const emptyTitle =
    filtered.length === 0 && rows.length > 0
      ? "No product matches"
      : "No products yet";
  const emptyDescription =
    filtered.length === 0 && rows.length > 0
      ? "Try another search or filter. Archived products only show when the status filter includes them."
      : "Add a product with its first batch, or import a CSV/XLSX file.";
  const emptyAction =
    filtered.length === 0 && rows.length > 0 ? (
      <Link href={resetHref} className={secondaryLinkClass}>
        Clear filters
      </Link>
    ) : canWrite ? (
      <Link href="/catalogue/new" className={buttonLinkClass}>
        Add product
      </Link>
    ) : undefined;

  return (
    <div className="space-y-6 sm:space-y-7">
      <PageHeader
        eyebrow="Catalogue"
        title="Catalogue"
        subtitle="One product per SKU. Find it, check pricing and stock, and edit in one step."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/catalogue/labels" className={secondaryLinkClass}>
              Print labels
            </Link>
            {canWrite ? (
              <>
                <OnlineSyncButtons autoPushEnabled={autoPushEnabled} />
                <Link href="/catalogue/import" className={secondaryLinkClass}>
                  Import
                </Link>
                <Link href="/catalogue/presets" className={secondaryLinkClass}>
                  Presets
                </Link>
                <Link href="/catalogue/new" className={buttonLinkClass}>
                  Add product
                </Link>
              </>
            ) : null}
          </div>
        }
      />

      <StatGrid>
        <Stat
          label="Active SKUs"
          value={activeRows.length.toLocaleString("en-IN")}
          hint={`${rows.length.toLocaleString("en-IN")} total`}
          href="/catalogue"
        />
        {canReadStock ? (
          <Stat
            label="In stock"
            value={inStockCount.toLocaleString("en-IN")}
            hint={`${outOfStockCount.toLocaleString("en-IN")} out of stock`}
            href={catalogueHref({
              ...base,
              stock: "in_stock",
              hygiene: "",
              page: 1,
            })}
          />
        ) : null}
        <Stat
          label="Missing barcode"
          value={missingBarcodeCount.toLocaleString("en-IN")}
          hint="Active SKUs without barcode"
          tone={missingBarcodeCount > 0 ? "warning" : "default"}
          href={catalogueHref({
            ...base,
            stock: "",
            hygiene: "missing_barcode",
            page: 1,
          })}
        />
        <Stat
          label="Missing price"
          value={missingPriceCount.toLocaleString("en-IN")}
          hint="Active SKUs without price/MRP"
          tone={missingPriceCount > 0 ? "warning" : "default"}
          href={catalogueHref({
            ...base,
            stock: "",
            hygiene: "missing_price",
            page: 1,
          })}
        />
      </StatGrid>

      <div className="space-y-3">
        <form
          action="/catalogue"
          method="get"
          className="border-border bg-surface shadow-card space-y-3 rounded-lg border p-3 lg:hidden"
        >
          <CatalogueSearch defaultValue={q} id="catalogue-search-mobile" />
          <details className="group border-border rounded-md border">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-[12.5px] font-medium [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-2">
                Filters
                {filterCount > 0 ? (
                  <span className="bg-accent-soft text-accent-foreground rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                    {filterCount}
                  </span>
                ) : null}
              </span>
              <ChevronDown
                className="text-muted-foreground size-4 transition-transform group-open:rotate-180"
                aria-hidden
              />
            </summary>
            <div className="border-border flex flex-col gap-3 border-t p-3 sm:flex-row sm:flex-wrap sm:items-end">
              <CatalogueFilterFields
                idPrefix="catalogue-mobile"
                brandOptions={brandOptions}
                categoryOptions={categoryOptions}
                brand={brand}
                category={category}
                status={status}
                tracking={tracking}
                stock={stock}
                hygiene={hygiene}
                sort={sort}
                canReadStock={canReadStock}
              />
              <div className="flex items-center gap-2">
                <button type="submit" className={primaryButtonClass}>
                  Apply
                </button>
                {hasFilters ? (
                  <Link href={resetHref} className={secondaryLinkClass}>
                    Clear
                  </Link>
                ) : null}
              </div>
            </div>
          </details>
        </form>

        <form
          action="/catalogue"
          method="get"
          className="border-border bg-surface shadow-card hidden flex-wrap items-end gap-2 rounded-lg border p-3 lg:flex"
        >
          <div className="min-w-[12rem] flex-1">
            <CatalogueSearch defaultValue={q} id="catalogue-search-desktop" />
          </div>
          <CatalogueFilterFields
            idPrefix="catalogue-desktop"
            brandOptions={brandOptions}
            categoryOptions={categoryOptions}
            brand={brand}
            category={category}
            status={status}
            tracking={tracking}
            stock={stock}
            hygiene={hygiene}
            sort={sort}
            canReadStock={canReadStock}
          />
          <div className="flex items-center gap-2">
            <button type="submit" className={primaryButtonClass}>
              Apply
            </button>
            {hasFilters ? (
              <Link href={resetHref} className={secondaryLinkClass}>
                Clear
              </Link>
            ) : null}
          </div>
        </form>
      </div>

      <Panel>
        <PanelHeader
          title="Products"
          description={
            skus.total === 0
              ? "No products match these filters."
              : `One row per product · showing ${skus.from}–${skus.to} of ${skus.total}${
                  balanceSnapshot.truncated
                    ? " · stock totals cover the first 5,000 balance rows"
                    : ""
                }`
          }
          actions={
            <div className="flex items-center gap-1.5">
              <a
                href={`/api/v1/catalogue/export?format=csv${exportSuffix}`}
                className={secondaryLinkClass}
              >
                Export CSV
              </a>
              <a
                href={`/api/v1/catalogue/export?format=xlsx${exportSuffix}`}
                className={secondaryLinkClass}
              >
                Export XLSX
              </a>
            </div>
          }
        />
        <DataTable
          columns={columns}
          rows={skus.items}
          getKey={(row) => row.id}
          caption="Product catalogue"
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
          emptyAction={emptyAction}
          mobileRow={mobileRow}
          density="comfortable"
        />
        <Pager
          page={skus.page}
          pageCount={skus.pageCount}
          total={skus.total}
          label="products"
          href={(next) => catalogueHref({ ...base, page: next })}
        />
      </Panel>
    </div>
  );
}
