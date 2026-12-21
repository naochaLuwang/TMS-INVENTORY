import { describe, expect, it } from "vitest";
import { locationSchema } from "@/modules/locations/schemas";
import {
  batchSchema,
  importRowSchema,
  productSchema,
  variantSchema,
} from "@/modules/catalog/schemas";
import {
  adjustmentSchema,
  adjustmentTransitionSchema,
  conversionSchema,
  conversionTransitionSchema,
  countApproveSchema,
  countCancelSchema,
  countSaveSchema,
  openingSchema,
  transferSchema,
} from "@/modules/inventory/schemas";
import { notificationReadSchema } from "@/modules/notifications/schemas";
import { reorderRuleSchema } from "@/modules/replenishment/schemas";
import { fromDbError } from "@/lib/errors/app-error";

const productId = "99999999-9999-4999-8999-999999999999";

describe("locationSchema", () => {
  it("accepts a valid location", () => {
    const result = locationSchema.safeParse({
      code: "MAIN-WH",
      name: "Main Warehouse",
      type: "warehouse",
    });
    expect(result.success).toBe(true);
  });

  it("rejects a lowercase code", () => {
    const result = locationSchema.safeParse({
      code: "main-wh",
      name: "Main Warehouse",
      type: "warehouse",
    });
    expect(result.success).toBe(false);
  });
});

describe("productSchema", () => {
  it("parses checkbox values from form data", () => {
    const result = productSchema.safeParse({
      name: "Lipstick",
      trackBatches: "on",
      trackExpiry: "on",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.trackBatches).toBe(true);
      expect(result.data.trackExpiry).toBe(true);
    }
  });

  it("requires a product name", () => {
    const result = productSchema.safeParse({ name: "" });
    expect(result.success).toBe(false);
  });

  it("accepts a blank or two-decimal preset discount and rejects invalid values", () => {
    expect(
      productSchema.safeParse({
        name: "Lipstick",
        presetDiscountPercent: "",
      }).success,
    ).toBe(true);
    const parsed = productSchema.safeParse({
      name: "Lipstick",
      presetDiscountPercent: "12.5",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.presetDiscountPercent).toBe(12.5);
    expect(
      productSchema.safeParse({
        name: "Lipstick",
        presetDiscountPercent: "100.01",
      }).success,
    ).toBe(false);
    expect(
      productSchema.safeParse({
        name: "Lipstick",
        presetDiscountPercent: "1.234",
      }).success,
    ).toBe(false);
  });
});

describe("variantSchema", () => {
  it("accepts a variant with a batch and expiry", () => {
    const result = variantSchema.safeParse({
      productId,
      name: "Ruby",
      sku: "LIP-RUBY",
      batchNo: "B1",
      expiryDate: "2027-01-31",
    });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid SKU", () => {
    const result = variantSchema.safeParse({
      productId,
      name: "Ruby",
      sku: "lip ruby",
    });
    expect(result.success).toBe(false);
  });
});

describe("batchSchema", () => {
  it("accepts an optional batch selling price and rejects a bad expiry", () => {
    const base = {
      variantId: productId,
      productId,
      batchNo: "B1",
    };
    const priced = batchSchema.safeParse({ ...base, sellingPrice: "425.50" });
    expect(priced.success).toBe(true);
    if (priced.success) expect(priced.data.sellingPrice).toBe(425.5);
    expect(
      batchSchema.safeParse({ ...base, expiryDate: "31-01-2027" }).success,
    ).toBe(false);
  });
});

describe("importRowSchema", () => {
  it("parses spreadsheet booleans and a valid row", () => {
    const result = importRowSchema.safeParse({
      productName: "Lipstick",
      sku: "LIP-RUBY",
      variantName: "Ruby",
      trackBatches: "yes",
      trackExpiry: "true",
      batchNo: "B1",
      expiryDate: "2027-01-31",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.trackBatches).toBe(true);
      expect(result.data.trackExpiry).toBe(true);
    }
  });

  it("requires a batch when the row tracks batches", () => {
    const result = importRowSchema.safeParse({
      productName: "Lipstick",
      sku: "LIP-RUBY",
      variantName: "Ruby",
      trackBatches: "yes",
    });
    expect(result.success).toBe(false);
  });

  it("treats empty tracking cells as false", () => {
    const result = importRowSchema.safeParse({
      productName: "Lipstick",
      sku: "LIP-RUBY",
      variantName: "Ruby",
      trackBatches: "",
      trackExpiry: "",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.trackBatches).toBe(false);
    }
  });
});

describe("notificationReadSchema", () => {
  it("rejects a non-uuid notification id", () => {
    expect(notificationReadSchema.safeParse({ id: "nope" }).success).toBe(
      false,
    );
  });

  it("accepts a uuid", () => {
    expect(
      notificationReadSchema.safeParse({
        id: "55555555-5555-4555-8555-555555555555",
      }).success,
    ).toBe(true);
  });
});

describe("stock schemas", () => {
  const ids = {
    locationId: "22222222-2222-4222-8222-222222222222",
    variantId: "55555555-5555-4555-8555-555555555555",
  };

  it("rejects zero opening quantity", () => {
    const result = openingSchema.safeParse({ ...ids, qty: 0 });
    expect(result.success).toBe(false);
  });

  it("rejects a zero adjustment", () => {
    const result = adjustmentSchema.safeParse({
      ...ids,
      qtyDelta: 0,
      reason: "Count correction",
    });
    expect(result.success).toBe(false);
  });

  it("accepts a negative adjustment", () => {
    const result = adjustmentSchema.safeParse({
      ...ids,
      qtyDelta: -2,
      reason: "Damaged units",
    });
    expect(result.success).toBe(true);
  });

  it("accepts a transfer between two locations", () => {
    const result = transferSchema.safeParse({
      sourceLocationId: ids.locationId,
      destinationLocationId: "77777777-7777-4777-8777-777777777777",
      variantId: ids.variantId,
      qty: 2,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a transfer to the same location", () => {
    const result = transferSchema.safeParse({
      sourceLocationId: ids.locationId,
      destinationLocationId: ids.locationId,
      variantId: ids.variantId,
      qty: 2,
    });
    expect(result.success).toBe(false);
  });

  it("requires a reason to reject an adjustment", () => {
    const result = adjustmentTransitionSchema.safeParse({
      id: ids.variantId,
      action: "reject",
    });
    expect(result.success).toBe(false);
  });

  it("allows approval without a reason", () => {
    const result = adjustmentTransitionSchema.safeParse({
      id: ids.variantId,
      action: "approve",
    });
    expect(result.success).toBe(true);
  });

  it("accepts a conversion to a non-sellable classification", () => {
    const result = conversionSchema.safeParse({
      ...ids,
      toClassification: "tester",
      qty: 1,
      reason: "Display tester",
    });
    expect(result.success).toBe(true);
  });

  it("rejects converting back to sellable", () => {
    const result = conversionSchema.safeParse({
      ...ids,
      toClassification: "sellable",
      qty: 1,
      reason: "Not a conversion",
    });
    expect(result.success).toBe(false);
  });

  it("requires a reason to reject a conversion", () => {
    const result = conversionTransitionSchema.safeParse({
      id: ids.variantId,
      action: "reject",
    });
    expect(result.success).toBe(false);
  });

  it("parses count line quantities from form strings", () => {
    const result = countSaveSchema.safeParse({
      id: ids.variantId,
      items: [{ id: ids.locationId, countedQty: "4" }],
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.items[0].countedQty).toBe(4);
  });

  it("rejects a negative counted quantity", () => {
    const result = countSaveSchema.safeParse({
      id: ids.variantId,
      items: [{ id: ids.locationId, countedQty: -1 }],
    });
    expect(result.success).toBe(false);
  });

  it("treats an unchecked acknowledgement as false", () => {
    const result = countApproveSchema.safeParse({ id: ids.variantId });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.acknowledge).toBe(false);
  });

  it("requires a reason to cancel a count", () => {
    const result = countCancelSchema.safeParse({ id: ids.variantId });
    expect(result.success).toBe(false);
  });
});

describe("reorderRuleSchema", () => {
  const ids = {
    locationId: "22222222-2222-4222-8222-222222222222",
    variantId: "55555555-5555-4555-8555-555555555555",
  };

  it("coerces form strings and the checkbox", () => {
    const result = reorderRuleSchema.safeParse({
      ...ids,
      reorderPoint: "5",
      targetQty: "10",
      isActive: "on",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.reorderPoint).toBe(5);
      expect(result.data.isActive).toBe(true);
    }
  });

  it("treats a missing checkbox as inactive", () => {
    const result = reorderRuleSchema.safeParse({
      ...ids,
      reorderPoint: "0",
      targetQty: "5",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.isActive).toBe(false);
  });

  it("requires the target to exceed the reorder point", () => {
    const result = reorderRuleSchema.safeParse({
      ...ids,
      reorderPoint: "10",
      targetQty: "10",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a negative reorder point", () => {
    const result = reorderRuleSchema.safeParse({
      ...ids,
      reorderPoint: "-1",
      targetQty: "5",
    });
    expect(result.success).toBe(false);
  });
});

describe("fromDbError", () => {
  it("maps a stock error code", () => {
    const error = fromDbError({ message: "INSUFFICIENT_STOCK" });
    expect(error.code).toBe("INSUFFICIENT_STOCK");
    expect(error.message).toBe("Not enough stock available.");
  });

  it("keeps validation detail", () => {
    const error = fromDbError({
      message: "VALIDATION_FAILED: batch required",
    });
    expect(error.code).toBe("VALIDATION_FAILED");
    expect(error.message).toBe("batch required");
  });

  it("maps unique violations", () => {
    const error = fromDbError({ message: "duplicate key", code: "23505" });
    expect(error.code).toBe("CONFLICT");
  });
});
