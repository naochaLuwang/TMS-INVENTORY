import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  aggregateGstSummary,
  aggregateItemSales,
  aggregateSalesByDay,
  aggregateStockValuation,
  aggregateTenderMix,
  movementExportRows,
  returnChannelLabel,
  returnVoidExportRows,
  summariseStockValuation,
  type ValuationSourceRow,
} from "@/modules/reporting/report-rows";
import { toCsv, toXlsx } from "@/modules/reporting/export";
import { appendWindowParams, resolveReportWindow } from "@/lib/date-range";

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
    expect(row.referenceNo).toBe("GRN-1");
  });
});

describe("aggregateSalesByDay", () => {
  it("groups completed sales and returns by IST day and excludes voids from totals", () => {
    const result = aggregateSalesByDay(
      [
        {
          // 2026-12-20 00:30 IST
          createdAt: "2026-12-19T19:00:00Z",
          status: "completed",
          discountTotal: 50,
          taxableTotal: 847.46,
          gstTotal: 152.54,
          grandTotal: 1000,
          dueTotal: 200,
        },
        {
          createdAt: "2026-12-20T05:00:00Z",
          status: "voided",
          discountTotal: 0,
          taxableTotal: 500,
          gstTotal: 90,
          grandTotal: 590,
          dueTotal: 0,
        },
        {
          createdAt: "2026-12-20T10:00:00Z",
          status: "completed",
          discountTotal: 0,
          taxableTotal: 423.73,
          gstTotal: 76.27,
          grandTotal: 500,
          dueTotal: 0,
        },
      ],
      [
        {
          createdAt: "2026-12-20T12:00:00Z",
          refundTotal: 300,
        },
      ],
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      day: "2026-12-20",
      bills: 2,
      voidedBills: 1,
      discountTotal: 50,
      taxableTotal: 1271.19,
      gstTotal: 228.81,
      grossSales: 1500,
      refundTotal: 300,
      netSales: 1200,
      dueTotal: 200,
    });
    expect(result.totals.avgBill).toBe(750);
  });
});

describe("aggregateItemSales", () => {
  it("sums lines by variant, computes ex-GST margin, and sorts by revenue desc", () => {
    const result = aggregateItemSales([
      {
        variantId: "v1",
        sku: "MUS-001",
        productName: "Lip Tint",
        variantName: "Lip Tint",
        qty: 2,
        discountAmount: 20,
        taxableValue: 500,
        gstAmount: 90,
        lineTotal: 590,
        costAmount: 300,
      },
      {
        variantId: "v1",
        sku: "MUS-001",
        productName: "Lip Tint",
        variantName: "Lip Tint",
        qty: 1,
        discountAmount: 0,
        taxableValue: 250,
        gstAmount: 45,
        lineTotal: 295,
        costAmount: 150,
      },
      {
        variantId: "v2",
        sku: "MUS-002",
        productName: "Serum",
        variantName: "Serum",
        qty: 1,
        discountAmount: 0,
        taxableValue: 1000,
        gstAmount: 180,
        lineTotal: 1180,
        costAmount: 600,
      },
    ]);

    expect(result.rows.map((r) => r.sku)).toEqual(["MUS-002", "MUS-001"]);
    expect(result.rows[0]).toMatchObject({
      qty: 1,
      revenue: 1180,
      costAmount: 600,
      margin: 400,
      marginPct: 40,
    });
    expect(result.rows[1]).toMatchObject({
      qty: 3,
      discountAmount: 20,
      revenue: 885,
      costAmount: 450,
      margin: 300,
      marginPct: 40,
    });
    expect(result.totals).toEqual({
      skus: 2,
      qty: 4,
      discountAmount: 20,
      taxableValue: 1750,
      gstAmount: 315,
      revenue: 2065,
      costAmount: 1050,
      margin: 700,
    });
  });
});

describe("aggregateGstSummary", () => {
  it("groups by GST rate and HSN and splits CGST/SGST evenly with rounding safety", () => {
    const result = aggregateGstSummary([
      {
        gstRate: 18,
        hsnCode: "3304",
        qty: 2,
        taxableValue: 100,
        gstAmount: 18.01,
        lineTotal: 118.01,
      },
      {
        gstRate: 5,
        hsnCode: null,
        qty: 1,
        taxableValue: 200,
        gstAmount: 10,
        lineTotal: 210,
      },
    ]);

    expect(result.rows.map((r) => `${r.gstRate}:${r.hsnCode}`)).toEqual([
      "5:—",
      "18:3304",
    ]);
    // 18.01 splits 9.01 + 9.00 so CGST + SGST == total GST exactly.
    expect(result.rows[1].cgst).toBe(9.01);
    expect(result.rows[1].sgst).toBe(9);
    expect(result.rows[1].cgst + result.rows[1].sgst).toBeCloseTo(18.01, 2);
    expect(result.totals.gstAmount).toBe(28.01);
    expect(result.totals.grossValue).toBe(328.01);
  });
});

describe("aggregateTenderMix", () => {
  it("nets refunds against collections and tracks share and due balance", () => {
    const result = aggregateTenderMix(
      [
        { method: "upi", amount: 600 },
        { method: "cash", amount: 400 },
        { method: "upi", amount: 200 },
      ],
      [{ method: "cash", amount: 100 }],
      250,
    );

    expect(result.rows.map((r) => r.label)).toEqual(["UPI", "Cash"]);
    expect(result.rows[0]).toMatchObject({
      paymentCount: 2,
      collected: 800,
      refunded: 0,
      net: 800,
      sharePct: 66.67,
    });
    expect(result.rows[1]).toMatchObject({
      paymentCount: 1,
      collected: 400,
      refunded: 100,
      net: 300,
      sharePct: 33.33,
    });
    expect(result.totals).toEqual({
      collected: 1200,
      refunded: 100,
      net: 1100,
      dueTotal: 250,
    });
  });
});

describe("returnVoidExportRows", () => {
  it("labels refund channels with amounts and leaves voids blank", () => {
    const [row, voidRow] = returnVoidExportRows([
      {
        id: "ret-1",
        kind: "return",
        docNo: "RET-1",
        saleId: "sale-1",
        saleNo: "INV-1",
        locationName: "Main",
        actorName: "Asha",
        reason: "damaged",
        amount: 150,
        channels: [
          { method: "cash", amount: 100 },
          { method: "mwallet", amount: 50 },
        ],
        occurredAt: "2026-12-20T10:00:00Z",
      },
      {
        id: "void-1",
        kind: "void",
        docNo: "INV-2",
        saleId: "sale-2",
        saleNo: "INV-2",
        locationName: "Main",
        actorName: "Asha",
        reason: "mistake",
        amount: 200,
        channels: [],
        occurredAt: "2026-12-20T11:00:00Z",
      },
    ]);

    expect(row.channels).toBe("Cash 100.00 + MWallet 50.00");
    expect(voidRow.channels).toBe("—");
    expect(returnChannelLabel("mcoins")).toBe("MCoins");
  });
});

describe("resolveReportWindow", () => {
  const now = new Date("2026-12-20T12:00:00Z");

  it("uses preset ranges when custom dates are not provided", () => {
    const win = resolveReportWindow({ range: "7d", now });
    expect(win.mode).toBe("preset");
    expect(win.rangeKey).toBe("7d");
    expect(win.startDay).toBe("2026-12-14");
    expect(win.endDay).toBe("2026-12-20");
    expect(win.reversed).toBe(false);
    expect(appendWindowParams(new URLSearchParams(), win).toString()).toBe(
      "range=7d",
    );
  });

  it("swaps reversed custom ranges and formats IST boundaries", () => {
    const win = resolveReportWindow({
      range: "custom",
      from: "2026-12-15",
      to: "2026-12-10",
      now,
    });
    expect(win.mode).toBe("custom");
    expect(win.reversed).toBe(true);
    expect(win.startDay).toBe("2026-12-10");
    expect(win.endDay).toBe("2026-12-15");
    expect(win.days).toBe(6);
    expect(win.fromIso).toBe("2026-12-10T00:00:00+05:30");
    expect(win.toIso).toBe("2026-12-16T00:00:00+05:30");
    expect(appendWindowParams(new URLSearchParams(), win).toString()).toBe(
      "from=2026-12-10&to=2026-12-15",
    );
  });

  it("ignores invalid calendar dates and falls back to default 30d preset", () => {
    const win = resolveReportWindow({
      range: "custom",
      from: "2026-02-31",
      to: "bad-date",
      now,
    });
    expect(win.mode).toBe("preset");
    expect(win.rangeKey).toBe("30d");
  });
});
