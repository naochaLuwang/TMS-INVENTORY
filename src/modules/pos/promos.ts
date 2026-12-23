import { round2 } from "./totals";

export type PromoType =
  | "bogo"
  | "threshold_amount"
  | "threshold_percent"
  | "brand_percent"
  | "category_percent";

export type PosPromoRule = {
  id: string;
  name: string;
  promoType: PromoType;
  buyQty: number;
  getQty: number;
  getDiscountPct: number;
  minBillTotal: number;
  discountValue: number;
  targetBrand: string | null;
  targetCategory: string | null;
  locationId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
};

export type PromoCartLine = {
  qty: number;
  unitPrice: number;
  discount: number;
  brandName?: string | null;
  categoryName?: string | null;
};

export type AppliedPromoMatch = {
  promoId: string;
  promoName: string;
  promoType: PromoType;
  discountAmount: number;
};

function matchesFilter(
  line: PromoCartLine,
  targetBrand: string | null,
  targetCategory: string | null,
): boolean {
  if (targetBrand) {
    const lineBrand = (line.brandName ?? "").trim().toLowerCase();
    if (lineBrand !== targetBrand.trim().toLowerCase()) return false;
  }
  if (targetCategory) {
    const lineCat = (line.categoryName ?? "").trim().toLowerCase();
    if (lineCat !== targetCategory.trim().toLowerCase()) return false;
  }
  return true;
}

export function evaluatePromoDiscount(
  rule: PosPromoRule,
  lines: PromoCartLine[],
  nowMs = Date.now(),
): number {
  if (!rule.isActive) return 0;
  if (rule.startsAt && nowMs < new Date(rule.startsAt).getTime()) return 0;
  if (rule.endsAt && nowMs > new Date(rule.endsAt).getTime()) return 0;

  const subtotal = round2(
    lines.reduce(
      (sum, l) => sum + Math.max(0, round2(l.qty * l.unitPrice - l.discount)),
      0,
    ),
  );
  if (subtotal <= 0) return 0;

  if (rule.promoType === "threshold_amount") {
    if (subtotal < rule.minBillTotal) return 0;
    return round2(Math.min(subtotal, rule.discountValue));
  }

  if (rule.promoType === "threshold_percent") {
    if (subtotal < rule.minBillTotal) return 0;
    return round2(
      Math.min(subtotal, (subtotal * Math.min(100, rule.discountValue)) / 100),
    );
  }

  if (
    rule.promoType === "brand_percent" ||
    rule.promoType === "category_percent"
  ) {
    const eligibleSubtotal = round2(
      lines
        .filter((l) => matchesFilter(l, rule.targetBrand, rule.targetCategory))
        .reduce(
          (sum, l) =>
            sum + Math.max(0, round2(l.qty * l.unitPrice - l.discount)),
          0,
        ),
    );
    if (eligibleSubtotal <= 0) return 0;
    return round2(
      Math.min(
        subtotal,
        (eligibleSubtotal * Math.min(100, rule.discountValue)) / 100,
      ),
    );
  }

  if (rule.promoType === "bogo") {
    // Expand matching units by effective unit price (ascending so cheapest units are discounted)
    const unitPrices: number[] = [];
    for (const l of lines) {
      if (!matchesFilter(l, rule.targetBrand, rule.targetCategory)) continue;
      if (l.qty <= 0) continue;
      const lineNet = Math.max(0, round2(l.qty * l.unitPrice - l.discount));
      const effectiveUnit = round2(lineNet / l.qty);
      if (effectiveUnit <= 0) continue;
      for (let i = 0; i < l.qty; i++) {
        unitPrices.push(effectiveUnit);
      }
    }
    const bundleSize = rule.buyQty + rule.getQty;
    if (bundleSize <= 0 || unitPrices.length < bundleSize) return 0;
    unitPrices.sort((a, b) => a - b);
    const freeUnitsCount =
      Math.floor(unitPrices.length / bundleSize) * rule.getQty;
    const pct = Math.min(100, Math.max(0, rule.getDiscountPct)) / 100;
    let discount = 0;
    for (let i = 0; i < freeUnitsCount; i++) {
      discount += unitPrices[i] * pct;
    }
    return round2(Math.min(subtotal, discount));
  }

  return 0;
}

/**
 * Evaluates all active promos and returns the single highest-discount promo.
 * Promos do not stack with each other or with manual coupons.
 */
export function evaluateBestPromo(
  rules: PosPromoRule[],
  lines: PromoCartLine[],
  nowMs = Date.now(),
): AppliedPromoMatch | null {
  let best: AppliedPromoMatch | null = null;
  for (const rule of rules) {
    const discountAmount = evaluatePromoDiscount(rule, lines, nowMs);
    if (discountAmount <= 0) continue;
    if (!best || discountAmount > best.discountAmount) {
      best = {
        promoId: rule.id,
        promoName: rule.name,
        promoType: rule.promoType,
        discountAmount,
      };
    }
  }
  return best;
}
