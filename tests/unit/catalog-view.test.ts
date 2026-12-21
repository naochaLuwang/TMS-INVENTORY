import { describe, expect, it } from "vitest";
import {
  catalogRowMatches,
  filterCatalogRows,
  sortCatalogRows,
  type CatalogRow,
} from "@/lib/catalog-view";

function row(overrides: Partial<CatalogRow> = {}): CatalogRow {
  return {
    id: "variant-1",
    productId: "product-1",
    sku: "TMS-LIP-01",
    name: "Velvet Matte Lipstick",
    shade: "Rosewood",
    size: "3.5 g",
    mrp: 499,
    status: "active",
    productName: "Velvet Matte Lipstick",
    productStatus: "active",
    brandName: "TMS",
    categoryName: "Lips",
    trackBatches: true,
    trackExpiry: true,
    barcodes: ["8901234567890"],
    batchCount: 2,
    earliestExpiry: "2027-01-31",
    ...overrides,
  };
}

describe("catalogRowMatches", () => {
  it("matches SKU, product, shade, size and barcode", () => {
    const item = row();
    expect(catalogRowMatches(item, "lip-01")).toBe(true);
    expect(catalogRowMatches(item, "velvet")).toBe(true);
    expect(catalogRowMatches(item, "rosewood")).toBe(true);
    expect(catalogRowMatches(item, "3.5")).toBe(true);
    expect(catalogRowMatches(item, "8901234567890")).toBe(true);
    expect(catalogRowMatches(item, "mascara")).toBe(false);
  });

  it("matches nothing when the term is empty", () => {
    expect(catalogRowMatches(row(), "")).toBe(true);
  });
});

describe("filterCatalogRows", () => {
  const rows = [
    row(),
    row({
      id: "variant-2",
      sku: "TMS-MAS-01",
      name: "Volume Mascara",
      shade: null,
      size: "10 ml",
      productId: "product-2",
      productName: "Volume Mascara",
      brandName: "Other",
      categoryName: "Eyes",
      trackBatches: false,
      trackExpiry: false,
      status: "archived",
      barcodes: ["8900000000002"],
    }),
  ];

  it("filters by brand, category and status", () => {
    expect(filterCatalogRows(rows, { brand: "TMS" })).toHaveLength(1);
    expect(filterCatalogRows(rows, { category: "Eyes" })).toHaveLength(1);
    expect(filterCatalogRows(rows, { status: "archived" })).toHaveLength(1);
    expect(filterCatalogRows(rows, { status: "active" })).toHaveLength(1);
  });

  it("filters by tracking", () => {
    expect(filterCatalogRows(rows, { tracking: "batches" })).toHaveLength(1);
    expect(filterCatalogRows(rows, { tracking: "expiry" })).toHaveLength(1);
    expect(filterCatalogRows(rows, { tracking: "batches" })[0].sku).toBe(
      "TMS-LIP-01",
    );
  });

  it("combines a search term with filters", () => {
    expect(
      filterCatalogRows(rows, { term: "8900000000002", status: "archived" }),
    ).toHaveLength(1);
    expect(
      filterCatalogRows(rows, { term: "8900000000002", status: "active" }),
    ).toHaveLength(0);
  });
});

describe("sortCatalogRows", () => {
  it("orders by product name then SKU", () => {
    const sorted = sortCatalogRows([
      row({ id: "b", sku: "Z-1", productName: "Beta" }),
      row({ id: "a", sku: "B-2", productName: "Alpha" }),
      row({ id: "c", sku: "A-1", productName: "Alpha" }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["c", "a", "b"]);
  });
});
