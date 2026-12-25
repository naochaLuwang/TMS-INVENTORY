export type PosDisplayItem = {
  name: string;
  sku: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
};

export type PosDisplayState = {
  locationId: string;
  locationName: string;
  stationName?: string | null;
  customerName?: string | null;
  status: "idle" | "cart" | "paid";
  items: PosDisplayItem[];
  subtotal: number;
  discountTotal: number;
  extraCharge: number;
  walletUsed: number;
  coinsUsed: number;
  verifiedWalletBalance?: number | null;
  verifiedCoinsBalance?: number | null;
  couponCode?: string | null;
  promoName?: string | null;
  isMember?: boolean;
  earnedCoins?: number;
  grandTotal: number;
  payableTotal: number;
  paymentModeLabel?: string | null;
  splitBreakdown?: { method: string; amount: number }[];
  showUpiQr?: boolean;
  upiAmount?: number;
  invoiceNo?: string | null;
  upiId?: string | null;
  upiPayeeName?: string | null;
  updatedAt: number;
};

export const POS_DISPLAY_BROADCAST = "tms:pos-display";

export function posDisplayChannelName(locationId: string) {
  return `pos-display:${locationId}`;
}

export function buildUpiUri(opts: {
  upiId: string;
  payeeName: string;
  amount: number;
  note?: string | null;
}): string {
  const params = new URLSearchParams({
    pa: opts.upiId.trim(),
    pn: opts.payeeName.trim() || "THE MAKEUP STORE",
    am: opts.amount.toFixed(2),
    cu: "INR",
  });
  if (opts.note?.trim()) {
    params.set("tn", opts.note.trim());
  }
  return `upi://pay?${params.toString()}`;
}
