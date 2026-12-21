/**
 * Pure helpers behind the stock screen. The page reads balances once, then
 * filters, groups and slices them here so the behaviour is testable without a
 * database and the page stays a Server Component.
 */

export const STOCK_PAGE_SIZE = 25;

/** The balance fields grouping and search need; BalanceRow satisfies this. */
export type StockRow = {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  locationCode: string;
  locationName: string;
  classification: string;
  onHand: number;
  reserved: number;
  avgUnitCost: number;
  batchNo: string | null;
  expiryDate: string | null;
};

export function searchTerm(raw: string | null | undefined): string {
  return (raw ?? "").trim().toLowerCase();
}

/** Matches SKU, product name, variant name or batch number. */
export function rowMatches(row: StockRow, term: string): boolean {
  if (!term) return true;
  return (
    row.sku.toLowerCase().includes(term) ||
    row.productName.toLowerCase().includes(term) ||
    row.variantName.toLowerCase().includes(term) ||
    (row.batchNo ?? "").toLowerCase().includes(term)
  );
}

export type StockSort =
  "value" | "available_desc" | "available_asc" | "expiry" | "name";

export function sortStockProducts(
  rows: StockProductRow[],
  sort: StockSort = "value",
): StockProductRow[] {
  const byName = (a: StockProductRow, b: StockProductRow) =>
    a.productName.localeCompare(b.productName) || a.sku.localeCompare(b.sku);

  return [...rows].sort((a, b) => {
    if (sort === "name") return byName(a, b);
    if (sort === "available_desc") {
      return b.available - a.available || byName(a, b);
    }
    if (sort === "available_asc") {
      return a.available - b.available || byName(a, b);
    }
    if (sort === "expiry") {
      const diff = (a.earliestExpiry ?? "9999").localeCompare(
        b.earliestExpiry ?? "9999",
      );
      return diff !== 0 ? diff : byName(a, b);
    }
    return b.value - a.value || a.sku.localeCompare(b.sku);
  });
}

export type StockProductRow = {
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  onHand: number;
  reserved: number;
  available: number;
  value: number;
  earliestExpiry: string | null;
  locations: { code: string; name: string; onHand: number }[];
};

/**
 * One row per product variant, with the same variant's rows at several
 * locations collapsed and the earliest batch expiry kept. Sorted by value at
 * cost so the stock that matters most is first; the caller can search for the
 * rest.
 */
export function groupByProduct(rows: StockRow[]): StockProductRow[] {
  const groups = new Map<string, StockProductRow>();
  const locationIndex = new Map<string, Map<string, number>>();

  for (const row of rows) {
    let group = groups.get(row.variantId);
    let indexes = locationIndex.get(row.variantId);
    if (!group || !indexes) {
      group = {
        variantId: row.variantId,
        sku: row.sku,
        productName: row.productName,
        variantName: row.variantName,
        onHand: 0,
        reserved: 0,
        available: 0,
        value: 0,
        earliestExpiry: null,
        locations: [],
      };
      indexes = new Map<string, number>();
      groups.set(row.variantId, group);
      locationIndex.set(row.variantId, indexes);
    }

    group.onHand += row.onHand;
    group.reserved += row.reserved;
    group.value += row.onHand * row.avgUnitCost;

    if (
      row.expiryDate &&
      row.onHand > 0 &&
      (group.earliestExpiry === null || row.expiryDate < group.earliestExpiry)
    ) {
      group.earliestExpiry = row.expiryDate;
    }

    const index = indexes.get(row.locationCode);
    if (index === undefined) {
      indexes.set(row.locationCode, group.locations.length);
      group.locations.push({
        code: row.locationCode,
        name: row.locationName,
        onHand: row.onHand,
      });
    } else {
      group.locations[index].onHand += row.onHand;
    }
  }

  const list = [...groups.values()];
  for (const group of list) {
    group.available = group.onHand - group.reserved;
    group.locations.sort((a, b) => b.onHand - a.onHand);
  }

  return list.sort((a, b) => b.value - a.value || a.sku.localeCompare(b.sku));
}

export type VariantStockSummary = {
  available: number;
  onHand: number;
  reserved: number;
  inTransit: number;
  locationCount: number;
};

/** Available means unexpired sellable on hand minus reserved, outside transit. */
export function summariseVariantStock(
  rows: StockRow[],
  today: string,
): VariantStockSummary {
  const summary: VariantStockSummary = {
    available: 0,
    onHand: 0,
    reserved: 0,
    inTransit: 0,
    locationCount: 0,
  };
  const locations = new Set<string>();

  for (const row of rows) {
    if (row.classification !== "sellable") continue;
    if (row.locationCode === "IN-TRANSIT") {
      summary.inTransit += row.onHand;
      continue;
    }
    if (row.expiryDate && row.expiryDate < today) continue;

    summary.onHand += row.onHand;
    summary.reserved += row.reserved;
    summary.available += row.onHand - row.reserved;
    if (row.onHand > 0) locations.add(row.locationCode);
  }

  summary.locationCount = locations.size;
  return summary;
}

export type PageOf<T> = {
  items: T[];
  page: number;
  pageCount: number;
  total: number;
  /** 1-based index of the first row shown, 0 when the page is empty. */
  from: number;
  to: number;
};

/** Clamps an out-of-range page instead of showing an empty list. */
export function pageOf<T>(
  items: T[],
  page: number,
  pageSize = STOCK_PAGE_SIZE,
): PageOf<T> {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const requested = Number.isFinite(page) ? Math.trunc(page) : 1;
  const current = Math.min(Math.max(1, requested || 1), pageCount);
  const start = (current - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);

  return {
    items: slice,
    page: current,
    pageCount,
    total: items.length,
    from: slice.length === 0 ? 0 : start + 1,
    to: start + slice.length,
  };
}
