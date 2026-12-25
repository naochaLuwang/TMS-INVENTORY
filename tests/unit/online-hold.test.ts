import { describe, expect, it } from "vitest";
import {
  commitOnlineHoldSchema,
  consumeOnlineHoldSchema,
  releaseOnlineHoldSchema,
  reserveOnlineHoldSchema,
  verifyIntegrationSecret,
} from "@/modules/integrations/online-hold-contract";

describe("online hold integration contract", () => {
  it("accepts a website reserve payload with variant ids", () => {
    const parsed = reserveOnlineHoldSchema.safeParse({
      externalOrderId: "order-123",
      lines: [
        { externalVariantId: "variant-1", qty: 2 },
        { barcode: "8901234567890", qty: 1 },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects lines without an identifier, zero qty, or unknown fields", () => {
    expect(
      reserveOnlineHoldSchema.safeParse({
        externalOrderId: "order-123",
        lines: [{ qty: 1 }],
      }).success,
    ).toBe(false);
    expect(
      reserveOnlineHoldSchema.safeParse({
        externalOrderId: "order-123",
        lines: [{ externalVariantId: "v1", qty: 0 }],
      }).success,
    ).toBe(false);
    expect(commitOnlineHoldSchema.safeParse({}).success).toBe(false);
    expect(
      releaseOnlineHoldSchema.safeParse({ externalOrderId: "" }).success,
    ).toBe(false);
    expect(
      consumeOnlineHoldSchema.safeParse({
        externalOrderId: "order-123",
        reason: "dispatch",
      }).success,
    ).toBe(true);
  });

  it("caps reserve lines and ttl", () => {
    const lines = Array.from({ length: 101 }, (_, i) => ({
      externalVariantId: `v-${i}`,
      qty: 1,
    }));
    expect(
      reserveOnlineHoldSchema.safeParse({
        externalOrderId: "order-123",
        lines,
      }).success,
    ).toBe(false);
    expect(
      reserveOnlineHoldSchema.safeParse({
        externalOrderId: "order-123",
        ttlMinutes: 241,
        lines: [{ externalVariantId: "v", qty: 1 }],
      }).success,
    ).toBe(false);
  });

  it("compares integration secrets in constant time and rejects missing values", () => {
    expect(verifyIntegrationSecret("secret", "secret")).toBe(true);
    expect(verifyIntegrationSecret("secret", "other")).toBe(false);
    expect(verifyIntegrationSecret("secret", undefined)).toBe(false);
    expect(verifyIntegrationSecret(null, "secret")).toBe(false);
  });
});
