import "server-only";

import { createClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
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
  barcode: string | null;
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
        product_variants?:
          { barcode?: string | null } | { barcode?: string | null }[] | null;
      }[]
    | null;
};

const ORDER_SELECT =
  "id, status, payment_status, payment_method, total, currency, order_type, shipping_address, created_at, updated_at, shipping_price, shipping_label, promo_code, promo_discount_amount, bxgy_discount_amount, coin_discount_amount, wallet_discount_amount, gift_card_discount, points_discount, manual_discount_amount, manual_discount_reason, discount_remark, additional_charges, additional_charges_label, razorpay_payment_id, edit_paid_amount, edit_balance_due, edit_refund_due, order_items(product_name, variant_title, sku, quantity, unit_price, mrp, product_variants(barcode))";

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
  const items = (row.order_items ?? []).map((item) => {
    const pv = Array.isArray(item.product_variants)
      ? item.product_variants[0]
      : item.product_variants;
    return {
      name: item.product_name,
      variantTitle: item.variant_title,
      sku: item.sku,
      barcode: text(pv?.barcode),
      qty: item.quantity,
      unitPrice: number(item.unit_price),
      mrp: item.mrp == null ? null : number(item.mrp),
    };
  });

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

/** Batch fetch for label printing. Ids must already be validated/capped by the caller. */
export async function listOnlineOrdersByIds(
  ids: string[],
): Promise<OnlineOrderDetail[]> {
  if (ids.length === 0) return [];
  const supabase = websiteClient();
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_SELECT)
    .in("id", ids);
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

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves a TMS hold `id` or `external_order_id` (stored in movement history)
 * to the bound website `orders.id` so `/online-orders/[id]` can open it.
 */
export async function resolveWebsiteOrderIdFromHold(
  ref: string,
): Promise<string | null> {
  const admin = createAdminClient();
  const base = admin
    .from("online_stock_holds")
    .select("website_order_id")
    .not("website_order_id", "is", null);

  const query = UUID_RE.test(ref)
    ? base.or(`id.eq.${ref},external_order_id.eq.${ref}`)
    : base.eq("external_order_id", ref);

  const { data } = await query.limit(1).maybeSingle();
  return data?.website_order_id ?? null;
}

export type OnlineCustomerRecord = {
  externalId: string;
  name: string;
  phone: string | null;
  email: string | null;
  memberCode: string | null;
};

export async function fetchOnlineCustomers(
  limit?: number,
): Promise<OnlineCustomerRecord[]> {
  const supabase = websiteClient();
  const pageSize = 1000;
  const rows: {
    id: string;
    full_name: string | null;
    phone: string | null;
    member_code: string | null;
  }[] = [];

  for (let offset = 0; ; offset += pageSize) {
    const remaining =
      limit == null ? pageSize : Math.min(pageSize, limit - rows.length);
    if (remaining <= 0) break;

    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, phone, member_code")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .range(offset, offset + remaining - 1);

    if (error) {
      throw new AppError(
        "INTERNAL",
        `Could not load online store customers: ${error.message}`,
        502,
      );
    }

    const batch = (data ?? []) as {
      id: string;
      full_name: string | null;
      phone: string | null;
      member_code: string | null;
    }[];
    rows.push(...batch);
    if (batch.length < remaining) break;
  }

  const emailById = new Map<string, string>();
  try {
    for (let page = 1; page <= 10; page += 1) {
      const { data: authData, error: authErr } =
        await supabase.auth.admin.listUsers({ page, perPage: 1000 });
      if (authErr || !authData?.users?.length) break;
      for (const user of authData.users) {
        if (user.email) emailById.set(user.id, user.email.trim());
      }
      if (authData.users.length < 1000) break;
    }
  } catch {
    // Email enrichment is optional; profiles still sync without it.
  }

  return rows.map((row) => ({
    externalId: row.id,
    name: (row.full_name ?? "").trim(),
    phone: row.phone ? row.phone.trim() : null,
    email: emailById.get(row.id) ?? null,
    memberCode: row.member_code ? row.member_code.trim().toUpperCase() : null,
  }));
}

export type OnlineCustomerOrderItem = {
  name: string;
  variantTitle: string | null;
  sku: string | null;
  qty: number;
  unitPrice: number;
};

export type OnlineCustomerOrderRow = {
  id: string;
  status: string;
  paymentStatus: string | null;
  paymentMethod: string | null;
  orderType: string | null;
  total: number;
  shippingPrice: number;
  promoCode: string | null;
  discountTotal: number;
  coinDiscount: number;
  walletDiscount: number;
  trackingNumber: string | null;
  createdAt: string;
  deliveredAt: string | null;
  items: OnlineCustomerOrderItem[];
};

const CUSTOMER_ORDER_SELECT =
  "id, status, payment_status, payment_method, order_type, total, shipping_price, promo_code, promo_discount_amount, bxgy_discount_amount, coin_discount_amount, wallet_discount_amount, gift_card_discount, manual_discount_amount, tracking_number, created_at, delivered_at, order_items(product_name, variant_title, sku, quantity, unit_price)";

export async function fetchOnlineCustomerOrders(input: {
  externalCustomerId?: string | null;
  phone?: string | null;
  limit?: number;
}): Promise<OnlineCustomerOrderRow[]> {
  if (
    !process.env.WEBSITE_SUPABASE_URL ||
    !process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY
  ) {
    return [];
  }
  const externalId = input.externalCustomerId?.trim() || null;
  const phone = input.phone?.trim() || null;
  if (!externalId && !phone) return [];

  const supabase = websiteClient();
  let req = supabase
    .from("orders")
    .select(CUSTOMER_ORDER_SELECT)
    .order("created_at", { ascending: false })
    .limit(input.limit ?? 50);

  if (externalId) {
    req = req.eq("user_id", externalId);
  } else if (phone) {
    req = req.eq("shipping_address->>phone", phone);
  }

  const { data, error } = await req;
  if (error || !data) return [];

  type RawRow = {
    id: string;
    status: string;
    payment_status: string | null;
    payment_method: string | null;
    order_type: string | null;
    total: number | string;
    shipping_price: number | string | null;
    promo_code: string | null;
    promo_discount_amount: number | string | null;
    bxgy_discount_amount: number | string | null;
    coin_discount_amount: number | string | null;
    wallet_discount_amount: number | string | null;
    gift_card_discount: number | string | null;
    manual_discount_amount: number | string | null;
    tracking_number: string | null;
    created_at: string;
    delivered_at: string | null;
    order_items:
      | {
          product_name: string;
          variant_title: string | null;
          sku: string | null;
          quantity: number;
          unit_price: number | string;
        }[]
      | null;
  };

  return (data as unknown as RawRow[]).map((row) => ({
    id: row.id,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentMethod: row.payment_method,
    orderType: row.order_type,
    total: number(row.total),
    shippingPrice: number(row.shipping_price),
    promoCode: row.promo_code,
    discountTotal:
      number(row.promo_discount_amount) +
      number(row.bxgy_discount_amount) +
      number(row.gift_card_discount) +
      number(row.manual_discount_amount),
    coinDiscount: number(row.coin_discount_amount),
    walletDiscount: number(row.wallet_discount_amount),
    trackingNumber: row.tracking_number,
    createdAt: row.created_at,
    deliveredAt: row.delivered_at,
    items: (row.order_items ?? []).map((item) => ({
      name: item.product_name,
      variantTitle: item.variant_title,
      sku: item.sku,
      qty: item.quantity,
      unitPrice: number(item.unit_price),
    })),
  }));
}

export async function fetchOnlineCustomerOrderSummaries(
  externalCustomerIds: string[],
): Promise<
  Map<
    string,
    { orderCount: number; onlineSpend: number; lastOrderAt: string | null }
  >
> {
  const result = new Map<
    string,
    { orderCount: number; onlineSpend: number; lastOrderAt: string | null }
  >();
  if (
    externalCustomerIds.length === 0 ||
    !process.env.WEBSITE_SUPABASE_URL ||
    !process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY
  ) {
    return result;
  }

  try {
    const supabase = websiteClient();
    const chunkSize = 250;
    for (let i = 0; i < externalCustomerIds.length; i += chunkSize) {
      const chunk = externalCustomerIds.slice(i, i + chunkSize);
      const { data, error } = await supabase
        .from("orders")
        .select("user_id, total, status, created_at")
        .in("user_id", chunk)
        .neq("status", "cancelled");
      if (error || !data) continue;

      for (const row of data as {
        user_id: string | null;
        total: number | string;
        status: string;
        created_at: string;
      }[]) {
        if (!row.user_id) continue;
        const cur = result.get(row.user_id) ?? {
          orderCount: 0,
          onlineSpend: 0,
          lastOrderAt: null,
        };
        cur.orderCount += 1;
        cur.onlineSpend += number(row.total);
        if (!cur.lastOrderAt || row.created_at > cur.lastOrderAt) {
          cur.lastOrderAt = row.created_at;
        }
        result.set(row.user_id, cur);
      }
    }
  } catch {
    // Non-fatal: directory still renders POS stats if online store is unreachable.
  }
  return result;
}
