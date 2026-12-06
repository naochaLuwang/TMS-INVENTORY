import { describe, expect, it } from "vitest";
import { locationSchema } from "@/modules/locations/schemas";
import {
  importRowSchema,
  productSchema,
  variantSchema,
} from "@/modules/catalog/schemas";
import {
  adjustmentSchema,
  openingSchema,
  transferSchema,
} from "@/modules/inventory/schemas";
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
