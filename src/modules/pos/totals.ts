export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export type PricedLine = {
  qty: number;
  unitPrice: number;
  discount: number;
  gstRate: number;
};

export type BillDiscountInput = {
  type: "none" | "amount" | "percent";
  value: number;
};

export type LineTotals = {
  gross: number;
  net: number;
  taxable: number;
  gst: number;
};

/** Mirrors the GST-inclusive line maths in public.complete_sale. */
export function lineTotals(line: PricedLine): LineTotals {
  const gross = round2(line.qty * line.unitPrice);
  const net = round2(gross - line.discount);
  const taxable =
    line.gstRate > 0 ? round2(net / (1 + line.gstRate / 100)) : net;
  const gst = line.gstRate > 0 ? round2(net - taxable) : 0;
  return { gross, net, taxable, gst };
}

export type CartTotals = {
  subtotalBeforeBillDiscount: number;
  billDiscountAmount: number;
  extraChargeAmount: number;
  taxable: number;
  gst: number;
  discount: number;
  total: number;
  lineBillShares: number[];
  billDiscountInvalid: boolean;
};

/**
 * Mirrors public.complete_sale:
 * - Prorates bill-level discount across positive-net lines so GST & returns
 *   stay exact to the paisa (last eligible line absorbs rounding residue).
 * - Adds flat non-GST extra charge directly onto grand total.
 */
export function cartTotals(
  lines: PricedLine[],
  options?: {
    billDiscount?: BillDiscountInput;
    extraCharge?: number;
  },
): CartTotals {
  const baseNets = lines.map((line) =>
    round2(round2(line.qty * line.unitPrice) - line.discount),
  );
  const subtotalBeforeBillDiscount = round2(
    baseNets.reduce((sum, net) => sum + net, 0),
  );

  const discType = options?.billDiscount?.type ?? "none";
  const discVal = round2(Math.max(0, options?.billDiscount?.value ?? 0));
  let billDiscountAmount = 0;
  let billDiscountInvalid = false;

  if (discType === "amount") {
    if (discVal > subtotalBeforeBillDiscount + 0.001) {
      billDiscountInvalid = true;
      billDiscountAmount = subtotalBeforeBillDiscount;
    } else {
      billDiscountAmount = discVal;
    }
  } else if (discType === "percent") {
    if (discVal > 100) {
      billDiscountInvalid = true;
      billDiscountAmount = subtotalBeforeBillDiscount;
    } else {
      billDiscountAmount = round2((subtotalBeforeBillDiscount * discVal) / 100);
    }
  }

  const eligibleIndices = baseNets
    .map((net, index) => (net > 0 ? index : -1))
    .filter((index) => index >= 0);

  const lineBillShares = lines.map(() => 0);
  if (billDiscountAmount > 0 && subtotalBeforeBillDiscount > 0) {
    let remaining = billDiscountAmount;
    eligibleIndices.forEach((lineIndex, pos) => {
      const baseNet = baseNets[lineIndex];
      const isLast = pos === eligibleIndices.length - 1;
      const share = isLast
        ? Math.min(baseNet, remaining)
        : Math.min(
            baseNet,
            remaining,
            round2((billDiscountAmount * baseNet) / subtotalBeforeBillDiscount),
          );
      lineBillShares[lineIndex] = round2(share);
      remaining = round2(remaining - share);
    });
  }

  let taxable = 0;
  let gst = 0;
  let discount = 0;
  let linesNetTotal = 0;

  lines.forEach((line, index) => {
    const share = lineBillShares[index] ?? 0;
    const totalLineDiscount = round2(line.discount + share);
    const computed = lineTotals({ ...line, discount: totalLineDiscount });
    taxable = round2(taxable + computed.taxable);
    gst = round2(gst + computed.gst);
    discount = round2(discount + totalLineDiscount);
    linesNetTotal = round2(linesNetTotal + computed.net);
  });

  const extraChargeAmount = round2(Math.max(0, options?.extraCharge ?? 0));
  const total = round2(linesNetTotal + extraChargeAmount);

  return {
    subtotalBeforeBillDiscount,
    billDiscountAmount,
    extraChargeAmount,
    taxable,
    gst,
    discount,
    total,
    lineBillShares,
    billDiscountInvalid,
  };
}

export type TenderTotals = {
  amounts: number[];
  paid: number;
  due: number;
  overpaid: boolean;
};

/**
 * A blank single tender means the full total. Explicit amounts are kept as
 * entered; zero rows are treated as unpaid and dropped from the payload.
 */
export function tenderTotals(
  tenders: { amount: string }[],
  total: number,
): TenderTotals {
  const amounts = tenders.map((tender, index) => {
    const raw = tender.amount.trim();
    if (raw === "") return tenders.length === 1 && index === 0 ? total : 0;
    return round2(Number(raw) || 0);
  });
  const paid = round2(amounts.reduce((sum, amount) => sum + amount, 0));
  return {
    amounts,
    paid,
    due: round2(Math.max(0, total - paid)),
    overpaid: paid - total > 0.001,
  };
}

export function presetDiscountAmount(
  qty: number,
  unitPrice: number,
  percent: number | null | undefined,
): number {
  if (!percent || percent <= 0 || qty <= 0 || unitPrice <= 0) return 0;
  return round2((round2(qty * unitPrice) * percent) / 100);
}

export function resolvePresetDiscountPercent(
  values: (number | string | null | undefined)[],
): number {
  for (const value of values) {
    if (value === null || value === undefined || value === "") continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function defaultPrice(prices: {
  variantSelling?: number | null;
  productSelling?: number | null;
  variantMrp?: number | null;
  productMrp?: number | null;
}): number | null {
  const price =
    prices.variantSelling ??
    prices.productSelling ??
    prices.variantMrp ??
    prices.productMrp ??
    null;
  return price === null ? null : round2(price);
}
