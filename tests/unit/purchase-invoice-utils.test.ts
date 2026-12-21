import { describe, expect, it } from "vitest";
import type { VariantOption } from "@/modules/procurement/server";
import {
  computeInvoiceTotals,
  parseInvoicePaste,
  validateInvoiceDraft,
  variantDisplayLabel,
  type InvoiceHeaderDraft,
  type InvoiceLineDraft,
} from "@/modules/procurement/invoice-utils";

const serum: VariantOption = {
  id: "11111111-1111-4111-8111-111111111111",
  sku: "MUS-001",
  name: "Vitamin C Serum",
  productName: "Vitamin C Serum",
  trackBatches: true,
  trackExpiry: true,
  defaultCost: 200,
  barcodes: ["0890123456789"],
};

const lipTint: VariantOption = {
  id: "22222222-2222-4222-8222-222222222222",
  sku: "MUS-002",
  name: "Rosewood",
  productName: "Velvet Lip Tint",
  trackBatches: false,
  trackExpiry: false,
  defaultCost: 100,
  barcodes: ["8909876543210"],
};

const variantMap = new Map([
  [serum.id, serum],
  [lipTint.id, lipTint],
]);

function makeHeader(
  overrides: Partial<InvoiceHeaderDraft> = {},
): InvoiceHeaderDraft {
  return {
    supplierId: "33333333-3333-4333-8333-333333333333",
    locationId: "44444444-4444-4444-8444-444444444444",
    receiptDate: "2026-12-20",
    supplierInvoiceNo: "INV-2026-01",
    supplierInvoiceDate: "2026-12-20",
    landedCostMethod: "by_value",
    freightCost: "0",
    dutyCost: "0",
    otherCharges: "0",
    notes: "",
    ...overrides,
  };
}

function makeLine(overrides: Partial<InvoiceLineDraft> = {}): InvoiceLineDraft {
  return {
    key: "line-1",
    variantId: serum.id,
    qty: "10",
    damagedQty: "0",
    unitCost: "200",
    batchNo: "B-100",
    expiryDate: "2028-01-31",
    manufacturedOn: "",
    ...overrides,
  };
}

describe("variantDisplayLabel", () => {
  it("deduplicates matching product and variant names", () => {
    expect(variantDisplayLabel(serum)).toBe("MUS-001 · Vitamin C Serum");
  });

  it("keeps distinct variant names", () => {
    expect(variantDisplayLabel(lipTint)).toBe(
      "MUS-002 · Velvet Lip Tint · Rosewood",
    );
  });
});

describe("computeInvoiceTotals", () => {
  it("allocates landed charges by value across accepted units only", () => {
    const lines = [
      makeLine({
        key: "l1",
        variantId: serum.id,
        qty: "5",
        damagedQty: "1",
        unitCost: "200",
      }), // accepted value = 800
      makeLine({
        key: "l2",
        variantId: lipTint.id,
        qty: "2",
        damagedQty: "0",
        unitCost: "100",
      }), // accepted value = 200
    ];

    const totals = computeInvoiceTotals(
      lines,
      {
        freightCost: "100",
        dutyCost: "0",
        otherCharges: "0",
        landedCostMethod: "by_value",
      },
      variantMap,
    );

    expect(totals.totalQty).toBe(7);
    expect(totals.totalAccepted).toBe(6);
    expect(totals.totalDamaged).toBe(1);
    expect(totals.subtotal).toBe(1200);
    expect(totals.landedCharges).toBe(100);
    expect(totals.grandTotal).toBe(1300);
    // 800 / 1000 * 100 = 80 -> 200 + 80/4 = 220
    expect(totals.byLine.l1.landedShare).toBe(80);
    expect(totals.byLine.l1.landedUnitCost).toBe(220);
    // 200 / 1000 * 100 = 20 -> 100 + 20/2 = 110
    expect(totals.byLine.l2.landedShare).toBe(20);
    expect(totals.byLine.l2.landedUnitCost).toBe(110);
  });

  it("allocates landed charges by quantity and flags >15% cost variance", () => {
    const lines = [
      makeLine({
        key: "l1",
        variantId: serum.id,
        qty: "3",
        unitCost: "250",
      }), // +25% variance vs default 200
      makeLine({
        key: "l2",
        variantId: lipTint.id,
        qty: "1",
        unitCost: "100",
      }),
    ];

    const totals = computeInvoiceTotals(
      lines,
      {
        freightCost: "40",
        dutyCost: "0",
        otherCharges: "0",
        landedCostMethod: "by_qty",
      },
      variantMap,
    );

    expect(totals.byLine.l1.landedShare).toBe(30);
    expect(totals.byLine.l1.landedUnitCost).toBe(260);
    expect(totals.byLine.l1.hasCostVariance).toBe(true);
    expect(totals.byLine.l1.costVariancePct).toBe(25);
    expect(totals.byLine.l2.landedShare).toBe(10);
    expect(totals.byLine.l2.hasCostVariance).toBe(false);
  });
});

describe("validateInvoiceDraft", () => {
  it("accepts a valid tracked invoice", () => {
    const result = validateInvoiceDraft(makeHeader(), [makeLine()], variantMap);
    expect(result.isValid).toBe(true);
    expect(result.summary).toEqual([]);
  });

  it("flags invalid qty, damaged > qty, and missing batch/expiry", () => {
    const result = validateInvoiceDraft(
      makeHeader({ supplierInvoiceNo: "" }),
      [
        makeLine({
          key: "l1",
          qty: "2.5",
          damagedQty: "3",
          unitCost: "abc",
          batchNo: "",
          expiryDate: "",
        }),
      ],
      variantMap,
    );

    expect(result.isValid).toBe(false);
    expect(result.headerErrors.supplierInvoiceNo).toBeTruthy();
    expect(result.lineErrors.l1.qty).toBeTruthy();
    expect(result.lineErrors.l1.unitCost).toBeTruthy();
    expect(result.lineErrors.l1.batchNo).toBeTruthy();
    expect(result.lineErrors.l1.expiryDate).toBeTruthy();
  });

  it("rejects empty lines when no product is selected", () => {
    const result = validateInvoiceDraft(
      makeHeader(),
      [makeLine({ variantId: "" })],
      variantMap,
    );
    expect(result.isValid).toBe(false);
    expect(result.summary).toContain("Add at least one product line.");
  });
});

describe("parseInvoicePaste", () => {
  it("parses TSV with headers, leading-zero barcodes, and DD/MM/YYYY expiry", () => {
    const text = [
      "Barcode\tQty\tCost\tBatch\tExpiry",
      "0890123456789\t12\t₹195.50\tLOT-9\t31/12/2028",
      "MUS-002\t6\t\t\t",
    ].join("\n");

    const parsed = parseInvoicePaste(text, [serum, lipTint]);
    expect(parsed.issues).toEqual([]);
    expect(parsed.matched).toHaveLength(2);
    expect(parsed.matched[0]).toMatchObject({
      variant: serum,
      qty: 12,
      unitCost: 195.5,
      batchNo: "LOT-9",
      expiryDate: "2028-12-31",
    });
    expect(parsed.matched[1]).toMatchObject({
      variant: lipTint,
      qty: 6,
      unitCost: 100,
    });
  });

  it("reports unmatched SKUs and invalid rows without dropping good rows", () => {
    const text = [
      "UNKNOWN-1\t5\t100",
      "MUS-002\t-2\t100",
      "MUS-002\t4\t99.25\t\t2027-06-30",
    ].join("\n");

    const parsed = parseInvoicePaste(text, [serum, lipTint]);
    expect(parsed.matched).toHaveLength(1);
    expect(parsed.issues).toHaveLength(2);
    expect(parsed.issues[0].reason).toContain("UNKNOWN-1");
    expect(parsed.issues[1].reason).toContain("Invalid quantity");
  });
});
