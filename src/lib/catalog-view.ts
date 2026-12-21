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
};

export function filterCatalogRows(
  rows: CatalogRow[],
  filters: CatalogFilters,
): CatalogRow[] {
  const term = (filters.term ?? "").trim().toLowerCase();

  return rows.filter((row) => {
    if (term && !catalogRowMatches(row, term)) return false;
    if (filters.brand && row.brandName !== filters.brand) return false;
    if (filters.category && row.categoryName !== filters.category) return false;
    if (filters.status && row.status !== filters.status) return false;
    if (filters.tracking === "batches" && !row.trackBatches) return false;
    if (filters.tracking === "expiry" && !row.trackExpiry) return false;
    return true;
  });
}

/** Sorts the list by product name, then SKU, for stable reading. */
export function sortCatalogRows(rows: CatalogRow[]): CatalogRow[] {
  return [...rows].sort(
    (a, b) =>
      a.productName.localeCompare(b.productName) || a.sku.localeCompare(b.sku),
  );
}
