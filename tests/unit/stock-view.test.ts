import { describe, expect, it } from "vitest";
import {
  groupByProduct,
  pageOf,
  rowMatches,
  searchTerm,
  summariseVariantStock,
  type StockRow,
} from "@/lib/stock-view";

function row(overrides: Partial<StockRow> = {}): StockRow {
  return {
    variantId: "variant-1",
    sku: "SKU-1",
    productName: "Rose Lipstick",
    variantName: "Rose Lipstick",
    locationCode: "WH1",
    locationName: "Main warehouse",
    classification: "sellable",
    onHand: 10,
    reserved: 0,
    avgUnitCost: 100,
    batchNo: null,
    expiryDate: null,
    ...overrides,
  };
}

describe("groupByProduct", () => {
  it("collapses one product's rows across locations and batches", () => {
    const groups = groupByProduct([
      row({ locationCode: "WH1", onHand: 10, reserved: 2 }),
      row({ locationCode: "WH1", batchNo: "B1", onHand: 5 }),
      row({ locationCode: "BR2", onHand: 3 }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].onHand).toBe(18);
    expect(groups[0].reserved).toBe(2);
    expect(groups[0].available).toBe(16);
    expect(groups[0].value).toBe(1800);
    expect(groups[0].locations).toEqual([
      { code: "WH1", name: "Main warehouse", onHand: 15 },
      { code: "BR2", name: "Main warehouse", onHand: 3 },
    ]);
  });

  it("keeps the earliest expiry that still has stock", () => {
    const groups = groupByProduct([
      row({ expiryDate: "2027-06-01", onHand: 4 }),
      row({ expiryDate: "2027-01-15", onHand: 2 }),
      row({ expiryDate: "2026-12-01", onHand: 0 }),
    ]);

    expect(groups[0].earliestExpiry).toBe("2027-01-15");
  });

  it("sorts the most valuable product first", () => {
    const groups = groupByProduct([
      row({ variantId: "a", sku: "A", onHand: 1, avgUnitCost: 10 }),
      row({ variantId: "b", sku: "B", onHand: 1, avgUnitCost: 900 }),
    ]);

    expect(groups.map((group) => group.sku)).toEqual(["B", "A"]);
  });
});

describe("summariseVariantStock", () => {
  it("totals available stock and excludes expired, damaged and transit rows", () => {
    const summary = summariseVariantStock(
      [
        row({ locationCode: "WH1", onHand: 10, reserved: 2 }),
        row({
          locationCode: "WH1",
          onHand: 5,
          reserved: 1,
          expiryDate: "2026-12-01",
        }),
        row({
          locationCode: "BR2",
          onHand: 4,
          reserved: 1,
          expiryDate: "2027-01-15",
        }),
        row({ locationCode: "BR3", classification: "damaged", onHand: 7 }),
        row({ locationCode: "IN-TRANSIT", onHand: 6 }),
      ],
      "2026-12-08",
    );

    expect(summary).toEqual({
      available: 11,
      onHand: 14,
      reserved: 3,
      inTransit: 6,
      locationCount: 2,
    });
  });

  it("includes batches expiring on the business date", () => {
    const summary = summariseVariantStock(
      [row({ onHand: 3, reserved: 1, expiryDate: "2026-12-08" })],
      "2026-12-08",
    );

    expect(summary.available).toBe(2);
  });

  it("returns zeroes without balances", () => {
    expect(summariseVariantStock([], "2026-12-08")).toEqual({
      available: 0,
      onHand: 0,
      reserved: 0,
      inTransit: 0,
      locationCount: 0,
    });
  });
});

describe("rowMatches", () => {
  it("matches SKU, product and variant name case-insensitively", () => {
    expect(rowMatches(row(), searchTerm("sku-1"))).toBe(true);
    expect(rowMatches(row(), searchTerm("lipstick"))).toBe(true);
    expect(rowMatches(row(), searchTerm("   "))).toBe(true);
    expect(rowMatches(row(), searchTerm("foundation"))).toBe(false);
  });
});

describe("pageOf", () => {
  const items = Array.from({ length: 60 }, (_, index) => index);

  it("reports the first and last row on the page", () => {
    const page = pageOf(items, 2, 25);

    expect(page.page).toBe(2);
    expect(page.pageCount).toBe(3);
    expect(page.from).toBe(26);
    expect(page.to).toBe(50);
    expect(page.items[0]).toBe(25);
  });

  it("clamps a page past the end and a page below one", () => {
    expect(pageOf(items, 9, 25).page).toBe(3);
    expect(pageOf(items, 0, 25).page).toBe(1);
    expect(pageOf(items, -4, 25).page).toBe(1);
  });

  it("handles an empty list", () => {
    const page = pageOf([], 3, 25);

    expect(page.pageCount).toBe(1);
    expect(page.total).toBe(0);
    expect(page.from).toBe(0);
    expect(page.to).toBe(0);
  });
});
