import Link from "next/link";
import { Pencil, X } from "lucide-react";
import { can, requireCapability } from "@/lib/auth/viewer";
import { listCatalogView } from "@/modules/catalog/server";
import { listSellableStockSummary } from "@/modules/inventory/server";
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
import { DataTable, type Column } from "@/components/ui/data-table";
import { Pager } from "@/components/ui/pager";
import {
  buttonLinkClass,
  primaryButtonClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";
import { CatalogueSearch } from "./catalogue-search";
import { CatalogueMobileBar, CatalogueMobileHeader } from "./catalogue-mobile";
import { OnlineSyncButtons } from "./online-sync-buttons";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function DesktopFilterSelect({
  id,
  label,
  name,
  value,
  options,
  className = "w-36",
}: {
  id: string;
  label: string;
  name: string;
  value: string;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label
        htmlFor={id}
        className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
      >
        {label}
      </label>
      <select id={id} name={name} defaultValue={value} className={selectClass}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const SORT_LABELS: Record<CatalogSort, string> = {
  name: "Name (A–Z)",
  sku: "SKU",
  price_desc: "Price (high → low)",
  price_asc: "Price (low → high)",
  stock_desc: "Stock (high → low)",
  stock_asc: "Stock (low → high)",
};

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
  fullWidth = false,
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
  fullWidth?: boolean;
}) {
  const width = (desktop: string) =>
    fullWidth ? "w-full space-y-1.5" : `w-full space-y-1.5 ${desktop}`;

  return (
    <>
      <div className={width("sm:w-36")}>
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
      <div className={width("sm:w-36")}>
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
      <div className={width("sm:w-28")}>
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
      <div className={width("sm:w-32")}>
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
        <div className={width("sm:w-32")}>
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
      <div className={width("sm:w-36")}>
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
      <div className={width("sm:w-36")}>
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

  const [rows, stockSummary, autoPushEnabled] = await Promise.all([
    listCatalogView(),
    canReadStock
      ? listSellableStockSummary()
      : Promise.resolve({ byLocVariant: {}, byVariant: {}, truncated: false }),
    canWrite ? getOnlineAutoPushEnabled() : Promise.resolve(false),
  ]);
  const stockByVariant: CatalogStockMap = new Map(
    Object.entries(stockSummary.byVariant),
  );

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
  const desktopMoreFilterCount = [
    category,
    status !== "active" ? status || "all" : "",
    tracking,
    hygiene,
    sort !== "name" ? sort : "",
  ].filter(Boolean).length;
  const desktopChips: { key: string; label: string; href: string }[] = [];
  if (brand) {
    desktopChips.push({
      key: "brand",
      label: `Brand: ${brand}`,
      href: catalogueHref({ ...base, brand: "", page: 1 }),
    });
  }
  if (category) {
    desktopChips.push({
      key: "category",
      label: `Category: ${category}`,
      href: catalogueHref({ ...base, category: "", page: 1 }),
    });
  }
  if (status !== "active") {
    desktopChips.push({
      key: "status",
      label: `Status: ${status === "archived" ? "Archived" : "All"}`,
      href: catalogueHref({ ...base, status: "active", page: 1 }),
    });
  }
  if (tracking) {
    desktopChips.push({
      key: "tracking",
      label: `Tracking: ${
        tracking === "batches" ? "Batch tracked" : "Expiry tracked"
      }`,
      href: catalogueHref({ ...base, tracking: "", page: 1 }),
    });
  }
  if (stock) {
    desktopChips.push({
      key: "stock",
      label: `Stock: ${stock === "in_stock" ? "In stock" : "Out of stock"}`,
      href: catalogueHref({ ...base, stock: "", page: 1 }),
    });
  }
  if (hygiene) {
    desktopChips.push({
      key: "hygiene",
      label: `${
        hygiene === "missing_barcode" ? "Missing barcode" : "Missing price"
      }`,
      href: catalogueHref({ ...base, hygiene: "", page: 1 }),
    });
  }
  if (sort !== "name") {
    desktopChips.push({
      key: "sort",
      label: `Sort: ${SORT_LABELS[sort]}`,
      href: catalogueHref({ ...base, sort: "name", page: 1 }),
    });
  }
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
          <p className="text-muted-foreground mt-0.5 text-[11px]">
            <span className="font-mono">{row.sku}</span>
            {row.name !== row.productName ? ` · ${row.name}` : ""}
            {row.brandName ? ` · ${row.brandName}` : ""}
          </p>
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
          <div className="max-w-[10rem] min-w-0">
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

  const mobileRow = (row: CatalogRow) => {
    const effective = effectiveCatalogPrice(row);
    const stock = stockByVariant.get(row.id);
    const meta = row.brandName;

    return (
      <div className="flex items-center gap-2 px-4 py-3">
        <Link href={`/catalogue/${row.id}`} className="min-w-0 flex-1 py-0.5">
          <p className="line-clamp-2 text-[14px] leading-snug font-semibold">
            {row.productName}
          </p>
          <p className="text-muted-foreground mt-0.5 font-mono text-[11px]">
            {row.sku}
          </p>
          {meta ? (
            <p className="text-muted-foreground mt-0.5 truncate text-[11.5px]">
              {meta}
            </p>
          ) : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px]">
            <span className="font-medium tabular-nums">
              {effective == null ? (
                <span className="text-muted-foreground font-normal">
                  No price
                </span>
              ) : (
                formatMoney(effective)
              )}
            </span>
            {canReadStock ? (
              <span className="text-muted-foreground tabular-nums">
                Stock{" "}
                <span className="text-foreground font-medium">
                  {stock?.onHand ?? 0}
                </span>
                {stock?.reserved ? ` · ${stock.reserved} reserved` : ""}
              </span>
            ) : null}
          </div>
        </Link>
        {canWrite ? (
          <Link
            href={`/catalogue/${row.id}/edit`}
            aria-label={`Edit ${row.productName}`}
            title="Edit product"
            className="text-accent-foreground border-border hover:bg-surface-muted inline-flex size-10 shrink-0 items-center justify-center rounded-full border"
          >
            <Pencil className="size-4" aria-hidden />
          </Link>
        ) : null}
      </div>
    );
  };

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
    <div className="flex flex-col gap-4 lg:gap-6">
      <CatalogueMobileHeader
        canWrite={canWrite}
        autoPushEnabled={autoPushEnabled}
        exportCsvHref={`/api/v1/catalogue/export?format=csv${exportSuffix}`}
        exportXlsxHref={`/api/v1/catalogue/export?format=xlsx${exportSuffix}`}
      />

      <div className="hidden lg:block">
        <PageHeader
          eyebrow="Catalogue"
          title="Catalogue"
          subtitle="One product per SKU. Check pricing and stock, then edit in one step."
          actions={
            <div className="flex items-center gap-2">
              {!canWrite ? (
                <Link href="/catalogue/labels" className={secondaryLinkClass}>
                  Print labels
                </Link>
              ) : (
                <details className="relative">
                  <summary
                    className={`${secondaryLinkClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
                  >
                    More
                  </summary>
                  <div className="border-border bg-surface shadow-raised absolute right-0 z-30 mt-1 w-64 space-y-2 rounded-lg border p-3">
                    <Link
                      href="/catalogue/labels"
                      className="hover:bg-surface-muted block rounded px-2 py-1.5 text-[12.5px]"
                    >
                      Print labels
                    </Link>
                    <Link
                      href="/catalogue/import"
                      className="hover:bg-surface-muted block rounded px-2 py-1.5 text-[12.5px]"
                    >
                      Import
                    </Link>
                    <Link
                      href="/catalogue/categories"
                      className="hover:bg-surface-muted block rounded px-2 py-1.5 text-[12.5px]"
                    >
                      Categories
                    </Link>
                    <Link
                      href="/catalogue/presets"
                      className="hover:bg-surface-muted block rounded px-2 py-1.5 text-[12.5px]"
                    >
                      Presets
                    </Link>
                    <div className="border-border border-t pt-2">
                      <p className="text-muted-foreground px-2 text-[11px] font-medium tracking-[0.08em] uppercase">
                        Online store
                      </p>
                      <div className="mt-2">
                        <OnlineSyncButtons autoPushEnabled={autoPushEnabled} />
                      </div>
                    </div>
                  </div>
                </details>
              )}
              {canWrite ? (
                <Link href="/catalogue/new" className={buttonLinkClass}>
                  Add product
                </Link>
              ) : null}
            </div>
          }
        />
      </div>

      <div className="hidden lg:block">
        <div className="border-border bg-surface shadow-card flex flex-wrap items-center gap-x-6 gap-y-1.5 rounded-lg border px-4 py-2.5 text-[12.5px]">
          <Link href="/catalogue" className="hover:underline">
            <span className="text-muted-foreground">Active SKUs </span>
            <span className="font-semibold tabular-nums">
              {activeRows.length.toLocaleString("en-IN")}
            </span>
            <span className="text-muted-foreground">
              {" "}
              / {rows.length.toLocaleString("en-IN")} total
            </span>
          </Link>
          {canReadStock ? (
            <Link
              href={catalogueHref({
                ...base,
                stock: "in_stock",
                hygiene: "",
                page: 1,
              })}
              className="hover:underline"
            >
              <span className="text-muted-foreground">In stock </span>
              <span className="font-semibold tabular-nums">
                {inStockCount.toLocaleString("en-IN")}
              </span>
              <span className="text-muted-foreground">
                {" "}
                · {outOfStockCount.toLocaleString("en-IN")} out
              </span>
            </Link>
          ) : null}
          <Link
            href={catalogueHref({
              ...base,
              stock: "",
              hygiene: "missing_barcode",
              page: 1,
            })}
            className="hover:underline"
          >
            <span className="text-muted-foreground">Missing barcode </span>
            <span
              className={
                missingBarcodeCount > 0
                  ? "text-warning font-semibold tabular-nums"
                  : "font-semibold tabular-nums"
              }
            >
              {missingBarcodeCount.toLocaleString("en-IN")}
            </span>
          </Link>
          <Link
            href={catalogueHref({
              ...base,
              stock: "",
              hygiene: "missing_price",
              page: 1,
            })}
            className="hover:underline"
          >
            <span className="text-muted-foreground">Missing price </span>
            <span
              className={
                missingPriceCount > 0
                  ? "text-warning font-semibold tabular-nums"
                  : "font-semibold tabular-nums"
              }
            >
              {missingPriceCount.toLocaleString("en-IN")}
            </span>
          </Link>
        </div>
      </div>

      <CatalogueMobileBar
        q={q}
        filterCount={filterCount}
        hasFilters={hasFilters}
        resetHref={resetHref}
        preservedFields={
          <>
            <input type="hidden" name="brand" value={brand} />
            <input type="hidden" name="category" value={category} />
            <input
              type="hidden"
              name="status"
              value={status === "" ? "all" : status}
            />
            <input type="hidden" name="tracking" value={tracking} />
            <input type="hidden" name="stock" value={stock} />
            <input type="hidden" name="hygiene" value={hygiene} />
            <input type="hidden" name="sort" value={sort} />
          </>
        }
        filterFields={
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
            fullWidth
          />
        }
      />

      <div className="hidden space-y-2 lg:block">
        <form
          action="/catalogue"
          method="get"
          className="border-border bg-surface shadow-card flex flex-wrap items-end gap-2 rounded-lg border p-3"
        >
          <div className="min-w-[14rem] flex-1">
            <CatalogueSearch defaultValue={q} id="catalogue-search-desktop" />
          </div>
          <DesktopFilterSelect
            id="catalogue-desktop-brand"
            label="Brand"
            name="brand"
            value={brand}
            options={[
              { value: "", label: "All brands" },
              ...brandOptions.map((option) => ({
                value: option,
                label: option,
              })),
            ]}
          />
          {canReadStock ? (
            <DesktopFilterSelect
              id="catalogue-desktop-stock"
              label="Stock"
              name="stock"
              value={stock}
              options={[
                { value: "", label: "All stock" },
                { value: "in_stock", label: "In stock" },
                { value: "out_of_stock", label: "Out of stock" },
              ]}
              className="w-32"
            />
          ) : null}
          <details className="relative">
            <summary
              className={`${secondaryLinkClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
            >
              Filters
              {desktopMoreFilterCount > 0 ? (
                <span className="bg-accent-soft text-accent-foreground inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[10.5px] font-semibold tabular-nums">
                  {desktopMoreFilterCount}
                </span>
              ) : null}
            </summary>
            <div className="border-border bg-surface shadow-raised absolute right-0 z-30 mt-1 grid w-72 grid-cols-2 gap-3 rounded-lg border p-3">
              <DesktopFilterSelect
                id="catalogue-desktop-category"
                label="Category"
                name="category"
                value={category}
                options={[
                  { value: "", label: "All categories" },
                  ...categoryOptions.map((option) => ({
                    value: option,
                    label: option,
                  })),
                ]}
                className="col-span-2 w-full"
              />
              <DesktopFilterSelect
                id="catalogue-desktop-status"
                label="Status"
                name="status"
                value={status === "" ? "all" : status}
                options={[
                  { value: "active", label: "Active" },
                  { value: "archived", label: "Archived" },
                  { value: "all", label: "All" },
                ]}
                className="w-full"
              />
              <DesktopFilterSelect
                id="catalogue-desktop-tracking"
                label="Tracking"
                name="tracking"
                value={tracking}
                options={[
                  { value: "", label: "All tracking" },
                  { value: "batches", label: "Batch tracked" },
                  { value: "expiry", label: "Expiry tracked" },
                ]}
                className="w-full"
              />
              <DesktopFilterSelect
                id="catalogue-desktop-hygiene"
                label="Hygiene"
                name="hygiene"
                value={hygiene}
                options={[
                  { value: "", label: "All items" },
                  { value: "missing_barcode", label: "Missing barcode" },
                  { value: "missing_price", label: "Missing price" },
                ]}
                className="w-full"
              />
              <DesktopFilterSelect
                id="catalogue-desktop-sort"
                label="Sort"
                name="sort"
                value={sort}
                options={[
                  { value: "name", label: "Name (A–Z)" },
                  { value: "sku", label: "SKU" },
                  { value: "price_desc", label: "Price (high → low)" },
                  { value: "price_asc", label: "Price (low → high)" },
                  ...(canReadStock
                    ? [
                        { value: "stock_desc", label: "Stock (high → low)" },
                        { value: "stock_asc", label: "Stock (low → high)" },
                      ]
                    : []),
                ]}
                className="w-full"
              />
            </div>
          </details>
          <button type="submit" className={primaryButtonClass}>
            Apply
          </button>
          {hasFilters ? (
            <Link href={resetHref} className={secondaryLinkClass}>
              Clear
            </Link>
          ) : null}
        </form>
        {desktopChips.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {desktopChips.map((chip) => (
              <Link
                key={chip.key}
                href={chip.href}
                aria-label={`Remove ${chip.label} filter`}
                className="border-border bg-surface text-muted-foreground hover:bg-surface-muted hover:text-foreground inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors"
              >
                <span className="truncate">{chip.label}</span>
                <X className="size-3 shrink-0" aria-hidden />
              </Link>
            ))}
          </div>
        ) : null}
      </div>

      <Panel>
        <PanelHeader
          title="Products"
          description={
            skus.total === 0
              ? "No products match these filters."
              : `Showing ${skus.from}–${skus.to} of ${skus.total}`
          }
          actions={
            <details className="relative hidden lg:block">
              <summary
                className={`${secondaryLinkClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
              >
                Export
              </summary>
              <div className="border-border bg-surface shadow-raised absolute right-0 z-30 mt-1 min-w-36 rounded-lg border p-1">
                <a
                  href={`/api/v1/catalogue/export?format=csv${exportSuffix}`}
                  className="hover:bg-surface-muted block rounded px-2.5 py-1.5 text-[12.5px]"
                >
                  Export CSV
                </a>
                <a
                  href={`/api/v1/catalogue/export?format=xlsx${exportSuffix}`}
                  className="hover:bg-surface-muted block rounded px-2.5 py-1.5 text-[12.5px]"
                >
                  Export XLSX
                </a>
              </div>
            </details>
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
        {stockSummary.truncated ? (
          <p className="text-muted-foreground border-border hidden border-t px-4 py-2 text-[11px] lg:block">
            Stock totals cover the first 5,000 balance rows.
          </p>
        ) : null}
      </Panel>
    </div>
  );
}
