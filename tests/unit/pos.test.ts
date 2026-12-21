import { describe, expect, it } from "vitest";
import {
  cartTotals,
  defaultPrice,
  lineTotals,
  presetDiscountAmount,
  resolvePresetDiscountPercent,
  tenderTotals,
} from "@/modules/pos/totals";
import {
  completeSaleSchema,
  customerSearchSchema,
  stationPasscodeSchema,
} from "@/modules/pos/schemas";

describe("POS preset discounts", () => {
  it("computes a rounded percentage of the line gross", () => {
    expect(presetDiscountAmount(3, 99.99, 12.5)).toBe(37.5);
    expect(presetDiscountAmount(2, 100, 10)).toBe(20);
    expect(presetDiscountAmount(2, 100, 0)).toBe(0);
  });

  it("resolves variant -> product -> category -> brand and keeps explicit zero", () => {
    expect(resolvePresetDiscountPercent([null, undefined, 10, 20])).toBe(10);
    expect(resolvePresetDiscountPercent([null, 0, 10, 20])).toBe(0);
    expect(resolvePresetDiscountPercent([null, null, null, 15])).toBe(15);
    expect(resolvePresetDiscountPercent([null, null, null, null])).toBe(0);
  });

  it("stacks an automatic line preset with a bill discount", () => {
    expect(
      cartTotals([{ qty: 2, unitPrice: 100, discount: 20, gstRate: 0 }], {
        billDiscount: { type: "percent", value: 10 },
      }),
    ).toMatchObject({ discount: 38, billDiscountAmount: 18, total: 162 });
  });
});

describe("POS GST-inclusive totals", () => {
  it("splits a taxed line into taxable value and GST", () => {
    expect(
      lineTotals({ qty: 4, unitPrice: 450, discount: 0, gstRate: 18 }),
    ).toEqual({ gross: 1800, net: 1800, taxable: 1525.42, gst: 274.58 });
  });

  it("leaves zero-rated lines untaxed and applies discounts before tax", () => {
    expect(
      lineTotals({ qty: 2, unitPrice: 200, discount: 0, gstRate: 0 }),
    ).toEqual({ gross: 400, net: 400, taxable: 400, gst: 0 });
    expect(
      cartTotals([
        { qty: 1, unitPrice: 400, discount: 20, gstRate: 18 },
        { qty: 2, unitPrice: 200, discount: 0, gstRate: 0 },
      ]),
    ).toMatchObject({ taxable: 722.03, gst: 57.97, discount: 20, total: 780 });
  });
});

describe("POS payment totals", () => {
  it("treats a blank single tender as full payment", () => {
    expect(tenderTotals([{ amount: "" }], 500)).toEqual({
      amounts: [500],
      paid: 500,
      due: 0,
      overpaid: false,
    });
  });

  it("keeps partial and fully unpaid balances", () => {
    expect(tenderTotals([{ amount: "200" }], 500)).toMatchObject({
      paid: 200,
      due: 300,
      overpaid: false,
    });
    expect(tenderTotals([{ amount: "0" }], 500)).toMatchObject({
      paid: 0,
      due: 500,
      overpaid: false,
    });
  });

  it("flags overpayment but ignores blank split rows", () => {
    expect(
      tenderTotals([{ amount: "300" }, { amount: "" }], 500),
    ).toMatchObject({ paid: 300, due: 200, overpaid: false });
    expect(
      tenderTotals([{ amount: "400" }, { amount: "200" }], 500),
    ).toMatchObject({ paid: 600, due: 0, overpaid: true });
  });
});

describe("POS station passcode", () => {
  it("accepts exactly four digits", () => {
    expect(stationPasscodeSchema.safeParse("1234").success).toBe(true);
    expect(stationPasscodeSchema.safeParse("12345").success).toBe(false);
    expect(stationPasscodeSchema.safeParse("12a4").success).toBe(false);
  });
});

describe("defaultPrice", () => {
  it("falls back variant selling, product selling, then MRP", () => {
    expect(
      defaultPrice({
        variantSelling: null,
        productSelling: 450,
        variantMrp: 500,
        productMrp: 500,
      }),
    ).toBe(450);
    expect(
      defaultPrice({
        variantSelling: null,
        productSelling: null,
        variantMrp: null,
        productMrp: 200,
      }),
    ).toBe(200);
    expect(
      defaultPrice({
        variantSelling: null,
        productSelling: null,
        variantMrp: null,
        productMrp: null,
      }),
    ).toBeNull();
  });
});

describe("POS customer selection", () => {
  const sale = {
    locationId: "11111111-1111-4111-8111-111111111111",
    lines: [
      {
        variantId: "22222222-2222-4222-8222-222222222222",
        qty: 1,
      },
    ],
    tenders: [{ method: "cash", amount: 100 }],
  };

  it("treats an empty hidden customer id as walk-in", () => {
    const parsed = completeSaleSchema.safeParse({ ...sale, customerId: "" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.customerId).toBeUndefined();
  });

  it("accepts an unpaid sale with no tenders", () => {
    const parsed = completeSaleSchema.safeParse({ ...sale, tenders: [] });
    expect(parsed.success).toBe(true);
  });

  it("keeps a selected existing customer id", () => {
    const customerId = "33333333-3333-4333-8333-333333333333";
    const parsed = completeSaleSchema.safeParse({ ...sale, customerId });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.customerId).toBe(customerId);
  });

  it("accepts an optional batch id and drops a blank one", () => {
    const batchId = "44444444-4444-4444-8444-444444444444";
    const selected = completeSaleSchema.safeParse({
      ...sale,
      lines: [{ ...sale.lines[0], batchId }],
    });
    expect(selected.success).toBe(true);
    if (selected.success) {
      expect(selected.data.lines[0].batchId).toBe(batchId);
    }
    const blank = completeSaleSchema.safeParse({
      ...sale,
      lines: [{ ...sale.lines[0], batchId: "" }],
    });
    expect(blank.success).toBe(true);
    if (blank.success) expect(blank.data.lines[0].batchId).toBeUndefined();
  });

  it("trims and caps the customer search query", () => {
    const parsed = customerSearchSchema.safeParse({
      locationId: sale.locationId,
      query: "  Asha  ",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.query).toBe("Asha");
  });

  it("validates bill discount percent cap and accepts extra charge", () => {
    const overPct = completeSaleSchema.safeParse({
      ...sale,
      billDiscountType: "percent",
      billDiscountValue: 110,
    });
    expect(overPct.success).toBe(false);

    const valid = completeSaleSchema.safeParse({
      ...sale,
      billDiscountType: "percent",
      billDiscountValue: 10,
      extraChargeAmount: 25,
      extraChargeLabel: "Carry bag",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.extraChargeAmount).toBe(25);
      expect(valid.data.extraChargeLabel).toBe("Carry bag");
    }
  });
});

describe("cartTotals bill discount & extra charge", () => {
  it("prorates flat bill discount across lines to the exact paisa and adds non-GST extra charge", () => {
    const totals = cartTotals(
      [
        { qty: 1, unitPrice: 100, discount: 0, gstRate: 18 },
        { qty: 1, unitPrice: 100, discount: 0, gstRate: 18 },
        { qty: 1, unitPrice: 100, discount: 0, gstRate: 18 },
      ],
      { billDiscount: { type: "amount", value: 10 }, extraCharge: 20 },
    );

    expect(totals.subtotalBeforeBillDiscount).toBe(300);
    expect(totals.billDiscountAmount).toBe(10);
    expect(totals.lineBillShares).toEqual([3.33, 3.33, 3.34]);
    expect(totals.discount).toBe(10);
    expect(totals.extraChargeAmount).toBe(20);
    // 290 net across GST-inclusive lines + 20 non-GST charge = 310
    expect(totals.total).toBe(310);
    expect(totals.taxable + totals.gst).toBeCloseTo(290, 2);
    expect(totals.billDiscountInvalid).toBe(false);
  });

  it("computes percent bill discount and flags invalid discount > subtotal", () => {
    const ok = cartTotals(
      [{ qty: 2, unitPrice: 250, discount: 50, gstRate: 12 }],
      { billDiscount: { type: "percent", value: 10 }, extraCharge: 0 },
    );
    // base net = 500 - 50 = 450; 10% = 45 -> net = 405
    expect(ok.billDiscountAmount).toBe(45);
    expect(ok.discount).toBe(95);
    expect(ok.total).toBe(405);
    expect(ok.billDiscountInvalid).toBe(false);

    const tooHigh = cartTotals(
      [{ qty: 1, unitPrice: 100, discount: 0, gstRate: 18 }],
      { billDiscount: { type: "amount", value: 150 } },
    );
    expect(tooHigh.billDiscountInvalid).toBe(true);
  });
});
