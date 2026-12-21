import { describe, expect, it } from "vitest";
import {
  goodsReceiptLineSchema,
  goodsReceiptSchema,
  purchaseInvoiceLineSchema,
  purchaseInvoiceSchema,
  purchaseOrderSchema,
  purchaseReturnSchema,
  requisitionSchema,
  supplierSchema,
} from "@/modules/procurement/schemas";
import { fromDbError } from "@/lib/errors/app-error";

const ids = {
  locationId: "22222222-2222-4222-8222-222222222222",
  supplierId: "33333333-3333-4333-8333-333333333333",
  variantId: "55555555-5555-4555-8555-555555555555",
  poId: "66666666-6666-4666-8666-666666666666",
  poItemId: "77777777-7777-4777-8777-777777777777",
};

describe("supplierSchema", () => {
  it("accepts a valid supplier", () => {
    const result = supplierSchema.safeParse({
      code: "SUP-001",
      name: "Acme Beauty",
      email: "orders@acme.test",
      leadTimeDays: 7,
    });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid email", () => {
    const result = supplierSchema.safeParse({
      code: "SUP-001",
      name: "Acme",
      email: "not-an-email",
    });
    expect(result.success).toBe(false);
  });
});

describe("purchaseOrderSchema", () => {
  it("accepts an order with one line", () => {
    const result = purchaseOrderSchema.safeParse({
      supplierId: ids.supplierId,
      locationId: ids.locationId,
      lines: [{ variantId: ids.variantId, orderedQty: 10, unitCost: 100.5 }],
    });
    expect(result.success).toBe(true);
  });

  it("rejects an order with no lines", () => {
    const result = purchaseOrderSchema.safeParse({
      supplierId: ids.supplierId,
      locationId: ids.locationId,
      lines: [],
    });
    expect(result.success).toBe(false);
  });
});

describe("goodsReceiptLineSchema", () => {
  it("accepts a balanced receipt line", () => {
    const result = goodsReceiptLineSchema.safeParse({
      poItemId: ids.poItemId,
      variantId: ids.variantId,
      qty: 10,
      acceptedQty: 8,
      damagedQty: 1,
      rejectedQty: 1,
      unitCost: 100,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a line whose split does not equal the received qty", () => {
    const result = goodsReceiptLineSchema.safeParse({
      poItemId: ids.poItemId,
      variantId: ids.variantId,
      qty: 10,
      acceptedQty: 8,
      damagedQty: 1,
      rejectedQty: 0,
      unitCost: 100,
    });
    expect(result.success).toBe(false);
  });
});

describe("goodsReceiptSchema", () => {
  it("defaults landed cost method to by value", () => {
    const result = goodsReceiptSchema.safeParse({
      poId: ids.poId,
      lines: [
        {
          poItemId: ids.poItemId,
          variantId: ids.variantId,
          qty: 1,
          acceptedQty: 1,
          damagedQty: 0,
          rejectedQty: 0,
          unitCost: 50,
        },
      ],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.landedCostMethod).toBe("by_value");
    }
  });
});

describe("purchaseInvoiceSchema", () => {
  it("accepts a direct invoice with required supplier invoice fields", () => {
    const result = purchaseInvoiceSchema.safeParse({
      supplierId: ids.supplierId,
      locationId: ids.locationId,
      supplierInvoiceNo: "INV-001",
      supplierInvoiceDate: "2026-12-20",
      lines: [
        {
          variantId: ids.variantId,
          qty: 5,
          damagedQty: 1,
          unitCost: 50,
          batchNo: "B1",
          expiryDate: "2027-12-20",
        },
      ],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.landedCostMethod).toBe("by_value");
      expect(result.data.supplierInvoiceNo).toBe("INV-001");
    }
  });

  it("rejects a missing supplier invoice number", () => {
    const result = purchaseInvoiceSchema.safeParse({
      supplierId: ids.supplierId,
      locationId: ids.locationId,
      supplierInvoiceNo: " ",
      supplierInvoiceDate: "2026-12-20",
      lines: [{ variantId: ids.variantId, qty: 1, unitCost: 10 }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a missing supplier invoice date", () => {
    const result = purchaseInvoiceSchema.safeParse({
      supplierId: ids.supplierId,
      locationId: ids.locationId,
      supplierInvoiceNo: "INV-002",
      lines: [{ variantId: ids.variantId, qty: 1, unitCost: 10 }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects damaged quantity above received quantity", () => {
    const result = purchaseInvoiceLineSchema.safeParse({
      variantId: ids.variantId,
      qty: 2,
      damagedQty: 3,
      unitCost: 10,
    });
    expect(result.success).toBe(false);
  });
});

describe("purchaseReturnSchema", () => {
  it("requires a reason", () => {
    const result = purchaseReturnSchema.safeParse({
      grnId: ids.poId,
      reason: "",
      lines: [{ grnItemId: ids.poItemId, returnQty: 1 }],
    });
    expect(result.success).toBe(false);
  });
});

describe("requisitionSchema", () => {
  it("accepts a requisition without a supplier", () => {
    const result = requisitionSchema.safeParse({
      locationId: ids.locationId,
      lines: [{ variantId: ids.variantId, qty: 5 }],
    });
    expect(result.success).toBe(true);
  });
});

describe("procurement fromDbError", () => {
  it("maps over-receipt to a conflict", () => {
    const error = fromDbError({
      message: "OVERRECEIPT: ordered 10 already received 8 receiving 5",
    });
    expect(error.code).toBe("CONFLICT");
    expect(error.message).toContain("already received");
  });

  it("maps over-return to a conflict", () => {
    const error = fromDbError({ message: "OVERRETURN: exceeds accepted" });
    expect(error.code).toBe("CONFLICT");
  });
});
