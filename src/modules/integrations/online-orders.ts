import "server-only";

import { createClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors/app-error";
import { istDayKey, shiftDayKey } from "@/lib/date-range";

export const ONLINE_ORDER_STATUSES = [
  "pending",
  "confirmed",
  "packed",
  "shipped",
  "out_for_delivery",
  "failed_delivery",
  "ready_for_pickup",
  "no_show",
  "delivered",
  "picked_up",
  "cancelled",
] as const;

export const ONLINE_ORDER_TABS = [
  "pending",
  "to_pack",
  "in_transit",
  "exceptions",
  "completed",
  "cancelled",
] as const;
export type OnlineOrderTab = (typeof ONLINE_ORDER_TABS)[number];

export function isOnlineOrderTab(
  value: string | undefined,
): value is OnlineOrderTab {
  return ONLINE_ORDER_TABS.includes(value as OnlineOrderTab);
}

export function onlineOrderTabStatuses(
  tab: OnlineOrderTab | "active",
): string[] {
  if (tab === "pending") return ["pending"];
  if (tab === "to_pack") return ["confirmed"];
  if (tab === "in_transit") {
    return ["packed", "shipped", "out_for_delivery", "ready_for_pickup"];
  }
  if (tab === "exceptions") return ["failed_delivery", "no_show"];
  if (tab === "completed") return ["delivered", "picked_up"];
  if (tab === "cancelled") return ["cancelled"];
  return ONLINE_ORDER_STATUSES.filter(
    (status) => status !== "pending" && status !== "cancelled",
  );
}

export function statusToOnlineOrderTab(status: string): OnlineOrderTab | null {
  if (status === "pending") return "pending";
  if (status === "confirmed") return "to_pack";
  if (
    status === "packed" ||
    status === "shipped" ||
    status === "out_for_delivery" ||
    status === "ready_for_pickup"
  ) {
    return "in_transit";
  }
  if (status === "failed_delivery" || status === "no_show") return "exceptions";
  if (status === "delivered" || status === "picked_up") return "completed";
  if (status === "cancelled") return "cancelled";
  return null;
}

export function onlineOrderStatusLabel(status: string) {
  return status
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export type OnlineOrderFilters = {
  statuses?: string[] | null;
  fromDay?: string | null;
  toDay?: string | null;
  limit?: number;
};

export type OnlineOrderItem = {
  name: string;
  variantTitle: string | null;
  sku: string | null;
  qty: number;
  unitPrice: number;
  mrp: number | null;
};

export type OnlineOrderAddress = {
  name: string | null;
  phone: string | null;
  street: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
};

export type OnlineOrder = {
  id: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  total: number;
  currency: string;
  orderType: string;
  customerName: string | null;
  customerPhone: string | null;
  city: string | null;
  createdAt: string;
  updatedAt: string;
  editBalanceDue: number;
  editRefundDue: number;
  items: OnlineOrderItem[];
};

export type OnlineOrderDetail = OnlineOrder & {
  address: OnlineOrderAddress;
  subtotal: number;
  shippingPrice: number;
  shippingLabel: string | null;
  promoCode: string | null;
  promoDiscount: number;
  bxgyDiscount: number;
  coinDiscount: number;
  walletDiscount: number;
  giftCardDiscount: number;
  pointsDiscount: number;
  manualDiscount: number;
  manualDiscountReason: string | null;
  discountRemark: string | null;
  additionalCharges: number;
  additionalChargesLabel: string | null;
  razorpayPaymentId: string | null;
  editPaidAmount: number;
};

type Address = Record<string, unknown>;

type OrderRow = {
  id: string;
  status: string;
  payment_status: string;
  payment_method: string;
  total: number | string;
  currency: string;
  order_type: string;
  shipping_address: Address | null;
  created_at: string;
  updated_at: string;
  shipping_price: number | string | null;
  shipping_label: string | null;
  promo_code: string | null;
  promo_discount_amount: number | string | null;
  bxgy_discount_amount: number | string | null;
  coin_discount_amount: number | string | null;
  wallet_discount_amount: number | string | null;
  gift_card_discount: number | string | null;
  points_discount: number | string | null;
  manual_discount_amount: number | string | null;
  manual_discount_reason: string | null;
  discount_remark: string | null;
  additional_charges: number | string | null;
  additional_charges_label: string | null;
  razorpay_payment_id: string | null;
  edit_paid_amount: number | string | null;
  edit_balance_due: number | string | null;
  edit_refund_due: number | string | null;
  order_items:
    | {
        product_name: string;
        variant_title: string | null;
        sku: string | null;
        quantity: number;
        unit_price: number | string;
        mrp: number | string | null;
      }[]
    | null;
};

const ORDER_SELECT =
  "id, status, payment_status, payment_method, total, currency, order_type, shipping_address, created_at, updated_at, shipping_price, shipping_label, promo_code, promo_discount_amount, bxgy_discount_amount, coin_discount_amount, wallet_discount_amount, gift_card_discount, points_discount, manual_discount_amount, manual_discount_reason, discount_remark, additional_charges, additional_charges_label, razorpay_payment_id, edit_paid_amount, edit_balance_due, edit_refund_due, order_items(product_name, variant_title, sku, quantity, unit_price, mrp)";

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function number(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function websiteClient() {
  const url = process.env.WEBSITE_SUPABASE_URL;
  const key = process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new AppError(
      "INTERNAL",
      "The online store connection is not configured.",
      500,
    );
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function mapOrder(row: OrderRow): OnlineOrderDetail {
  const address = row.shipping_address ?? {};
  const items = (row.order_items ?? []).map((item) => ({
    name: item.product_name,
    variantTitle: item.variant_title,
    sku: item.sku,
    qty: item.quantity,
    unitPrice: number(item.unit_price),
    mrp: item.mrp == null ? null : number(item.mrp),
  }));

  return {
    id: row.id,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentMethod: row.payment_method,
    total: number(row.total),
    currency: row.currency,
    orderType: row.order_type,
    customerName: text(address.full_name),
    customerPhone: text(address.phone),
    city: text(address.city),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items,
    address: {
      name: text(address.full_name),
      phone: text(address.phone),
      street:
        text(address.street) ??
        text(address.address_line1) ??
        text(address.line1),
      city: text(address.city),
      state: text(address.state),
      pincode: text(address.pincode),
    },
    subtotal: items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0),
    shippingPrice: number(row.shipping_price),
    shippingLabel: row.shipping_label,
    promoCode: row.promo_code,
    promoDiscount: number(row.promo_discount_amount),
    bxgyDiscount: number(row.bxgy_discount_amount),
    coinDiscount: number(row.coin_discount_amount),
    walletDiscount: number(row.wallet_discount_amount),
    giftCardDiscount: number(row.gift_card_discount),
    pointsDiscount: number(row.points_discount),
    manualDiscount: number(row.manual_discount_amount),
    manualDiscountReason: row.manual_discount_reason,
    discountRemark: row.discount_remark,
    additionalCharges: number(row.additional_charges),
    additionalChargesLabel: row.additional_charges_label,
    razorpayPaymentId: row.razorpay_payment_id,
    editPaidAmount: number(row.edit_paid_amount),
    editBalanceDue: number(row.edit_balance_due),
    editRefundDue: number(row.edit_refund_due),
  };
}

export async function listOnlineOrders(
  filters: OnlineOrderFilters = {},
): Promise<OnlineOrder[]> {
  const supabase = websiteClient();
  let query = supabase.from("orders").select(ORDER_SELECT);

  if (filters.statuses?.length) {
    query = query.in("status", filters.statuses);
  }
  if (filters.fromDay) {
    query = query.gte("created_at", `${filters.fromDay}T00:00:00+05:30`);
  }
  if (filters.toDay) {
    query = query.lt(
      "created_at",
      `${shiftDayKey(filters.toDay, 1)}T00:00:00+05:30`,
    );
  }

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(filters.limit ?? 200);

  if (error) {
    throw new AppError("INTERNAL", "Could not load online store orders.", 502);
  }

  return ((data ?? []) as unknown as OrderRow[]).map(mapOrder);
}

export type OnlineOrderTabSummary = {
  counts: Record<OnlineOrderTab, number>;
  pendingValue: number;
  inProgressCount: number;
  exceptionsCount: number;
  truncated: boolean;
};

export async function getOnlineOrderTabSummary(
  filters: Pick<OnlineOrderFilters, "fromDay" | "toDay"> = {},
  limit = 2000,
): Promise<OnlineOrderTabSummary> {
  const supabase = websiteClient();
  let query = supabase
    .from("orders")
    .select("status, total", { count: "exact" });

  if (filters.fromDay) {
    query = query.gte("created_at", `${filters.fromDay}T00:00:00+05:30`);
  }
  if (filters.toDay) {
    query = query.lt(
      "created_at",
      `${shiftDayKey(filters.toDay, 1)}T00:00:00+05:30`,
    );
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new AppError("INTERNAL", "Could not load online store summary.", 502);
  }

  const counts: Record<OnlineOrderTab, number> = {
    pending: 0,
    to_pack: 0,
    in_transit: 0,
    exceptions: 0,
    completed: 0,
    cancelled: 0,
  };
  let pendingValue = 0;

  const rows = (data ?? []) as { status: string; total: number | string }[];
  for (const row of rows) {
    const bucket = statusToOnlineOrderTab(row.status);
    if (!bucket) continue;
    counts[bucket] += 1;
    if (bucket === "pending") pendingValue += number(row.total);
  }

  return {
    counts,
    pendingValue,
    inProgressCount: counts.to_pack + counts.in_transit,
    exceptionsCount: counts.exceptions,
    truncated: (count ?? rows.length) > rows.length,
  };
}

export type OnlineOrderDashboard = {
  count: number;
  scannedCount: number;
  truncated: boolean;
  total: number;
  pendingCount: number;
  pendingValue: number;
  activeCount: number;
  cancelledCount: number;
  paymentMix: { key: string; label: string; value: number }[];
  daily: { day: string; total: number; count: number }[];
  recent: {
    id: string;
    status: string;
    paymentMethod: string;
    total: number;
    createdAt: string;
  }[];
};

type DashboardRow = {
  id: string;
  status: string;
  payment_method: string;
  total: number | string;
  created_at: string;
};

export async function getOnlineOrderDashboard(
  fromDay: string,
  toDay: string,
  limit = 1000,
): Promise<OnlineOrderDashboard> {
  const supabase = websiteClient();
  const { data, error, count } = await supabase
    .from("orders")
    .select("id, status, payment_method, total, created_at", {
      count: "exact",
    })
    .gte("created_at", `${fromDay}T00:00:00+05:30`)
    .lt("created_at", `${shiftDayKey(toDay, 1)}T00:00:00+05:30`)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new AppError("INTERNAL", "Could not load online store orders.", 502);
  }

  const rows = (data ?? []) as unknown as DashboardRow[];
  const activeStatuses = new Set(onlineOrderTabStatuses("active"));
  const payment = new Map<string, number>();
  const daily = new Map<string, { total: number; count: number }>();
  let total = 0;
  let pendingCount = 0;
  let pendingValue = 0;
  let activeCount = 0;
  let cancelledCount = 0;

  for (const row of rows) {
    const amount = number(row.total);
    if (row.status === "pending") {
      pendingCount += 1;
      pendingValue += amount;
    } else if (row.status === "cancelled") {
      cancelledCount += 1;
    } else if (activeStatuses.has(row.status)) {
      activeCount += 1;
    }

    if (row.status === "cancelled") continue;
    total += amount;
    const day = istDayKey(row.created_at);
    const bucket = daily.get(day) ?? { total: 0, count: 0 };
    bucket.total += amount;
    bucket.count += 1;
    daily.set(day, bucket);
    const method = row.payment_method.toLowerCase();
    payment.set(method, (payment.get(method) ?? 0) + amount);
  }

  return {
    count: count ?? rows.length,
    scannedCount: rows.length,
    truncated: (count ?? rows.length) > rows.length,
    total,
    pendingCount,
    pendingValue,
    activeCount,
    cancelledCount,
    paymentMix: [...payment.entries()]
      .map(([key, value]) => ({
        key,
        label: key.replaceAll("_", " ").toUpperCase(),
        value,
      }))
      .sort((a, b) => b.value - a.value),
    daily: [...daily.entries()]
      .map(([day, value]) => ({ day, ...value }))
      .sort((a, b) => a.day.localeCompare(b.day)),
    recent: rows.slice(0, 5).map((row) => ({
      id: row.id,
      status: row.status,
      paymentMethod: row.payment_method,
      total: number(row.total),
      createdAt: row.created_at,
    })),
  };
}

export async function getOnlineOrder(
  id: string,
): Promise<OnlineOrderDetail | null> {
  const supabase = websiteClient();
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new AppError("INTERNAL", "Could not load the online order.", 502);
  }
  return data ? mapOrder(data as unknown as OrderRow) : null;
}
