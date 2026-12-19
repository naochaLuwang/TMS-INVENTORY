import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  aggregateStockValuation,
  movementExportRows,
  summariseStockValuation,
  type ValuationSourceRow,
} from "@/modules/reporting/report-rows";
import { toCsv, toXlsx } from "@/modules/reporting/export";

function balance(
  overrides: Partial<ValuationSourceRow> = {},
): ValuationSourceRow {
  return {
    variantId: "11111111-1111-4111-8111-111111111111",
    locationId: "22222222-2222-4222-8222-222222222222",
    sku: "SKU-1",
    productName: "Lipstick",
    variantName: "Red",
    locationCode: "BR-1",
    locationName: "Branch One",
    classification: "sellable",
    onHand: 10,
    reserved: 2,
    avgUnitCost: 5,
    ...overrides,
  };
}

describe("aggregateStockValuation", () => {
  it("sums batches of the same variant and location into one row", () => {
    const rows = aggregateStockValuation([
      balance(),
      balance({ onHand: 4, reserved: 0, avgUnitCost: 7.5 }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      sellable: 14,
      reserved: 2,
      available: 12,
      nonSellable: 0,
      value: 80,
    });
    expect(rows[0].avgUnitCost).toBeCloseTo(80 / 14);
  });

  it("keeps non-sellable stock separate from sellable", () => {
    const rows = aggregateStockValuation([
      balance(),
      balance({
        classification: "tester",
        onHand: 2,
        reserved: 0,
        avgUnitCost: 5,
      }),
    ]);

    expect(rows[0]).toMatchObject({
      sellable: 10,
      available: 8,
      nonSellable: 2,
      value: 60,
    });
  });

  it("keeps locations apart and sorts by SKU then location code", () => {
    const rows = aggregateStockValuation([
      balance({
        sku: "SKU-2",
        variantId: "44444444-4444-4444-8444-444444444444",
      }),
      balance({
        sku: "SKU-1",
        locationCode: "WH-1",
        locationId: "33333333-3333-4333-8333-333333333333",
      }),
      balance({ sku: "SKU-1" }),
    ]);

    expect(rows.map((row) => `${row.sku}:${row.locationCode}`)).toEqual([
      "SKU-1:BR-1",
      "SKU-1:WH-1",
      "SKU-2:BR-1",
    ]);
  });

  it("rounds value to two decimals", () => {
    const rows = aggregateStockValuation([
      balance({ onHand: 3, reserved: 0, avgUnitCost: 0.3333 }),
    ]);

    expect(rows[0].value).toBe(1);
  });
});

describe("summariseStockValuation", () => {
  it("adds the rows and rounds the total value", () => {
    const rows = aggregateStockValuation([
      balance(),
      balance({ sku: "SKU-2", onHand: 1, reserved: 0, avgUnitCost: 0.005 }),
    ]);

    expect(summariseStockValuation(rows)).toEqual({
      sellable: 11,
      reserved: 2,
      available: 9,
      nonSellable: 0,
      value: 50.01,
    });
  });
});

describe("toCsv", () => {
  const columns = [
    { key: "sku", header: "SKU" },
    { key: "qty", header: "Qty" },
    { key: "note", header: "Note" },
  ];

  it("writes a header and CRLF-separated rows", () => {
    const csv = toCsv(columns, [
      { sku: "A-1", qty: 2, note: "ok" },
      { sku: "A-2", qty: -3, note: null },
    ]);

    expect(csv).toBe("SKU,Qty,Note\r\nA-1,2,ok\r\nA-2,-3,\r\n");
  });

  it("quotes commas, quotes and newlines", () => {
    const csv = toCsv(columns, [
      { sku: 'He said "hi", ok', qty: 1, note: "line1\nline2" },
    ]);

    expect(csv).toContain('"He said ""hi"", ok"');
    expect(csv).toContain('"line1\nline2"');
  });

  it("guards formula-like strings but leaves signed numbers alone", () => {
    const csv = toCsv(columns, [
      { sku: "=SUM(A1)", qty: -5, note: "-5" },
      { sku: "@cmd", qty: 0, note: "plain" },
    ]);

    expect(csv).toContain("'=SUM(A1),-5,'-5");
    expect(csv).toContain("'@cmd,0,plain");
  });
});

describe("toXlsx", () => {
  it("round-trips headers and typed cells", () => {
    const bytes = toXlsx(
      [
        { key: "sku", header: "SKU" },
        { key: "qty", header: "Qty" },
      ],
      [
        { sku: "A-1", qty: 2 },
        { sku: "A-2", qty: null },
      ],
      "Test",
    );

    const book = XLSX.read(bytes, { type: "array" });
    const sheet = book.Sheets[book.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet);

    expect(rows).toEqual([
      { SKU: "A-1", Qty: 2 },
      { SKU: "A-2", Qty: "" },
    ]);
  });
});

describe("movementExportRows", () => {
  it("labels the movement type and keeps signed quantity", () => {
    const [row] = movementExportRows([
      {
        createdAt: "2026-12-19T10:00:00Z",
        movementType: "purchase_receipt",
        sku: "SKU-1",
        variantName: "Red Lipstick",
        batchNo: "B-1",
        classification: "sellable",
        signedQty: 5,
        locationName: "Main Warehouse",
        sourceLocationName: "",
        destinationLocationName: "",
        referenceNo: "GRN-1",
        reason: null,
      },
    ]);

    expect(row.movementType).toBe("Purchase receipt");
    expect(row.sku).toBe("SKU-1");
    expect(row.signedQty).toBe(5);
    expect(String(row.createdAt).length).toBeGreaterThan(0);
  });
});
