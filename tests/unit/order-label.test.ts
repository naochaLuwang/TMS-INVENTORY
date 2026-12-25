import { describe, expect, it } from "vitest";
import {
  MAX_LABELS_PER_JOB,
  buildOrderLabelModel,
  parseLabelIds,
  type LabelOrder,
} from "@/modules/integrations/order-label";

const ID = "a1b2c3d4-1111-4222-8333-444455556666";

function makeOrder(overrides: Partial<LabelOrder> = {}): LabelOrder {
  return {
    id: ID,
    paymentStatus: "pending",
    paymentMethod: "cod",
    total: 1200,
    orderType: "delivery",
    createdAt: "2026-12-20T10:00:00+05:30",
    editBalanceDue: 0,
    customerName: "Meera",
    customerPhone: "9876543210",
    address: {
      name: "Meera Devi",
      phone: "9876543210",
      street: "12 MG Road",
      city: "Imphal",
      state: "Manipur",
      pincode: "795001",
    },
    ...overrides,
  };
}

describe("parseLabelIds", () => {
  it("returns nothing for missing input", () => {
    expect(parseLabelIds(null)).toEqual([]);
    expect(parseLabelIds(undefined)).toEqual([]);
    expect(parseLabelIds("")).toEqual([]);
    expect(parseLabelIds("  , ,")).toEqual([]);
  });

  it("keeps valid ids in request order and drops duplicates", () => {
    const second = "bbbbbbbb-2222-4333-8444-555566667777";
    expect(parseLabelIds(`${ID}, ${second}, ${ID}`)).toEqual([ID, second]);
  });

  it("rejects anything that is not a plain id", () => {
    const junk = [
      "../secret",
      "abc", // too short
      "has space",
      `x'; DROP TABLE orders;--`,
      `${ID}" OR 1=1`,
    ];
    expect(parseLabelIds(junk.join(","))).toEqual([]);
  });

  it("caps the job at MAX_LABELS_PER_JOB", () => {
    const ids = Array.from(
      { length: MAX_LABELS_PER_JOB + 20 },
      (_, i) => `${i.toString().padStart(8, "0")}-0000-4000-8000-000000000000`,
    );
    expect(parseLabelIds(ids.join(","))).toHaveLength(MAX_LABELS_PER_JOB);
  });
});

describe("buildOrderLabelModel", () => {
  it("uses an 8-char uppercase ref for the barcode", () => {
    const model = buildOrderLabelModel(makeOrder());
    expect(model.ref).toBe("A1B2C3D4");
    expect(model.barcodeValue).toBe("A1B2C3D4");
  });

  it("collects nothing for a paid order", () => {
    const model = buildOrderLabelModel(
      makeOrder({ paymentStatus: "paid", paymentMethod: "card" }),
    );
    expect(model.prepaid).toBe(true);
    expect(model.collectAmount).toBe(0);
    expect(model.paymentNote).toBe("Nothing to collect");
  });

  it("collects the order total for an unpaid COD order", () => {
    const model = buildOrderLabelModel(makeOrder());
    expect(model.prepaid).toBe(false);
    expect(model.collectAmount).toBe(1200);
    expect(model.paymentNote).toBe("Cash on Delivery");
  });

  it("collects the outstanding balance when one exists", () => {
    const model = buildOrderLabelModel(
      makeOrder({
        paymentStatus: "pending",
        paymentMethod: "upi",
        total: 1000,
        editBalanceDue: 400,
      }),
    );
    expect(model.collectAmount).toBe(400);
    expect(model.paymentNote).toBe("upi");
  });

  it("never collects from a refunded order", () => {
    const model = buildOrderLabelModel(
      makeOrder({ paymentStatus: "refunded", editBalanceDue: 400 }),
    );
    expect(model.prepaid).toBe(true);
    expect(model.collectAmount).toBe(0);
    expect(model.paymentNote).toBe("Refunded");
  });

  it("falls back from the address to the order customer", () => {
    const model = buildOrderLabelModel(
      makeOrder({
        customerName: "Fallback Name",
        address: {
          name: null,
          phone: null,
          street: null,
          city: null,
          state: null,
          pincode: null,
        },
      }),
    );
    expect(model.customerName).toBe("Fallback Name");
    expect(model.phone).toBe("9876543210");
    expect(model.addressLines).toEqual(["No address saved"]);
  });

  it("joins city and state into one line", () => {
    const model = buildOrderLabelModel(makeOrder());
    expect(model.addressLines).toEqual([
      "12 MG Road",
      "Imphal, Manipur",
      "795001",
    ]);
  });

  it("builds the QR to the full-id track URL when a website base exists", () => {
    const model = buildOrderLabelModel(
      makeOrder(),
      "https://themakeupstore.in/",
    );
    expect(model.qrValue).toBe(`https://themakeupstore.in/track/${ID}`);
    expect(model.websiteHost).toBe("themakeupstore.in");
  });

  it("falls back to the raw id without a website base", () => {
    const model = buildOrderLabelModel(makeOrder(), null);
    expect(model.qrValue).toBe(ID);
    expect(model.websiteHost).toBe("");
  });

  it("labels pickup orders distinctly", () => {
    const model = buildOrderLabelModel(makeOrder({ orderType: "pickup" }));
    expect(model.typeLabel).toBe("PICKUP");
  });
});
