/**
 * Pure helpers behind the catalogue screen. The page reads product rows once,
 * then filters and sorts them here so the behaviour is testable without a
 * database and the page stays a Server Component.
 */

export const CATALOG_PAGE_SIZE = 25;

export type CatalogRow = {
  id: string;
  productId: string;
  sku: string;
  name: string;
  shade: string | null;
  size: string | null;
  mrp: number | null;
  defaultCost?: number | null;
  sellingPrice?: number | null;
  status: string;
  productName: string;
  productStatus: string;
  brandName: string;
  categoryName: string;
  trackBatches: boolean;
  trackExpiry: boolean;
  barcodes: string[];
  batchCount: number;
  earliestExpiry: string | null;
};

export type CatalogStockMap = Map<string, { onHand: number; reserved: number }>;

export type CatalogSort =
  "name" | "sku" | "price_desc" | "price_asc" | "stock_desc" | "stock_asc";

export function effectiveCatalogPrice(
  row: Pick<CatalogRow, "sellingPrice" | "mrp">,
): number | null {
  return row.sellingPrice ?? row.mrp ?? null;
}

/** Matches SKU, product, variant name, shade, size or any barcode. */
export function catalogRowMatches(row: CatalogRow, term: string): boolean {
  if (!term) return true;
  return (
    row.sku.toLowerCase().includes(term) ||
    row.productName.toLowerCase().includes(term) ||
    row.name.toLowerCase().includes(term) ||
    (row.shade ?? "").toLowerCase().includes(term) ||
    (row.size ?? "").toLowerCase().includes(term) ||
    row.barcodes.some((barcode) => barcode.toLowerCase().includes(term))
  );
}

export type CatalogFilters = {
  term?: string;
  brand?: string;
  category?: string;
  status?: string;
  tracking?: string;
  stock?: "" | "in_stock" | "out_of_stock";
  hygiene?: "" | "missing_barcode" | "missing_price";
};

export function filterCatalogRows(
  rows: CatalogRow[],
  filters: CatalogFilters,
  stockByVariant?: CatalogStockMap,
): CatalogRow[] {
  const term = (filters.term ?? "").trim().toLowerCase();

  return rows.filter((row) => {
    if (term && !catalogRowMatches(row, term)) return false;
    if (filters.brand && row.brandName !== filters.brand) return false;
    if (filters.category && row.categoryName !== filters.category) return false;
    if (filters.status && row.status !== filters.status) return false;
    if (filters.tracking === "batches" && !row.trackBatches) return false;
    if (filters.tracking === "expiry" && !row.trackExpiry) return false;
    if (filters.hygiene === "missing_barcode" && row.barcodes.length > 0) {
      return false;
    }
    if (
      filters.hygiene === "missing_price" &&
      effectiveCatalogPrice(row) !== null
    ) {
      return false;
    }
    if (filters.stock && stockByVariant) {
      const onHand = stockByVariant.get(row.id)?.onHand ?? 0;
      if (filters.stock === "in_stock" && onHand <= 0) return false;
      if (filters.stock === "out_of_stock" && onHand > 0) return false;
    }
    return true;
  });
}

/** Sorts the list by the selected field, falling back to name then SKU. */
export function sortCatalogRows(
  rows: CatalogRow[],
  sort: CatalogSort = "name",
  stockByVariant?: CatalogStockMap,
): CatalogRow[] {
  const byName = (a: CatalogRow, b: CatalogRow) =>
    a.productName.localeCompare(b.productName) || a.sku.localeCompare(b.sku);

  return [...rows].sort((a, b) => {
    if (sort === "sku") {
      return a.sku.localeCompare(b.sku);
    }
    if (sort === "price_desc" || sort === "price_asc") {
      const pa = effectiveCatalogPrice(a);
      const pb = effectiveCatalogPrice(b);
      if (pa === null && pb === null) return byName(a, b);
      if (pa === null) return 1;
      if (pb === null) return -1;
      const diff = sort === "price_desc" ? pb - pa : pa - pb;
      return diff !== 0 ? diff : byName(a, b);
    }
    if ((sort === "stock_desc" || sort === "stock_asc") && stockByVariant) {
      const sa = stockByVariant.get(a.id)?.onHand ?? 0;
      const sb = stockByVariant.get(b.id)?.onHand ?? 0;
      const diff = sort === "stock_desc" ? sb - sa : sa - sb;
      return diff !== 0 ? diff : byName(a, b);
    }
    return byName(a, b);
  });
}
