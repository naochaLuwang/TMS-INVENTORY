import { describe, expect, it } from "vitest";
import {
  candidateQuerySchema,
  closeTransferSchema,
  createTransferSchema,
  receiveTransferSchema,
  requestTransferSchema,
  resolveDiscrepancySchema,
  transitionTransferSchema,
} from "@/modules/transfers/schemas";

const ids = {
  source: "11111111-1111-4111-8111-111111111111",
  destination: "22222222-2222-4222-8222-222222222222",
  variant: "33333333-3333-4333-8333-333333333333",
  batch: "44444444-4444-4444-8444-444444444444",
  item: "55555555-5555-4555-8555-555555555555",
};

describe("createTransferSchema", () => {
  it("accepts lines between two different locations", () => {
    const result = createTransferSchema.safeParse({
      sourceLocationId: ids.source,
      destinationLocationId: ids.destination,
      lines: [{ variantId: ids.variant, batchId: ids.batch, qty: 3 }],
    });
    expect(result.success).toBe(true);
  });

  it("rejects the same source and destination", () => {
    const result = createTransferSchema.safeParse({
      sourceLocationId: ids.source,
      destinationLocationId: ids.source,
      lines: [{ variantId: ids.variant, qty: 1 }],
    });
    expect(result.success).toBe(false);
  });

  it("requires at least one line", () => {
    const result = createTransferSchema.safeParse({
      sourceLocationId: ids.source,
      destinationLocationId: ids.destination,
      lines: [],
    });
    expect(result.success).toBe(false);
  });
});

describe("receiveTransferSchema", () => {
  it("coerces string quantities from the form", () => {
    const result = receiveTransferSchema.safeParse({
      transferId: ids.source,
      lines: [{ itemId: ids.item, receivedQty: "2", damagedQty: "1" }],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.lines[0].receivedQty).toBe(2);
      expect(result.data.lines[0].damagedQty).toBe(1);
    }
  });

  it("rejects fractional units", () => {
    const result = receiveTransferSchema.safeParse({
      transferId: ids.source,
      lines: [{ itemId: ids.item, receivedQty: "1.5", damagedQty: "0" }],
    });
    expect(result.success).toBe(false);
  });
});

describe("closeTransferSchema", () => {
  it("requires a reason", () => {
    const result = closeTransferSchema.safeParse({
      transferId: ids.source,
      reason: "x",
    });
    expect(result.success).toBe(false);
  });
});

describe("requestTransferSchema", () => {
  it("accepts variant quantities between different locations", () => {
    const result = requestTransferSchema.safeParse({
      sourceLocationId: ids.source,
      destinationLocationId: ids.destination,
      reason: "Branch top-up",
      lines: [{ variantId: ids.variant, qty: 4 }],
    });
    expect(result.success).toBe(true);
  });

  it("requires a reason and at least one line", () => {
    expect(
      requestTransferSchema.safeParse({
        sourceLocationId: ids.source,
        destinationLocationId: ids.destination,
        reason: "x",
        lines: [{ variantId: ids.variant, qty: 1 }],
      }).success,
    ).toBe(false);
    expect(
      requestTransferSchema.safeParse({
        sourceLocationId: ids.source,
        destinationLocationId: ids.destination,
        reason: "Need stock",
        lines: [],
      }).success,
    ).toBe(false);
  });

  it("rejects the same source and destination", () => {
    const result = requestTransferSchema.safeParse({
      sourceLocationId: ids.source,
      destinationLocationId: ids.source,
      reason: "Need stock",
      lines: [{ variantId: ids.variant, qty: 1 }],
    });
    expect(result.success).toBe(false);
  });
});

describe("transitionTransferSchema", () => {
  it("requires a reason to reject", () => {
    const missing = transitionTransferSchema.safeParse({
      id: ids.item,
      action: "reject",
    });
    expect(missing.success).toBe(false);

    const provided = transitionTransferSchema.safeParse({
      id: ids.item,
      action: "reject",
      reason: "Not needed",
    });
    expect(provided.success).toBe(true);
  });
});

describe("resolveDiscrepancySchema", () => {
  it("requires a resolution reason", () => {
    const result = resolveDiscrepancySchema.safeParse({
      discrepancyId: ids.item,
      transferId: ids.source,
      reason: "x",
    });
    expect(result.success).toBe(false);
  });
});

describe("candidateQuerySchema", () => {
  it("requires a valid destination and a positive page", () => {
    expect(
      candidateQuerySchema.safeParse({
        destinationLocationId: "nope",
      }).success,
    ).toBe(false);
    expect(
      candidateQuerySchema.safeParse({
        destinationLocationId: ids.destination,
        page: 0,
      }).success,
    ).toBe(false);
  });

  it("coerces the page and keeps an optional query", () => {
    const result = candidateQuerySchema.safeParse({
      destinationLocationId: ids.destination,
      query: "  serum ",
      page: "2",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.query).toBe("serum");
      expect(result.data.page).toBe(2);
    }
  });
});
