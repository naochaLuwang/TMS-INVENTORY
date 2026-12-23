import { describe, expect, it } from "vitest";
import {
  evaluateBestPromo,
  evaluatePromoDiscount,
  type PosPromoRule,
} from "@/modules/pos/promos";

function makeRule(overrides: Partial<PosPromoRule>): PosPromoRule {
  return {
    id: "promo-1",
    name: "Test Promo",
    promoType: "bogo",
    buyQty: 2,
    getQty: 1,
    getDiscountPct: 100,
    minBillTotal: 0,
    discountValue: 0,
    targetBrand: null,
    targetCategory: null,
    locationId: null,
    startsAt: null,
    endsAt: null,
    isActive: true,
    ...overrides,
  };
}

describe("POS auto-promos engine", () => {
  it("evaluates Buy 2 Get 1 Free on cheapest matching unit", () => {
    const rule = makeRule({
      promoType: "bogo",
      buyQty: 2,
      getQty: 1,
      getDiscountPct: 100,
      targetCategory: "Lipsticks",
    });
    const discount = evaluatePromoDiscount(rule, [
      { qty: 2, unitPrice: 500, discount: 0, categoryName: "Lipsticks" },
      { qty: 1, unitPrice: 300, discount: 0, categoryName: "Lipsticks" },
      { qty: 1, unitPrice: 900, discount: 0, categoryName: "Serums" },
    ]);
    expect(discount).toBe(300);
  });

  it("evaluates threshold amount and percent promos", () => {
    const amtRule = makeRule({
      id: "amt",
      name: "Spend 1999 Get 200",
      promoType: "threshold_amount",
      minBillTotal: 1999,
      discountValue: 200,
    });
    const pctRule = makeRule({
      id: "pct",
      name: "15% Off 2000+",
      promoType: "threshold_percent",
      minBillTotal: 2000,
      discountValue: 15,
    });
    const lines = [{ qty: 2, unitPrice: 1000, discount: 0 }];
    expect(evaluatePromoDiscount(amtRule, lines)).toBe(200);
    expect(evaluatePromoDiscount(pctRule, lines)).toBe(300);
  });

  it("picks single best promo without stacking", () => {
    const rules = [
      makeRule({
        id: "brand",
        name: "Maybelline 10%",
        promoType: "brand_percent",
        discountValue: 10,
        targetBrand: "Maybelline",
      }),
      makeRule({
        id: "threshold",
        name: "Flat 250 Off",
        promoType: "threshold_amount",
        minBillTotal: 1000,
        discountValue: 250,
      }),
    ];
    const best = evaluateBestPromo(rules, [
      { qty: 2, unitPrice: 600, discount: 0, brandName: "Maybelline" },
    ]);
    expect(best?.promoId).toBe("threshold");
    expect(best?.discountAmount).toBe(250);
  });
});
