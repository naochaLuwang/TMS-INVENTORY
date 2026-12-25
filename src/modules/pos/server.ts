import "server-only";

import { createClient } from "@/lib/supabase/server";
import { AppError, fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import { getCurrentUser, requirePermission } from "@/lib/auth/session";
import { listLocations } from "@/modules/locations/server";
import {
  fetchOnlineCustomers,
  fetchOnlineCustomerOrderSummaries,
  fetchOnlineCustomerOrders,
  type OnlineCustomerOrderRow,
} from "@/modules/integrations/online-orders";
import {
  awardOnlineCoinsForPosSale,
  computePosEarnedCoins,
  creditOnlineWalletForPosReturn,
  creditOnlineWalletForPosVoid,
  debitOnlineWalletForPosSale,
  fetchOnlineLoyaltyWalletBalance,
  redeemOnlineCoinsForPosSale,
  reverseOnlineCoinsForPosSale,
  upsertPosStorePurchaseToOnline,
  verifyLoyaltyPosPin,
  verifyWalletBarcodeToken,
  type OnlineLoyaltyWalletBalance,
} from "@/modules/integrations/loyalty-wallet";
import { defaultPrice, resolvePresetDiscountPercent } from "./totals";
import type { PosPromoRule, PromoType } from "./promos";
import {
  getPosStationSession,
  type PosStationSession,
} from "./station-session";
import type {
  CashMovementInput,
  CreateGiftCardInput,
  CreatePosCouponInput,
  CreatePosPromoInput,
  CreateSalesAssociateInput,
  CreateStationInput,
  CustomerSearchInput,
  CloseShiftInput,
  CompleteSaleInput,
  OpenShiftInput,
  PosSettingsInput,
  ReturnSaleInput,
  UnlockStationInput,
  UpdatePosCouponInput,
  UpdatePosPromoInput,
  UpdateSalesAssociateInput,
  UpdateStationInput,
  ValidatePosCouponInput,
  VoidSaleInput,
} from "./schemas";

type Nested<T> = T | T[] | null;

function one<T>(value: Nested<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

const istDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
});

async function requireStation(): Promise<PosStationSession> {
  const station = await getPosStationSession();
  if (!station) {
    throw new AppError(
      "STATION_LOCKED",
      "Unlock this POS station with its passcode.",
      403,
    );
  }
  return station;
}

export type PosStationOption = {
  id: string;
  name: string;
  locationId: string;
};

export type PosSalesAssociateOption = {
  id: string;
  name: string;
  locationId: string;
  badgeCode: string | null;
};

export type AdminSalesAssociate = {
  id: string;
  name: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  isActive: boolean;
  badgeCode: string | null;
  hasPin: boolean;
  monthlyTarget: number;
  commissionRatePct: number;
  bonusRatePct: number;
  createdAt: string;
  updatedAt: string;
};

export async function listLocationSalesAssociates(
  locationId: string,
): Promise<PosSalesAssociateOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_sales_associates")
    .select("id, name, location_id, badge_code")
    .eq("location_id", locationId)
    .eq("is_active", true)
    .order("name");
  if (error) throw fromDbError(error);
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    locationId: row.location_id,
    badgeCode: (row as { badge_code?: string | null }).badge_code ?? null,
  }));
}

export async function listAdminSalesAssociates(): Promise<
  AdminSalesAssociate[]
> {
  await requirePermission("admin.roles");
  const supabase = await createClient();
  const [result, locations] = await Promise.all([
    supabase
      .from("pos_sales_associates")
      .select(
        "id, name, location_id, is_active, badge_code, pin_hash, monthly_target, commission_rate_pct, bonus_rate_pct, created_at, updated_at",
      )
      .order("name"),
    listLocations(),
  ]);
  let resultData = result.data;
  if (
    result.error &&
    (result.error.code === "42703" || result.error.code === "PGRST204")
  ) {
    const fb = await supabase
      .from("pos_sales_associates")
      .select(
        "id, name, location_id, is_active, badge_code, pin_hash, created_at, updated_at",
      )
      .order("name");
    if (fb.error) throw fromDbError(fb.error);
    resultData = fb.data as unknown as typeof resultData;
  } else if (result.error) {
    throw fromDbError(result.error);
  }

  const locationById = new Map(
    locations.map((location) => [location.id, location]),
  );
  return (resultData ?? [])
    .map((row) => {
      const location = locationById.get(row.location_id);
      const typed = row as typeof row & {
        badge_code?: string | null;
        pin_hash?: string | null;
        monthly_target?: number | string | null;
        commission_rate_pct?: number | string | null;
        bonus_rate_pct?: number | string | null;
      };
      return {
        id: row.id,
        name: row.name,
        locationId: row.location_id,
        locationCode: location?.code ?? "",
        locationName: location?.name ?? "",
        isActive: row.is_active,
        badgeCode: typed.badge_code ?? null,
        hasPin: Boolean(typed.pin_hash),
        monthlyTarget: Number(typed.monthly_target ?? 0),
        commissionRatePct: Number(typed.commission_rate_pct ?? 0),
        bonusRatePct: Number(typed.bonus_rate_pct ?? 0),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    })
    .sort(
      (a, b) =>
        a.locationCode.localeCompare(b.locationCode) ||
        a.name.localeCompare(b.name),
    );
}

export async function getAdminSalesAssociate(
  id: string,
): Promise<AdminSalesAssociate | null> {
  await requirePermission("admin.roles");
  const rows = await listAdminSalesAssociates();
  return rows.find((row) => row.id === id) ?? null;
}

export async function createAdminSalesAssociate(
  input: CreateSalesAssociateInput,
) {
  return runOperation("admin.sales_associate.create", async () => {
    await requirePermission("admin.roles");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("admin_create_sales_associate", {
      p_location_id: input.locationId,
      p_name: input.name,
      p_pin: input.pin ?? null,
      p_badge_code: input.badgeCode ?? null,
      p_monthly_target: input.monthlyTarget,
      p_commission_rate_pct: input.commissionRatePct,
      p_bonus_rate_pct: input.bonusRatePct,
    } as never);
    if (error) throw fromDbError(error);
    return data as unknown as {
      id: string;
      location_id: string;
      name: string;
      badge_code: string | null;
    };
  });
}

export async function updateAdminSalesAssociate(
  input: UpdateSalesAssociateInput,
) {
  return runOperation("admin.sales_associate.update", async () => {
    await requirePermission("admin.roles");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("admin_update_sales_associate", {
      p_associate_id: input.associateId,
      p_location_id: input.locationId,
      p_name: input.name,
      p_is_active: input.isActive,
      p_pin: input.pin ?? null,
      p_clear_pin: input.clearPin,
      p_badge_code: input.badgeCode ?? null,
      p_monthly_target: input.monthlyTarget,
      p_commission_rate_pct: input.commissionRatePct,
      p_bonus_rate_pct: input.bonusRatePct,
    } as never);
    if (error) throw fromDbError(error);
    return data as unknown as {
      id: string;
      location_id: string;
      name: string;
      badge_code: string | null;
    };
  });
}

export async function verifySalesAssociatePin(input: {
  locationId: string;
  pin: string;
}) {
  return runOperation("pos.sales_associate.verify_pin", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("verify_sales_associate_pin", {
      p_location_id: input.locationId,
      p_pin: input.pin,
    });
    if (error) throw fromDbError(error);
    const row = (data ?? {}) as {
      id?: string;
      name?: string;
      badge_code?: string | null;
    };
    if (!row.id || !row.name) {
      throw new AppError("VALIDATION_FAILED", "Invalid staff PIN.", 400);
    }
    return {
      id: row.id,
      name: row.name,
      badgeCode: row.badge_code ?? null,
    };
  });
}

export async function listLocationStations(
  locationId: string,
): Promise<PosStationOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_stations")
    .select("id, name, location_id")
    .eq("location_id", locationId)
    .eq("is_active", true)
    .order("name");
  if (error) throw fromDbError(error);
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    locationId: row.location_id,
  }));
}

export type AdminPosStation = {
  id: string;
  name: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export async function listAdminPosStations(): Promise<AdminPosStation[]> {
  await requirePermission("admin.roles");
  const supabase = await createClient();
  const [stationResult, locations] = await Promise.all([
    supabase
      .from("pos_stations")
      .select("id, name, location_id, is_active, created_at, updated_at")
      .order("name"),
    listLocations(),
  ]);
  if (stationResult.error) throw fromDbError(stationResult.error);

  const locationById = new Map(
    locations.map((location) => [location.id, location]),
  );
  return (stationResult.data ?? [])
    .map((row) => {
      const location = locationById.get(row.location_id);
      return {
        id: row.id,
        name: row.name,
        locationId: row.location_id,
        locationCode: location?.code ?? "",
        locationName: location?.name ?? "",
        isActive: row.is_active,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    })
    .sort(
      (a, b) =>
        a.locationCode.localeCompare(b.locationCode) ||
        a.name.localeCompare(b.name),
    );
}

export async function getAdminPosStation(
  id: string,
): Promise<AdminPosStation | null> {
  const stations = await listAdminPosStations();
  return stations.find((station) => station.id === id) ?? null;
}

export async function createAdminPosStation(input: CreateStationInput) {
  return runOperation("admin.pos_station.create", async () => {
    await requirePermission("admin.roles");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("admin_create_pos_station", {
      p_location_id: input.locationId,
      p_name: input.name,
      p_passcode: input.passcode,
    });
    if (error) throw fromDbError(error);
    return data as unknown as {
      station_id: string;
      location_id: string;
      name: string;
      is_active: boolean;
    };
  });
}

export async function updateAdminPosStation(input: UpdateStationInput) {
  return runOperation("admin.pos_station.update", async () => {
    await requirePermission("admin.roles");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("admin_update_pos_station", {
      p_station_id: input.stationId,
      p_location_id: input.locationId,
      p_name: input.name,
      p_is_active: input.isActive,
      p_passcode: (input.passcode ?? null) as unknown as string,
    });
    if (error) throw fromDbError(error);
    return data as unknown as {
      station_id: string;
      location_id: string;
      name: string;
      is_active: boolean;
    };
  });
}

export async function unlockPosStation(input: UnlockStationInput) {
  return runOperation("pos.station.unlock", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("unlock_pos_station", {
      p_station_id: input.stationId,
      p_passcode: input.passcode,
    });
    if (error) throw fromDbError(error);
    const row =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : null;
    if (!row || row.ok !== true || typeof row.token !== "string") {
      return { ok: false as const };
    }
    return {
      ok: true as const,
      token: row.token,
      locationId: String(row.location_id ?? ""),
      stationName: String(row.station_name ?? ""),
    };
  });
}

export async function lockPosStation(token: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("lock_pos_station", { p_token: token });
  if (error) throw fromDbError(error);
}

export type PosLocation = {
  id: string;
  code: string;
  name: string;
  address: string | null;
  inventoryFrozen: boolean;
};

export async function listPosLocations(): Promise<PosLocation[]> {
  const locations = await listLocations();
  return locations
    .filter(
      (location) =>
        location.is_active &&
        !location.is_system &&
        location.type !== "in_transit" &&
        location.type !== "warehouse",
    )
    .map((location) => ({
      id: location.id,
      code: location.code,
      name: location.name,
      address: location.address ?? null,
      inventoryFrozen: location.inventory_frozen,
    }));
}

export type PosProduct = {
  variantId: string;
  sku: string;
  barcodes: string[];
  productName: string;
  variantName: string;
  brandName?: string | null;
  categoryName?: string | null;
  gstRate: number;
  mrp: number | null;
  price: number | null;
  presetDiscountPercent: number;
  available: number;
  batchId: string | null;
  batchNo: string | null;
  expiryDate: string | null;
};

export async function listPosProducts(
  locationId: string,
): Promise<PosProduct[]> {
  const supabase = await createClient();
  const today = istDate.format(new Date());
  const { data, error } = await supabase
    .from("inventory_balances")
    .select(
      "variant_id, batch_id, on_hand_qty, reserved_qty, product_variants!inner(sku, name, mrp, selling_price, preset_discount_percent, product_id, products!inner(name, gst_rate, mrp, selling_price, preset_discount_percent, brands(name, preset_discount_percent), categories(name, preset_discount_percent)), product_barcodes(barcode)), product_batches(batch_no, expiry_date, selling_price)",
    )
    .eq("location_id", locationId)
    .eq("classification", "sellable")
    .gt("on_hand_qty", 0);

  if (error) throw fromDbError(error);

  const byBatch = new Map<string, PosProduct>();
  type PresetJoin = {
    name?: string | null;
    preset_discount_percent: number | null;
  };
  type NestedPresetJoin = PresetJoin | PresetJoin[] | null;
  type ProductJoin = {
    name: string;
    gst_rate: number;
    mrp: number | null;
    selling_price: number | null;
    preset_discount_percent: number | null;
    brands: NestedPresetJoin;
    categories: NestedPresetJoin;
  };
  type VariantJoin = {
    sku: string;
    name: string;
    mrp: number | null;
    selling_price: number | null;
    preset_discount_percent: number | null;
    products: ProductJoin | ProductJoin[];
    product_barcodes: { barcode: string }[] | null;
  };
  type BatchJoin = {
    batch_no: string | null;
    expiry_date: string | null;
    selling_price: number | null;
  };
  for (const row of (data ?? []) as unknown as {
    variant_id: string;
    batch_id: string | null;
    on_hand_qty: number;
    reserved_qty: number;
    product_variants: VariantJoin | VariantJoin[];
    product_batches: BatchJoin | BatchJoin[] | null;
  }[]) {
    const variant = one(row.product_variants);
    const product = variant ? one(variant.products) : null;
    if (!variant || !product) continue;
    const batch = one(row.product_batches);
    if (batch?.expiry_date && batch.expiry_date < today) continue;
    const available = row.on_hand_qty - row.reserved_qty;
    if (available <= 0) continue;

    const barcodes = (variant.product_barcodes ?? []).map((b) => b.barcode);
    const key = `${row.variant_id}:${row.batch_id ?? "none"}`;
    const existing = byBatch.get(key);
    if (existing) {
      existing.available += available;
      for (const barcode of barcodes) {
        if (!existing.barcodes.includes(barcode))
          existing.barcodes.push(barcode);
      }
      continue;
    }
    const batchPrice =
      batch?.selling_price == null ? null : Number(batch.selling_price);
    const brand = one(product.brands);
    const category = one(product.categories);
    byBatch.set(key, {
      variantId: row.variant_id,
      sku: variant.sku,
      barcodes: [...barcodes],
      productName: product.name,
      variantName: variant.name,
      brandName: brand?.name ?? null,
      categoryName: category?.name ?? null,
      gstRate: product.gst_rate,
      mrp: variant.mrp ?? product.mrp ?? null,
      price: defaultPrice({
        variantSelling: batchPrice ?? variant.selling_price,
        productSelling: product.selling_price,
        variantMrp: variant.mrp,
        productMrp: product.mrp,
      }),
      presetDiscountPercent: resolvePresetDiscountPercent([
        variant.preset_discount_percent,
        product.preset_discount_percent,
        category?.preset_discount_percent,
        brand?.preset_discount_percent,
      ]),
      available,
      batchId: row.batch_id,
      batchNo: batch?.batch_no ?? null,
      expiryDate: batch?.expiry_date ?? null,
    });
  }

  return [...byBatch.values()].sort(
    (a, b) =>
      a.sku.localeCompare(b.sku) ||
      (a.expiryDate ?? "9999-12-31").localeCompare(
        b.expiryDate ?? "9999-12-31",
      ) ||
      (a.batchNo ?? "").localeCompare(b.batchNo ?? ""),
  );
}

export type PosShift = {
  id: string;
  shiftNo: string;
  locationId: string;
  status: string;
  openingFloat: number;
  openedAt: string;
  closedAt: string | null;
  countedCash: number | null;
  expectedCash: number | null;
  cashDifference: number | null;
  notes: string | null;
};

function mapShift(row: {
  id: string;
  shift_no: string;
  location_id: string;
  status: string;
  opening_float: number;
  opened_at: string;
  closed_at: string | null;
  counted_cash: number | null;
  expected_cash: number | null;
  cash_difference: number | null;
  notes: string | null;
}): PosShift {
  return {
    id: row.id,
    shiftNo: row.shift_no,
    locationId: row.location_id,
    status: row.status,
    openingFloat: Number(row.opening_float),
    openedAt: row.opened_at,
    closedAt: row.closed_at,
    countedCash: row.counted_cash === null ? null : Number(row.counted_cash),
    expectedCash: row.expected_cash === null ? null : Number(row.expected_cash),
    cashDifference:
      row.cash_difference === null ? null : Number(row.cash_difference),
    notes: row.notes,
  };
}

const shiftSelect =
  "id, shift_no, location_id, status, opening_float, opened_at, closed_at, counted_cash, expected_cash, cash_difference, notes";

export async function getOpenShift(
  locationId: string,
): Promise<PosShift | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_shifts")
    .select(shiftSelect)
    .eq("location_id", locationId)
    .eq("status", "open")
    .maybeSingle();

  if (error) throw fromDbError(error);
  return data ? mapShift(data) : null;
}

export type PosShiftHistoryRow = PosShift & {
  salesCount: number;
  quantitySold: number;
};

export async function listRecentShifts(
  locationId: string,
  limit = 10,
): Promise<PosShiftHistoryRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_pos_shift_history", {
    p_location_id: locationId,
    p_limit: limit,
  });

  if (error) throw fromDbError(error);
  if (!Array.isArray(data)) return [];
  return data.map((value) => {
    const row = value as Record<string, unknown>;
    const nullableNum = (key: string) =>
      row[key] === null || row[key] === undefined ? null : Number(row[key]);
    return {
      id: String(row.id),
      shiftNo: String(row.shift_no),
      locationId: String(row.location_id),
      status: String(row.status),
      openingFloat: Number(row.opening_float ?? 0),
      openedAt: String(row.opened_at),
      closedAt: row.closed_at ? String(row.closed_at) : null,
      countedCash: nullableNum("counted_cash"),
      expectedCash: nullableNum("expected_cash"),
      cashDifference: nullableNum("cash_difference"),
      notes: row.notes ? String(row.notes) : null,
      salesCount: Number(row.sales_count ?? 0),
      quantitySold: Number(row.quantity_sold ?? 0),
    };
  });
}

export type ShiftSummary = {
  shiftId: string;
  shiftNo: string;
  locationId: string;
  status: string;
  openedAt: string;
  openedBy: string;
  closedAt: string | null;
  closedBy: string | null;
  openingFloat: number;
  expectedCash: number;
  countedCash: number | null;
  cashDifference: number | null;
  notes: string | null;
  salesCount: number;
  quantitySold: number;
  salesTotal: number;
  salesPaid: number;
  salesDue: number;
  salesCash: number;
  salesUpi: number;
  salesCard: number;
  salesMwallet: number;
  salesMcoins: number;
  returnsCount: number;
  refundsTotal: number;
  refundsCash: number;
  refundsUpi: number;
  refundsCard: number;
  refundsMwallet: number;
  payInTotal: number;
  payOutTotal: number;
};

export async function getShiftSummary(
  shiftId: string,
): Promise<ShiftSummary | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_pos_shift_summary", {
    p_shift_id: shiftId,
  });
  if (error) throw fromDbError(error);
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  if (!row.shift_id) return null;
  const num = (key: string) => Number(row[key] ?? 0);
  const nullableNum = (key: string) =>
    row[key] === null || row[key] === undefined ? null : Number(row[key]);

  return {
    shiftId: String(row.shift_id),
    shiftNo: String(row.shift_no),
    locationId: String(row.location_id),
    status: String(row.status),
    openedAt: String(row.opened_at),
    openedBy: String(row.opened_by),
    closedAt: row.closed_at ? String(row.closed_at) : null,
    closedBy: row.closed_by ? String(row.closed_by) : null,
    openingFloat: num("opening_float"),
    expectedCash: num("expected_cash"),
    countedCash: nullableNum("counted_cash"),
    cashDifference: nullableNum("cash_difference"),
    notes: row.notes ? String(row.notes) : null,
    salesCount: num("sales_count"),
    quantitySold: num("quantity_sold"),
    salesTotal: num("sales_total"),
    salesPaid: num("sales_paid"),
    salesDue: num("sales_due"),
    salesCash: num("sales_cash"),
    salesUpi: num("sales_upi"),
    salesCard: num("sales_card"),
    salesMwallet: num("sales_mwallet"),
    salesMcoins: num("sales_mcoins"),
    returnsCount: num("returns_count"),
    refundsTotal: num("refunds_total"),
    refundsCash: num("refunds_cash"),
    refundsUpi: num("refunds_upi"),
    refundsCard: num("refunds_card"),
    refundsMwallet: num("refunds_mwallet"),
    payInTotal: num("pay_in_total"),
    payOutTotal: num("pay_out_total"),
  };
}

export type ShiftLoyaltyActivityRow = {
  id: string;
  kind: "sale" | "return";
  docNo: string;
  saleId: string;
  method: "mwallet" | "mcoins";
  amount: number;
  customerName: string | null;
  customerPhone: string | null;
  createdAt: string;
};

export async function listShiftLoyaltyActivity(
  shiftId: string,
): Promise<ShiftLoyaltyActivityRow[]> {
  const supabase = await createClient();
  const [saleTendersRes, returnTendersRes] = await Promise.all([
    supabase
      .from("sale_tenders")
      .select(
        "id, method, amount, sales!inner(id, sale_no, shift_id, status, customer_name, customer_phone, created_at)",
      )
      .eq("sales.shift_id", shiftId)
      .eq("sales.status", "completed")
      .in("method", ["mwallet", "mcoins"]),
    supabase
      .from("sale_return_tenders")
      .select(
        "id, method, amount, sales_returns!inner(id, return_no, sale_id, shift_id, created_at, sales(sale_no, customer_name, customer_phone))",
      )
      .eq("sales_returns.shift_id", shiftId)
      .eq("method", "mwallet"),
  ]);

  if (saleTendersRes.error) throw fromDbError(saleTendersRes.error);
  if (returnTendersRes.error) throw fromDbError(returnTendersRes.error);

  const items: ShiftLoyaltyActivityRow[] = [];

  for (const row of saleTendersRes.data ?? []) {
    const sale = Array.isArray(row.sales) ? row.sales[0] : row.sales;
    if (!sale) continue;
    items.push({
      id: `sale-${row.id}`,
      kind: "sale",
      docNo: sale.sale_no,
      saleId: sale.id,
      method: row.method === "mcoins" ? "mcoins" : "mwallet",
      amount: Number(row.amount),
      customerName: sale.customer_name,
      customerPhone: sale.customer_phone,
      createdAt: sale.created_at,
    });
  }

  for (const row of returnTendersRes.data ?? []) {
    const ret = Array.isArray(row.sales_returns)
      ? row.sales_returns[0]
      : row.sales_returns;
    if (!ret) continue;
    const parentSale = Array.isArray(ret.sales) ? ret.sales[0] : ret.sales;
    items.push({
      id: `return-${row.id}`,
      kind: "return",
      docNo: ret.return_no,
      saleId: ret.sale_id,
      method: "mwallet",
      amount: Number(row.amount),
      customerName: parentSale?.customer_name ?? null,
      customerPhone: parentSale?.customer_phone ?? null,
      createdAt: ret.created_at,
    });
  }

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return items;
}

export type CashMovementRow = {
  id: string;
  kind: string;
  category: string | null;
  amount: number;
  reason: string;
  createdAt: string;
};

export async function listCashMovements(
  shiftId: string,
): Promise<CashMovementRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_cash_movements")
    .select("id, kind, category, amount, reason, created_at")
    .eq("shift_id", shiftId)
    .order("created_at", { ascending: false });

  if (error) throw fromDbError(error);
  return (data ?? []).map((row) => ({
    id: row.id,
    kind: row.kind,
    category:
      (row as typeof row & { category?: string | null }).category ?? null,
    amount: Number(row.amount),
    reason: row.reason,
    createdAt: row.created_at,
  }));
}

export type InvoiceTheme = "classic" | "modern" | "luxury" | "compact";

export type PosSettings = {
  locationId: string;
  receiptHeader: string | null;
  gstin: string | null;
  phone: string | null;
  footerNote: string | null;
  upiId: string | null;
  upiPayeeName: string | null;
  invoiceTheme: InvoiceTheme;
  invoiceAccent: string;
  invoiceTitle: string;
  showLogo: boolean;
  showMrpSavings: boolean;
  showGstSplit: boolean;
  showAssociate: boolean;
  showAmountWords: boolean;
  showUpiQr: boolean;
  termsText: string | null;
  bankDetails: string | null;
  signatureLabel: string;
};

export async function getPosSettings(
  locationId: string,
): Promise<PosSettings | null> {
  const supabase = await createClient();
  let { data, error } = await supabase
    .from("pos_settings")
    .select(
      "location_id, receipt_header, gstin, phone, footer_note, upi_id, upi_payee_name, invoice_theme, invoice_accent, invoice_title, show_logo, show_mrp_savings, show_gst_split, show_associate, show_amount_words, show_upi_qr, terms_text, bank_details, signature_label",
    )
    .eq("location_id", locationId)
    .maybeSingle();

  if (error && (error.code === "42703" || error.code === "PGRST204")) {
    const fb = await supabase
      .from("pos_settings")
      .select(
        "location_id, receipt_header, gstin, phone, footer_note, upi_id, upi_payee_name",
      )
      .eq("location_id", locationId)
      .maybeSingle();
    data = fb.data as typeof data;
    error = fb.error;
  }

  if (error) throw fromDbError(error);
  if (!data) return null;
  const row = data as typeof data & {
    upi_id?: string | null;
    upi_payee_name?: string | null;
    invoice_theme?: InvoiceTheme | null;
    invoice_accent?: string | null;
    invoice_title?: string | null;
    show_logo?: boolean | null;
    show_mrp_savings?: boolean | null;
    show_gst_split?: boolean | null;
    show_associate?: boolean | null;
    show_amount_words?: boolean | null;
    show_upi_qr?: boolean | null;
    terms_text?: string | null;
    bank_details?: string | null;
    signature_label?: string | null;
  };
  return {
    locationId: row.location_id,
    receiptHeader: row.receipt_header,
    gstin: row.gstin,
    phone: row.phone,
    footerNote: row.footer_note,
    upiId: row.upi_id ?? null,
    upiPayeeName: row.upi_payee_name ?? null,
    invoiceTheme: row.invoice_theme ?? "classic",
    invoiceAccent: row.invoice_accent ?? "#0f172a",
    invoiceTitle: row.invoice_title ?? "Tax Invoice",
    showLogo: row.show_logo ?? true,
    showMrpSavings: row.show_mrp_savings ?? true,
    showGstSplit: row.show_gst_split ?? true,
    showAssociate: row.show_associate ?? true,
    showAmountWords: row.show_amount_words ?? true,
    showUpiQr: row.show_upi_qr ?? true,
    termsText: row.terms_text ?? null,
    bankDetails: row.bank_details ?? null,
    signatureLabel: row.signature_label ?? "Authorised Signatory",
  };
}

export type SaleListRow = {
  id: string;
  saleNo: string;
  status: string;
  grandTotal: number;
  dueTotal: number;
  createdAt: string;
  customerName: string | null;
  customerPhone: string | null;
  salesAssociateName: string | null;
  paymentLabel: string;
  itemCount: number;
  returnedTotal: number;
  returnCount: number;
};

export type SaleStageFilter =
  "all" | "completed" | "due" | "voided" | "returned";

function formatTenderSummary(methods: string[]): string {
  if (methods.length === 0) return "Unpaid";
  const unique = [...new Set(methods.map((m) => m.toUpperCase()))];
  if (unique.length === 1) return unique[0];
  return `Split (${unique.join("/")})`;
}

export async function listSalesPage(opts: {
  locationId: string;
  search?: string;
  stage?: SaleStageFilter;
  fromIso?: string;
  toIso?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ rows: SaleListRow[]; total: number }> {
  const supabase = await createClient();
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(Math.max(1, opts.pageSize ?? 25), 100);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("sales")
    .select(
      "id, sale_no, status, grand_total, due_total, created_at, customer_name, customer_phone, sales_associate_name",
      { count: "exact" },
    )
    .eq("location_id", opts.locationId);

  if (opts.stage === "completed") {
    query = query.eq("status", "completed");
  } else if (opts.stage === "voided") {
    query = query.eq("status", "voided");
  } else if (opts.stage === "due") {
    query = query.eq("status", "completed").gt("due_total", 0);
  } else if (opts.stage === "returned") {
    const { data: returnedRows, error: retFilterError } = await supabase
      .from("sales_returns")
      .select("sale_id")
      .eq("location_id", opts.locationId);
    if (retFilterError) throw fromDbError(retFilterError);
    const returnedSaleIds = Array.from(
      new Set((returnedRows ?? []).map((r) => r.sale_id)),
    );
    if (returnedSaleIds.length === 0) {
      return { rows: [], total: 0 };
    }
    query = query.in("id", returnedSaleIds);
  }

  if (opts.fromIso) query = query.gte("created_at", opts.fromIso);
  if (opts.toIso) query = query.lt("created_at", opts.toIso);

  const trimmedSearch = opts.search?.trim();
  if (trimmedSearch) {
    const safe = trimmedSearch.replace(/[%,()\\]/g, "").trim();
    if (safe) {
      const pattern = `%${safe}%`;
      query = query.or(
        `sale_no.ilike.${pattern},customer_name.ilike.${pattern},customer_phone.ilike.${pattern},sales_associate_name.ilike.${pattern}`,
      );
    }
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw fromDbError(error);

  const rows = data ?? [];
  const saleIds = rows.map((row) => row.id);
  const methodsBySale = new Map<string, string[]>();
  const qtyBySale = new Map<string, number>();
  const returnedTotalBySale = new Map<string, number>();
  const returnCountBySale = new Map<string, number>();

  if (saleIds.length > 0) {
    const [tendersRes, linesRes, returnsRes] = await Promise.all([
      supabase
        .from("sale_tenders")
        .select("sale_id, method")
        .in("sale_id", saleIds),
      supabase.from("sale_lines").select("sale_id, qty").in("sale_id", saleIds),
      supabase
        .from("sales_returns")
        .select("sale_id, refund_total")
        .in("sale_id", saleIds),
    ]);
    if (tendersRes.error) throw fromDbError(tendersRes.error);
    if (linesRes.error) throw fromDbError(linesRes.error);
    if (returnsRes.error) throw fromDbError(returnsRes.error);
    for (const ret of returnsRes.data ?? []) {
      returnedTotalBySale.set(
        ret.sale_id,
        (returnedTotalBySale.get(ret.sale_id) ?? 0) + Number(ret.refund_total),
      );
      returnCountBySale.set(
        ret.sale_id,
        (returnCountBySale.get(ret.sale_id) ?? 0) + 1,
      );
    }

    for (const tender of tendersRes.data ?? []) {
      const list = methodsBySale.get(tender.sale_id) ?? [];
      list.push(tender.method);
      methodsBySale.set(tender.sale_id, list);
    }
    for (const line of linesRes.data ?? []) {
      qtyBySale.set(
        line.sale_id,
        (qtyBySale.get(line.sale_id) ?? 0) + line.qty,
      );
    }
  }

  return {
    rows: rows.map((row) => ({
      id: row.id,
      saleNo: row.sale_no,
      status: row.status,
      grandTotal: Number(row.grand_total),
      dueTotal: Number(row.due_total),
      createdAt: row.created_at,
      customerName: row.customer_name,
      customerPhone: row.customer_phone,
      salesAssociateName: row.sales_associate_name,
      paymentLabel:
        row.status === "voided"
          ? "Voided"
          : formatTenderSummary(methodsBySale.get(row.id) ?? []),
      itemCount: qtyBySale.get(row.id) ?? 0,
      returnedTotal: returnedTotalBySale.get(row.id) ?? 0,
      returnCount: returnCountBySale.get(row.id) ?? 0,
    })),
    total: count ?? rows.length,
  };
}

export type PosSalesBreakdowns = {
  openDueCount: number;
  openDueTotal: number;
  todayMwallet: number;
  todayMcoins: number;
  todayByAssociate: {
    key: string;
    label: string;
    value: number;
    billCount: number;
    qtySold: number;
  }[];
};

export async function getPosSalesBreakdowns(
  locationId: string,
): Promise<PosSalesBreakdowns> {
  const supabase = await createClient();
  const todayIst = istDate.format(new Date());
  const todayFromIso = `${todayIst}T00:00:00+05:30`;

  const [duesRes, todaySalesRes] = await Promise.all([
    supabase
      .from("sales")
      .select("due_total")
      .eq("location_id", locationId)
      .eq("status", "completed")
      .gt("due_total", 0)
      .limit(1000),
    supabase
      .from("sales")
      .select("id, sales_associate_name, grand_total")
      .eq("location_id", locationId)
      .eq("status", "completed")
      .gte("created_at", todayFromIso)
      .limit(1000),
  ]);

  if (duesRes.error) throw fromDbError(duesRes.error);
  if (todaySalesRes.error) throw fromDbError(todaySalesRes.error);

  const dues = duesRes.data ?? [];
  const openDueTotal = dues.reduce(
    (sum, row) => sum + Number(row.due_total),
    0,
  );

  const todaySales = todaySalesRes.data ?? [];
  const qtyBySale = new Map<string, number>();
  let todayMwallet = 0;
  let todayMcoins = 0;

  if (todaySales.length > 0) {
    const saleIds = todaySales.map((row) => row.id);
    const [linesRes, loyaltyTendersRes] = await Promise.all([
      supabase.from("sale_lines").select("sale_id, qty").in("sale_id", saleIds),
      supabase
        .from("sale_tenders")
        .select("method, amount")
        .in("sale_id", saleIds)
        .in("method", ["mwallet", "mcoins"]),
    ]);
    if (linesRes.error) throw fromDbError(linesRes.error);
    if (loyaltyTendersRes.error) throw fromDbError(loyaltyTendersRes.error);

    for (const line of linesRes.data ?? []) {
      qtyBySale.set(
        line.sale_id,
        (qtyBySale.get(line.sale_id) ?? 0) + Number(line.qty),
      );
    }
    for (const tender of loyaltyTendersRes.data ?? []) {
      if (tender.method === "mwallet") {
        todayMwallet += Number(tender.amount ?? 0);
      } else if (tender.method === "mcoins") {
        todayMcoins += Number(tender.amount ?? 0);
      }
    }
  }

  const byAssoc = new Map<
    string,
    { value: number; billCount: number; qtySold: number }
  >();
  for (const row of todaySales) {
    const label = row.sales_associate_name?.trim() || "Unassigned";
    const cur = byAssoc.get(label) ?? { value: 0, billCount: 0, qtySold: 0 };
    cur.value += Number(row.grand_total);
    cur.billCount += 1;
    cur.qtySold += qtyBySale.get(row.id) ?? 0;
    byAssoc.set(label, cur);
  }

  return {
    openDueCount: dues.length,
    openDueTotal: Math.round(openDueTotal * 100) / 100,
    todayMwallet: Math.round(todayMwallet * 100) / 100,
    todayMcoins: Math.round(todayMcoins * 100) / 100,
    todayByAssociate: [...byAssoc.entries()]
      .map(([label, stats]) => ({
        key: label,
        label,
        value: Math.round(stats.value * 100) / 100,
        billCount: stats.billCount,
        qtySold: stats.qtySold,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8),
  };
}

export type PosSalesMetrics = {
  todayCount: number;
  todayTotal: number;
  todayCash: number;
  todayUpi: number;
  todayCard: number;
  todayAvgBill: number;
  todayRefundCount: number;
  todayRefundTotal: number;
  monthCount: number;
  monthTotal: number;
  monthAvgBill: number;
};

export async function getPosSalesMetrics(
  locationId: string,
): Promise<PosSalesMetrics> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_pos_sales_metrics", {
    p_location_id: locationId,
  });
  if (error) throw fromDbError(error);
  const row = (data && typeof data === "object" ? data : {}) as Record<
    string,
    unknown
  >;
  const num = (key: string) => Number(row[key] ?? 0);
  return {
    todayCount: num("today_count"),
    todayTotal: num("today_total"),
    todayCash: num("today_cash"),
    todayUpi: num("today_upi"),
    todayCard: num("today_card"),
    todayAvgBill: num("today_avg_bill"),
    todayRefundCount: num("today_refund_count"),
    todayRefundTotal: num("today_refund_total"),
    monthCount: num("month_count"),
    monthTotal: num("month_total"),
    monthAvgBill: num("month_avg_bill"),
  };
}

export type PosDashboard = {
  salesTotal: number;
  billCount: number;
  avgBill: number;
  refundTotal: number;
  refundCount: number;
  cashTotal: number;
  upiTotal: number;
  cardTotal: number;
  daily: {
    day: string;
    salesTotal: number;
    billCount: number;
    refundsTotal: number;
  }[];
  topProducts: {
    key: string;
    label: string;
    value: number;
    revenue: number;
  }[];
  byLocation: { key: string; label: string; value: number }[];
  recentSales: {
    saleId: string;
    saleNo: string;
    total: number;
    locationCode: string;
    createdAt: string;
  }[];
  openShiftCount: number;
};

function dashboardList(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (row): row is Record<string, unknown> =>
          row !== null && typeof row === "object",
      )
    : [];
}

export async function getPosDashboard(
  locationId: string | null,
  fromDay: string,
  toDay: string,
): Promise<PosDashboard> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_pos_dashboard", {
    p_location_id: locationId as unknown as string,
    p_from_day: fromDay,
    p_to_day: toDay,
  });
  if (error) throw fromDbError(error);
  const row = (data && typeof data === "object" ? data : {}) as Record<
    string,
    unknown
  >;
  const num = (key: string) => Number(row[key] ?? 0);
  return {
    salesTotal: num("sales_total"),
    billCount: num("bill_count"),
    avgBill: num("avg_bill"),
    refundTotal: num("refund_total"),
    refundCount: num("refund_count"),
    cashTotal: num("cash_total"),
    upiTotal: num("upi_total"),
    cardTotal: num("card_total"),
    daily: dashboardList(row.daily).map((day) => ({
      day: String(day.day ?? ""),
      salesTotal: Number(day.sales_total ?? 0),
      billCount: Number(day.bill_count ?? 0),
      refundsTotal: Number(day.refunds_total ?? 0),
    })),
    topProducts: dashboardList(row.top_products).map((product) => ({
      key: String(product.key ?? ""),
      label: String(product.label ?? ""),
      value: Number(product.value ?? 0),
      revenue: Number(product.revenue ?? 0),
    })),
    byLocation: dashboardList(row.by_location).map((location) => ({
      key: String(location.key ?? ""),
      label: String(location.label ?? ""),
      value: Number(location.value ?? 0),
    })),
    recentSales: dashboardList(row.recent_sales).map((sale) => ({
      saleId: String(sale.sale_id ?? ""),
      saleNo: String(sale.sale_no ?? ""),
      total: Number(sale.total ?? 0),
      locationCode: String(sale.location_code ?? ""),
      createdAt: String(sale.created_at ?? ""),
    })),
    openShiftCount: num("open_shift_count"),
  };
}

export async function getPosOpenDues(
  locationId?: string | null,
): Promise<{ count: number; total: number }> {
  const supabase = await createClient();
  let query = supabase
    .from("sales")
    .select("due_total")
    .eq("status", "completed")
    .gt("due_total", 0)
    .limit(2000);
  if (locationId) {
    query = query.eq("location_id", locationId);
  }
  const { data, error } = await query;
  if (error) throw fromDbError(error);
  const rows = (data ?? []) as { due_total: number | string | null }[];
  return {
    count: rows.length,
    total: rows.reduce((sum, row) => sum + Number(row.due_total ?? 0), 0),
  };
}

export type SaleLine = {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  variantName: string;
  hsnCode: string | null;
  gstRate: number;
  qty: number;
  mrp: number | null;
  unitPrice: number;
  discountAmount: number;
  taxableValue: number;
  gstAmount: number;
  lineTotal: number;
  costAmount: number;
  priceOverride: boolean;
  returnedQty: number;
  refundedAmount: number;
};

export type SaleTender = {
  id: string;
  method: string;
  amount: number;
  reference: string | null;
};

export type SaleReturn = {
  id: string;
  returnNo: string;
  reason: string;
  refundTotal: number;
  createdAt: string;
  lines: {
    id: string;
    saleLineId: string;
    qty: number;
    refundAmount: number;
  }[];
  tenders: {
    id: string;
    method: string;
    amount: number;
    reference: string | null;
  }[];
};

export type SaleDetail = {
  id: string;
  saleNo: string;
  status: string;
  locationId: string;
  shiftId: string;
  customerId: string | null;
  customerExternalId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerGstin: string | null;
  salesAssociateId: string | null;
  salesAssociateName: string | null;
  billDiscountType: string;
  billDiscountValue: number;
  billDiscountAmount: number;
  extraChargeAmount: number;
  extraChargeLabel: string | null;
  notes: string | null;
  taxableTotal: number;
  gstTotal: number;
  discountTotal: number;
  grandTotal: number;
  paidTotal: number;
  dueTotal: number;
  soldBy: string;
  createdAt: string;
  voidedAt: string | null;
  voidReason: string | null;
  location: { code: string; name: string; address: string | null };
  lines: SaleLine[];
  tenders: SaleTender[];
  returns: SaleReturn[];
  returnedTotal: number;
};

export async function getSale(id: string): Promise<SaleDetail | null> {
  const supabase = await createClient();
  const { data: sale, error } = await supabase
    .from("sales")
    .select(
      "id, sale_no, status, location_id, shift_id, customer_id, customer_name, customer_phone, customer_gstin, sales_associate_id, sales_associate_name, bill_discount_type, bill_discount_value, bill_discount_amount, extra_charge_amount, extra_charge_label, notes, taxable_total, gst_total, discount_total, grand_total, paid_total, due_total, sold_by, created_at, voided_at, void_reason",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!sale) return null;

  const [
    locationResult,
    lineResult,
    tenderResult,
    returnResult,
    allocResult,
    customerResult,
  ] = await Promise.all([
    supabase
      .from("locations")
      .select("code, name, address")
      .eq("id", sale.location_id)
      .maybeSingle(),
    supabase
      .from("sale_lines")
      .select(
        "id, variant_id, sku, product_name, variant_name, hsn_code, gst_rate, qty, mrp, unit_price, discount_amount, taxable_value, gst_amount, line_total, cost_amount, price_override",
      )
      .eq("sale_id", id)
      .order("created_at"),
    supabase
      .from("sale_tenders")
      .select("id, method, amount, reference")
      .eq("sale_id", id)
      .order("created_at"),
    supabase
      .from("sales_returns")
      .select("id, return_no, reason, refund_total, created_at")
      .eq("sale_id", id)
      .order("created_at"),
    supabase
      .from("sale_line_allocations")
      .select("sale_line_id, returned_qty")
      .eq("sale_id", id),
    sale.customer_id
      ? supabase
          .from("customers")
          .select("external_customer_id")
          .eq("id", sale.customer_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  for (const result of [
    locationResult,
    lineResult,
    tenderResult,
    returnResult,
    allocResult,
  ]) {
    if (result.error) throw fromDbError(result.error);
  }

  const returns = returnResult.data ?? [];
  const returnIds = returns.map((row) => row.id);
  const [returnLineResult, returnTenderResult] =
    returnIds.length === 0
      ? [
          {
            data: [] as {
              id: string;
              return_id: string;
              sale_line_id: string;
              qty: number;
              refund_amount: number;
            }[],
            error: null,
          },
          {
            data: [] as {
              id: string;
              return_id: string;
              method: string;
              amount: number;
              reference: string | null;
            }[],
            error: null,
          },
        ]
      : await Promise.all([
          supabase
            .from("sale_return_lines")
            .select("id, return_id, sale_line_id, qty, refund_amount")
            .in("return_id", returnIds)
            .order("created_at"),
          supabase
            .from("sale_return_tenders")
            .select("id, return_id, method, amount, reference")
            .in("return_id", returnIds)
            .order("created_at"),
        ]);
  if (returnLineResult.error) throw fromDbError(returnLineResult.error);
  if (returnTenderResult.error) throw fromDbError(returnTenderResult.error);

  const returnedByLine = new Map<string, { qty: number; refund: number }>();
  for (const line of returnLineResult.data ?? []) {
    const entry = returnedByLine.get(line.sale_line_id) ?? {
      qty: 0,
      refund: 0,
    };
    entry.qty += line.qty;
    entry.refund += Number(line.refund_amount);
    returnedByLine.set(line.sale_line_id, entry);
  }

  const lines: SaleLine[] = (lineResult.data ?? []).map((row) => {
    const returned = returnedByLine.get(row.id);
    return {
      id: row.id,
      variantId: row.variant_id,
      sku: row.sku,
      productName: row.product_name,
      variantName: row.variant_name,
      hsnCode: row.hsn_code,
      gstRate: Number(row.gst_rate),
      qty: row.qty,
      mrp: row.mrp === null ? null : Number(row.mrp),
      unitPrice: Number(row.unit_price),
      discountAmount: Number(row.discount_amount),
      taxableValue: Number(row.taxable_value),
      gstAmount: Number(row.gst_amount),
      lineTotal: Number(row.line_total),
      costAmount: Number(row.cost_amount),
      priceOverride: row.price_override,
      returnedQty: returned?.qty ?? 0,
      refundedAmount: returned?.refund ?? 0,
    };
  });

  const returnRows: SaleReturn[] = returns.map((row) => ({
    id: row.id,
    returnNo: row.return_no,
    reason: row.reason,
    refundTotal: Number(row.refund_total),
    createdAt: row.created_at,
    lines: (returnLineResult.data ?? [])
      .filter((line) => line.return_id === row.id)
      .map((line) => ({
        id: line.id,
        saleLineId: line.sale_line_id,
        qty: line.qty,
        refundAmount: Number(line.refund_amount),
      })),
    tenders: (returnTenderResult.data ?? [])
      .filter((tender) => tender.return_id === row.id)
      .map((tender) => ({
        id: tender.id,
        method: tender.method,
        amount: Number(tender.amount),
        reference: tender.reference,
      })),
  }));

  return {
    id: sale.id,
    saleNo: sale.sale_no,
    status: sale.status,
    locationId: sale.location_id,
    shiftId: sale.shift_id,
    customerId: sale.customer_id ?? null,
    customerExternalId:
      (customerResult.data as { external_customer_id?: string | null } | null)
        ?.external_customer_id ?? null,
    customerName: sale.customer_name,
    customerPhone: sale.customer_phone,
    customerGstin: sale.customer_gstin,
    salesAssociateId:
      (sale as typeof sale & { sales_associate_id?: string | null })
        .sales_associate_id ?? null,
    salesAssociateName: sale.sales_associate_name,
    billDiscountType: sale.bill_discount_type,
    billDiscountValue: Number(sale.bill_discount_value),
    billDiscountAmount: Number(sale.bill_discount_amount),
    extraChargeAmount: Number(sale.extra_charge_amount),
    extraChargeLabel: sale.extra_charge_label,
    notes: sale.notes,
    taxableTotal: Number(sale.taxable_total),
    gstTotal: Number(sale.gst_total),
    discountTotal: Number(sale.discount_total),
    grandTotal: Number(sale.grand_total),
    paidTotal: Number(sale.paid_total),
    dueTotal: Number(sale.due_total),
    soldBy: sale.sold_by,
    createdAt: sale.created_at,
    voidedAt: sale.voided_at,
    voidReason: sale.void_reason,
    location: locationResult.data ?? {
      code: "",
      name: "",
      address: null,
    },
    lines,
    tenders: (tenderResult.data ?? []).map((row) => ({
      id: row.id,
      method: row.method,
      amount: Number(row.amount),
      reference: row.reference,
    })),
    returns: returnRows,
    returnedTotal: returnRows.reduce((sum, row) => sum + row.refundTotal, 0),
  };
}

export async function openPosShift(
  input: OpenShiftInput,
  idempotencyKey: string,
) {
  return runOperation("pos.shift.open", async () => {
    const station = await requireStation();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("pos_open_shift", {
      p_station_session_token: station.token,
      p_opening_float: input.openingFloat,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
    return data as unknown as {
      shift_id: string;
      shift_no: string;
      location_id: string;
      station_id: string;
    };
  });
}

export async function recordCashMovement(
  input: CashMovementInput,
  idempotencyKey: string,
) {
  return runOperation("pos.shift.cash", async () => {
    const station = await requireStation();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("pos_record_cash_movement", {
      p_station_session_token: station.token,
      p_shift_id: input.shiftId,
      p_kind: input.kind,
      p_amount: input.amount,
      p_reason: input.reason,
      p_idempotency_key: idempotencyKey,
      p_category: input.category ?? null,
    });
    if (error) throw fromDbError(error);
    return data as unknown as { movement_id: string };
  });
}

export async function closePosShift(
  input: CloseShiftInput,
  idempotencyKey: string,
) {
  return runOperation("pos.shift.close", async () => {
    const station = await requireStation();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("pos_close_shift", {
      p_station_session_token: station.token,
      p_shift_id: input.shiftId,
      p_counted_cash: input.countedCash,
      p_notes: input.notes ?? "",
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
    return data as unknown as {
      shift_id: string;
      expected_cash: number;
      counted_cash: number;
      cash_difference: number;
    };
  });
}

export type PosCustomer = {
  id: string;
  name: string;
  phone: string | null;
  email?: string | null;
  memberCode?: string | null;
  gstin: string | null;
  source?: "pos" | "online";
};

function customerSearchValue(value: string) {
  return value
    .replace(/[,()"'\\*%]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

/** Saved customers matching name, phone, email, or Member ID. */
export async function searchPosCustomers(
  input: CustomerSearchInput,
): Promise<PosCustomer[]> {
  const value = customerSearchValue(input.query ?? "");
  if (!value) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, phone, email, member_code, gstin, source")
    .or(
      `name.ilike.*${value}*,phone.ilike.*${value}*,email.ilike.*${value}*,member_code.ilike.*${value}*`,
    )
    .order("name")
    .limit(20);
  if (error) throw fromDbError(error);
  return (
    (data ?? []) as {
      id: string;
      name: string;
      phone: string | null;
      email?: string | null;
      member_code?: string | null;
      gstin: string | null;
      source?: string | null;
    }[]
  ).map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email ?? null,
    memberCode: row.member_code ?? null,
    gstin: row.gstin,
    source: row.source === "online" ? "online" : "pos",
  }));
}

export async function findPosCustomerByMemberCode(
  memberCode: string,
): Promise<PosCustomer | null> {
  const clean = memberCode.trim().toUpperCase();
  if (!clean) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, phone, email, member_code, gstin, source")
    .ilike("member_code", clean)
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) return null;
  const row = data as {
    id: string;
    name: string;
    phone: string | null;
    email?: string | null;
    member_code?: string | null;
    gstin: string | null;
    source?: string | null;
  };
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email ?? null,
    memberCode: row.member_code ?? null,
    gstin: row.gstin,
    source: row.source === "online" ? "online" : "pos",
  };
}

export type PosCustomerDirectorySort =
  "newest" | "spend" | "online" | "due" | "recent";

export type PosCustomerDirectoryRow = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  memberCode: string | null;
  gstin: string | null;
  source: "pos" | "online";
  billCount: number;
  totalSpend: number;
  dueTotal: number;
  lastSaleAt: string | null;
  onlineOrderCount: number;
  onlineSpend: number;
  lastOnlineOrderAt: string | null;
};

export type PosCustomerDirectoryResult = {
  rows: PosCustomerDirectoryRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: {
    totalCustomers: number;
    onlineCustomers: number;
    storeSpend: number;
    onlineSpend: number;
    totalDue: number;
    dueCustomerCount: number;
  };
};

export type PosCustomerSaleRow = {
  id: string;
  saleNo: string;
  status: string;
  grandTotal: number;
  paidTotal: number;
  dueTotal: number;
  createdAt: string;
  itemsSummary: string | null;
};

export type PosCustomerTopItem = {
  key: string;
  variantId: string | null;
  sku: string | null;
  name: string;
  variantTitle: string | null;
  totalQty: number;
  storeQty: number;
  onlineQty: number;
  lastPurchasedAt: string;
};

export type PosCustomerDetail = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  memberCode: string | null;
  gstin: string | null;
  source: "pos" | "online";
  externalCustomerId: string | null;
  createdAt: string;
  billCount: number;
  totalSpend: number;
  dueTotal: number;
  onlineOrderCount: number;
  onlineSpend: number;
  sales: PosCustomerSaleRow[];
  onlineOrders: OnlineCustomerOrderRow[];
  topItems: PosCustomerTopItem[];
  readyPickupOrders: OnlineCustomerOrderRow[];
  loyaltyWallet: OnlineLoyaltyWalletBalance | null;
};

export async function listPosCustomersDirectory(options?: {
  query?: string;
  source?: "pos" | "online" | "";
  dueOnly?: boolean;
  sort?: PosCustomerDirectorySort;
  page?: number;
  pageSize?: number;
}): Promise<PosCustomerDirectoryResult> {
  const supabase = await createClient();
  const clean = customerSearchValue(options?.query ?? "");
  const sourceFilter = options?.source ?? "";
  const dueOnly = Boolean(options?.dueOnly);
  const sort: PosCustomerDirectorySort = options?.sort ?? "newest";
  const pageSize = Math.max(1, Math.min(200, options?.pageSize ?? 50));
  const requestedPage = Math.max(1, options?.page ?? 1);

  type RawCustomer = {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    member_code?: string | null;
    gstin: string | null;
    source?: string | null;
    external_customer_id?: string | null;
    created_at: string;
  };

  // Fetch all matching customers (paginated in 1000-row chunks so directory > 1000 works).
  const customers: RawCustomer[] = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    let req = supabase
      .from("customers")
      .select(
        "id, name, phone, email, member_code, gstin, source, external_customer_id, created_at",
      )
      .order("created_at", { ascending: false })
      .range(offset, offset + 999);
    if (clean) {
      req = req.or(
        `name.ilike.*${clean}*,phone.ilike.*${clean}*,email.ilike.*${clean}*,member_code.ilike.*${clean}*`,
      );
    }
    if (sourceFilter === "pos" || sourceFilter === "online") {
      req = req.eq("source", sourceFilter);
    }
    const { data, error } = await req;
    if (error) throw fromDbError(error);
    const batch = (data ?? []) as RawCustomer[];
    customers.push(...batch);
    if (batch.length < 1000) break;
  }

  if (customers.length === 0) {
    return {
      rows: [],
      totalCount: 0,
      page: 1,
      pageSize,
      totalPages: 1,
      summary: {
        totalCustomers: 0,
        onlineCustomers: 0,
        storeSpend: 0,
        onlineSpend: 0,
        totalDue: 0,
        dueCustomerCount: 0,
      },
    };
  }

  const ids = customers.map((c) => c.id);
  const extIds = [
    ...new Set(
      customers
        .map((c) => c.external_customer_id)
        .filter((v): v is string => Boolean(v)),
    ),
  ];

  // Fetch completed sales for these customers in chunks to avoid URL limits.
  type RawSaleAgg = {
    customer_id: string | null;
    grand_total: number | string;
    due_total: number | string;
    created_at: string;
  };
  const salesRows: RawSaleAgg[] = [];
  const salesPromises: Promise<RawSaleAgg[]>[] = [];
  for (let i = 0; i < ids.length; i += 300) {
    const chunk = ids.slice(i, i + 300);
    salesPromises.push(
      Promise.resolve(
        supabase
          .from("sales")
          .select("customer_id, grand_total, due_total, created_at")
          .eq("status", "completed")
          .in("customer_id", chunk),
      ).then(({ data, error }) => {
        if (error) throw fromDbError(error);
        return (data ?? []) as RawSaleAgg[];
      }),
    );
  }

  const [saleChunks, onlineSummaries] = await Promise.all([
    Promise.all(salesPromises),
    fetchOnlineCustomerOrderSummaries(extIds),
  ]);
  for (const chunk of saleChunks) salesRows.push(...chunk);

  const agg = new Map<
    string,
    { count: number; spend: number; due: number; lastAt: string | null }
  >();
  for (const row of salesRows) {
    if (!row.customer_id) continue;
    const cur = agg.get(row.customer_id) ?? {
      count: 0,
      spend: 0,
      due: 0,
      lastAt: null,
    };
    cur.count += 1;
    cur.spend += Number(row.grand_total ?? 0);
    cur.due += Number(row.due_total ?? 0);
    if (!cur.lastAt || row.created_at > cur.lastAt) {
      cur.lastAt = row.created_at;
    }
    agg.set(row.customer_id, cur);
  }

  const allMapped: PosCustomerDirectoryRow[] = customers.map((customer) => {
    const stats = agg.get(customer.id);
    const onlineStats = customer.external_customer_id
      ? onlineSummaries.get(customer.external_customer_id)
      : undefined;
    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email ?? null,
      memberCode: customer.member_code ?? null,
      gstin: customer.gstin,
      source: customer.source === "online" ? "online" : "pos",
      billCount: stats?.count ?? 0,
      totalSpend: stats?.spend ?? 0,
      dueTotal: stats?.due ?? 0,
      lastSaleAt: stats?.lastAt ?? null,
      onlineOrderCount: onlineStats?.orderCount ?? 0,
      onlineSpend: onlineStats?.onlineSpend ?? 0,
      lastOnlineOrderAt: onlineStats?.lastOrderAt ?? null,
    };
  });

  const summary = {
    totalCustomers: allMapped.length,
    onlineCustomers: allMapped.filter((r) => r.source === "online").length,
    storeSpend: allMapped.reduce((sum, r) => sum + r.totalSpend, 0),
    onlineSpend: allMapped.reduce((sum, r) => sum + r.onlineSpend, 0),
    totalDue: allMapped.reduce((sum, r) => sum + r.dueTotal, 0),
    dueCustomerCount: allMapped.filter((r) => r.dueTotal > 0).length,
  };

  const filtered = dueOnly
    ? allMapped.filter((row) => row.dueTotal > 0)
    : allMapped;

  if (sort === "spend") {
    filtered.sort(
      (a, b) => b.totalSpend + b.onlineSpend - (a.totalSpend + a.onlineSpend),
    );
  } else if (sort === "online") {
    filtered.sort(
      (a, b) =>
        b.onlineSpend - a.onlineSpend ||
        b.onlineOrderCount - a.onlineOrderCount,
    );
  } else if (sort === "due") {
    filtered.sort((a, b) => b.dueTotal - a.dueTotal);
  } else if (sort === "recent") {
    const latestOf = (r: PosCustomerDirectoryRow) => {
      if (r.lastSaleAt && r.lastOnlineOrderAt) {
        return r.lastSaleAt > r.lastOnlineOrderAt
          ? r.lastSaleAt
          : r.lastOnlineOrderAt;
      }
      return r.lastSaleAt ?? r.lastOnlineOrderAt ?? "";
    };
    filtered.sort((a, b) => latestOf(b).localeCompare(latestOf(a)));
  }

  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const start = (page - 1) * pageSize;

  return {
    rows: filtered.slice(start, start + pageSize),
    totalCount,
    page,
    pageSize,
    totalPages,
    summary,
  };
}

export async function createPosCustomer(input: {
  name: string;
  phone?: string;
  email?: string;
  gstin?: string;
}): Promise<{ id: string }> {
  return runOperation("pos.customer.create", async () => {
    const locations = await listPosLocations();
    const fallbackLocations =
      locations.length > 0
        ? locations
        : (await listLocations()).filter(
            (l) => l.is_active && !l.is_system && l.type !== "in_transit",
          );
    const locationId = fallbackLocations[0]?.id;
    if (!locationId) {
      throw new AppError(
        "NOT_FOUND",
        "No active branch available to attach this customer.",
        400,
      );
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_pos_customer", {
      p_location_id: locationId,
      p_name: input.name.trim(),
      p_phone: input.phone?.trim() || null,
      p_email: input.email?.trim() || null,
      p_gstin: input.gstin?.trim() || null,
    });
    if (error) throw fromDbError(error);
    return { id: String(data) };
  });
}

export async function updatePosCustomer(input: {
  customerId: string;
  name: string;
  phone?: string;
  email?: string;
  gstin?: string;
}): Promise<{ id: string }> {
  return runOperation("pos.customer.update", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("update_pos_customer", {
      p_customer_id: input.customerId,
      p_name: input.name.trim(),
      p_phone: input.phone?.trim() || null,
      p_email: input.email?.trim() || null,
      p_gstin: input.gstin?.trim() || null,
    });
    if (error) throw fromDbError(error);
    return { id: String(data) };
  });
}

export async function mergePosCustomers(input: {
  primaryId: string;
  duplicateId: string;
}): Promise<{ primaryId: string; movedSales: number }> {
  return runOperation("pos.customer.merge", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("merge_pos_customers", {
      p_primary_id: input.primaryId,
      p_duplicate_id: input.duplicateId,
    });
    if (error) throw fromDbError(error);
    const row = (data && typeof data === "object" ? data : {}) as Record<
      string,
      unknown
    >;
    return {
      primaryId: String(row.primary_id ?? input.primaryId),
      movedSales: Number(row.moved_sales ?? 0),
    };
  });
}

export type DuplicatePhoneGroup = {
  phone10: string;
  customers: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    source: "pos" | "online";
  }[];
};

export async function listDuplicatePhoneCustomers(): Promise<
  DuplicatePhoneGroup[]
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, phone, email, source, external_customer_id")
    .not("phone", "is", null)
    .order("created_at", { ascending: true })
    .limit(5000);
  if (error) return [];

  const byPhone10 = new Map<
    string,
    (DuplicatePhoneGroup["customers"][number] & {
      externalCustomerId: string | null;
    })[]
  >();
  for (const row of (data ?? []) as {
    id: string;
    name: string;
    phone: string | null;
    email?: string | null;
    source?: string | null;
    external_customer_id?: string | null;
  }[]) {
    const digits = (row.phone ?? "").replace(/\D/g, "");
    if (digits.length < 7) continue;
    const key = digits.slice(-10);
    const list = byPhone10.get(key) ?? [];
    list.push({
      id: row.id,
      name: row.name,
      phone: row.phone,
      email: row.email ?? null,
      source:
        row.source === "online" || row.external_customer_id ? "online" : "pos",
      externalCustomerId: row.external_customer_id ?? null,
    });
    byPhone10.set(key, list);
  }

  return [...byPhone10.entries()]
    .filter(
      ([, list]) => list.length > 1 && list.some((c) => !c.externalCustomerId),
    )
    .map(([phone10, customers]) => ({
      phone10,
      customers: customers.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        email: c.email,
        source: c.source,
      })),
    }))
    .slice(0, 20);
}

export async function getPosCustomerDetail(
  customerId: string,
): Promise<PosCustomerDetail | null> {
  const supabase = await createClient();
  const [{ data: customer, error }, { data: sales, error: salesErr }] =
    await Promise.all([
      supabase
        .from("customers")
        .select(
          "id, name, phone, email, member_code, gstin, source, external_customer_id, created_at",
        )
        .eq("id", customerId)
        .maybeSingle(),
      supabase
        .from("sales")
        .select(
          "id, sale_no, status, grand_total, paid_total, due_total, created_at",
        )
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

  if (error) throw fromDbError(error);
  if (salesErr) throw fromDbError(salesErr);
  if (!customer) return null;

  const typedCustomer = customer as {
    id: string;
    name: string;
    phone: string | null;
    email?: string | null;
    gstin: string | null;
    source?: string | null;
    external_customer_id?: string | null;
    created_at: string;
  };

  const saleRows = (sales ?? []) as {
    id: string;
    sale_no: string;
    status: string;
    grand_total: number | string;
    paid_total: number | string;
    due_total: number | string;
    created_at: string;
  }[];

  const saleIds = saleRows.map((s) => s.id);
  const [{ data: lineRows, error: lineErr }, onlineOrders, loyaltyWallet] =
    await Promise.all([
      saleIds.length > 0
        ? supabase
            .from("sale_lines")
            .select("sale_id, variant_id, sku, product_name, variant_name, qty")
            .in("sale_id", saleIds)
        : Promise.resolve({ data: [], error: null }),
      fetchOnlineCustomerOrders({
        externalCustomerId: typedCustomer.external_customer_id ?? null,
        phone: typedCustomer.phone,
        limit: 50,
      }),
      fetchOnlineLoyaltyWalletBalance(typedCustomer.external_customer_id),
    ]);
  if (lineErr) throw fromDbError(lineErr);

  type RawSaleLine = {
    sale_id: string;
    variant_id: string | null;
    sku: string | null;
    product_name: string;
    variant_name: string | null;
    qty: number;
  };
  const linesBySale = new Map<string, RawSaleLine[]>();
  for (const line of (lineRows ?? []) as RawSaleLine[]) {
    const list = linesBySale.get(line.sale_id) ?? [];
    list.push(line);
    linesBySale.set(line.sale_id, list);
  }

  const mappedSales: PosCustomerSaleRow[] = saleRows.map((row) => {
    const lines = linesBySale.get(row.id) ?? [];
    const totalQty = lines.reduce((sum, l) => sum + Number(l.qty ?? 0), 0);
    const first = lines[0];
    const itemsSummary = first
      ? `${totalQty} item${totalQty === 1 ? "" : "s"} · ${first.product_name}${lines.length > 1 ? ` +${lines.length - 1} more` : ""}`
      : null;
    return {
      id: row.id,
      saleNo: row.sale_no,
      status: row.status,
      grandTotal: Number(row.grand_total ?? 0),
      paidTotal: Number(row.paid_total ?? 0),
      dueTotal: Number(row.due_total ?? 0),
      createdAt: row.created_at,
      itemsSummary,
    };
  });

  const itemMap = new Map<string, PosCustomerTopItem>();
  for (const sale of saleRows) {
    if (sale.status !== "completed") continue;
    for (const line of linesBySale.get(sale.id) ?? []) {
      const key =
        line.variant_id ||
        line.sku ||
        `${line.product_name}::${line.variant_name ?? ""}`;
      const cur = itemMap.get(key) ?? {
        key,
        variantId: line.variant_id,
        sku: line.sku,
        name: line.product_name,
        variantTitle: line.variant_name,
        totalQty: 0,
        storeQty: 0,
        onlineQty: 0,
        lastPurchasedAt: sale.created_at,
      };
      const qty = Number(line.qty ?? 0);
      cur.totalQty += qty;
      cur.storeQty += qty;
      if (sale.created_at > cur.lastPurchasedAt) {
        cur.lastPurchasedAt = sale.created_at;
      }
      itemMap.set(key, cur);
    }
  }

  for (const order of onlineOrders) {
    if (order.status === "cancelled") continue;
    for (const item of order.items) {
      const key = item.sku || `${item.name}::${item.variantTitle ?? ""}`;
      const cur = itemMap.get(key) ?? {
        key,
        variantId: null,
        sku: item.sku,
        name: item.name,
        variantTitle: item.variantTitle,
        totalQty: 0,
        storeQty: 0,
        onlineQty: 0,
        lastPurchasedAt: order.createdAt,
      };
      cur.totalQty += item.qty;
      cur.onlineQty += item.qty;
      if (!cur.sku && item.sku) cur.sku = item.sku;
      if (order.createdAt > cur.lastPurchasedAt) {
        cur.lastPurchasedAt = order.createdAt;
      }
      itemMap.set(key, cur);
    }
  }

  const topItems = [...itemMap.values()]
    .sort(
      (a, b) =>
        b.totalQty - a.totalQty ||
        b.lastPurchasedAt.localeCompare(a.lastPurchasedAt),
    )
    .slice(0, 12);

  const completed = mappedSales.filter((s) => s.status === "completed");
  const activeOnline = onlineOrders.filter((o) => o.status !== "cancelled");
  const readyPickupOrders = onlineOrders.filter(
    (o) =>
      o.orderType === "pickup" &&
      (o.status === "ready_for_pickup" || o.status === "confirmed"),
  );

  return {
    id: typedCustomer.id,
    name: typedCustomer.name,
    phone: typedCustomer.phone,
    email: typedCustomer.email ?? null,
    memberCode:
      (typedCustomer as { member_code?: string | null }).member_code ?? null,
    gstin: typedCustomer.gstin,
    source: typedCustomer.source === "online" ? "online" : "pos",
    externalCustomerId: typedCustomer.external_customer_id ?? null,
    createdAt: typedCustomer.created_at,
    billCount: completed.length,
    totalSpend: completed.reduce((sum, s) => sum + s.grandTotal, 0),
    dueTotal: completed.reduce((sum, s) => sum + s.dueTotal, 0),
    onlineOrderCount: activeOnline.length,
    onlineSpend: activeOnline.reduce((sum, o) => sum + o.total, 0),
    sales: mappedSales,
    onlineOrders,
    topItems,
    readyPickupOrders,
    loyaltyWallet,
  };
}

export async function syncOnlineCustomersToPos(): Promise<{
  inserted: number;
  updated: number;
}> {
  return runOperation("pos.customers.sync_online", async () => {
    const locations = await listPosLocations();
    const fallbackLocations =
      locations.length > 0
        ? locations
        : (await listLocations()).filter(
            (l) => l.is_active && !l.is_system && l.type !== "in_transit",
          );
    const locationId = fallbackLocations[0]?.id;
    if (!locationId) {
      throw new AppError(
        "NOT_FOUND",
        "No active branch available to attach synced customers.",
        400,
      );
    }

    const onlineCustomers = await fetchOnlineCustomers();
    if (onlineCustomers.length === 0) {
      return { inserted: 0, updated: 0 };
    }

    const supabase = await createClient();
    let inserted = 0;
    let updated = 0;
    const chunkSize = 500;
    for (let i = 0; i < onlineCustomers.length; i += chunkSize) {
      const chunk = onlineCustomers.slice(i, i + chunkSize);
      const { data, error } = await supabase.rpc("sync_online_customers", {
        p_location_id: locationId,
        p_customers: chunk.map((c) => ({
          external_id: c.externalId,
          name: c.name,
          phone: c.phone,
          email: c.email,
          member_code: c.memberCode,
        })),
      });
      if (error) throw fromDbError(error);
      const result = (data && typeof data === "object" ? data : {}) as Record<
        string,
        unknown
      >;
      inserted += Number(result.inserted ?? 0);
      updated += Number(result.updated ?? 0);
    }
    return { inserted, updated };
  });
}

export async function verifyPosWalletBarcode(code: string): Promise<{
  customer: PosCustomer;
  tokenId: string;
  code: string;
  expiresAt: string;
  loyaltyWallet: OnlineLoyaltyWalletBalance;
}> {
  return runOperation("pos.wallet.verify_barcode", async () => {
    const token = await verifyWalletBarcodeToken(code);
    const supabase = await createClient();

    const { data: initialCustomer, error: custErr } = await supabase
      .from("customers")
      .select("id, name, phone, member_code, gstin, source")
      .eq("external_customer_id", token.userId)
      .maybeSingle();
    if (custErr) throw fromDbError(custErr);
    let customerRow = initialCustomer;

    if (!customerRow) {
      const locations = await listPosLocations();
      const locationId = locations[0]?.id;
      if (!locationId) {
        throw new AppError(
          "NOT_FOUND",
          "No active POS location available.",
          400,
        );
      }
      const { error: syncErr } = await supabase.rpc("sync_online_customers", {
        p_location_id: locationId,
        p_customers: [
          {
            external_id: token.userId,
            name: token.fullName || token.phone || "Online Customer",
            phone: token.phone,
            email: null,
          },
        ],
      });
      if (syncErr) throw fromDbError(syncErr);

      const refetch = await supabase
        .from("customers")
        .select("id, name, phone, member_code, gstin, source")
        .eq("external_customer_id", token.userId)
        .maybeSingle();
      if (refetch.error) throw fromDbError(refetch.error);
      customerRow = refetch.data;
    }

    if (!customerRow) {
      throw new AppError(
        "NOT_FOUND",
        "Could not resolve customer record for this wallet.",
        404,
      );
    }

    const typed = customerRow as {
      id: string;
      name: string;
      phone: string | null;
      gstin: string | null;
      source?: string | null;
    };

    return {
      customer: {
        id: typed.id,
        name: typed.name,
        phone: typed.phone,
        memberCode:
          (typed as { member_code?: string | null }).member_code ?? null,
        gstin: typed.gstin,
        source: typed.source === "online" ? "online" : "pos",
      },
      tokenId: token.tokenId,
      code: token.code,
      expiresAt: token.expiresAt,
      loyaltyWallet: {
        walletBalance: token.walletBalance,
        coinBalance: 0,
        tier: null,
      },
    };
  });
}

export async function verifyPosMcoinsPin(
  customerId: string,
  pin: string,
): Promise<{ verificationId: string; expiresAt: string; coinBalance: number }> {
  return runOperation("pos.mcoins.verify_pin", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("customers")
      .select("external_customer_id")
      .eq("id", customerId)
      .maybeSingle();
    if (error) throw fromDbError(error);
    const externalId =
      (data as { external_customer_id?: string | null } | null)
        ?.external_customer_id ?? null;
    if (!externalId) {
      throw new AppError(
        "VALIDATION_FAILED",
        "Customer is not linked to an online store account.",
        400,
      );
    }
    const verif = await verifyLoyaltyPosPin(externalId, pin);
    const balance = await fetchOnlineLoyaltyWalletBalance(externalId);
    return {
      ...verif,
      coinBalance: balance?.coinBalance ?? 0,
    };
  });
}

export async function getNextPosInvoicePreview(
  locationId?: string,
): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "get_next_pos_invoice_preview",
      locationId ? { p_location_id: locationId } : {},
    );
    if (error || !data) return null;
    return String(data);
  } catch {
    return null;
  }
}

export async function completeSale(
  input: CompleteSaleInput,
  idempotencyKey: string,
) {
  return runOperation("pos.sale.complete", async () => {
    const station = await requireStation();
    if (input.locationId !== station.locationId) {
      throw new AppError(
        "LOCATION_FORBIDDEN",
        "This station belongs to a different location.",
        403,
      );
    }
    const supabase = await createClient();

    const mwalletAmount = Number(
      input.tenders
        .filter((t) => t.method === "mwallet")
        .reduce((sum, t) => sum + t.amount, 0)
        .toFixed(2),
    );
    const mcoinsAmount = Number(
      input.tenders
        .filter((t) => t.method === "mcoins")
        .reduce((sum, t) => sum + t.amount, 0)
        .toFixed(2),
    );

    let externalCustomerId: string | null = null;
    if (mwalletAmount > 0 || mcoinsAmount > 0) {
      if (!input.customerId) {
        throw new AppError(
          "VALIDATION_FAILED",
          "Select an online-linked customer to use MWallet or MCoins.",
          400,
        );
      }
      if (
        mcoinsAmount > 0 &&
        Math.abs(mcoinsAmount - Math.round(mcoinsAmount)) > 1e-6
      ) {
        throw new AppError(
          "VALIDATION_FAILED",
          "MCoins redemption must be a whole number of coins.",
          400,
        );
      }
      const { data: custRow, error: custErr } = await supabase
        .from("customers")
        .select("external_customer_id")
        .eq("id", input.customerId)
        .maybeSingle();
      if (custErr) throw fromDbError(custErr);
      externalCustomerId =
        (custRow as { external_customer_id?: string | null } | null)
          ?.external_customer_id ?? null;
      if (!externalCustomerId) {
        throw new AppError(
          "VALIDATION_FAILED",
          "This customer is not linked to an online store account.",
          400,
        );
      }
      if (mwalletAmount > 0 && !input.walletTokenId) {
        throw new AppError(
          "VALIDATION_FAILED",
          "Scan the customer's MWallet store barcode to authorize MWallet payment.",
          400,
        );
      }
      if (mcoinsAmount > 0 && !input.mcoinsVerificationId) {
        throw new AppError(
          "VALIDATION_FAILED",
          "Verify the customer's 4-digit MCoins PIN before redeeming MCoins.",
          400,
        );
      }
      const balance = await fetchOnlineLoyaltyWalletBalance(externalCustomerId);
      if (!balance) {
        throw new AppError(
          "INTERNAL",
          "Could not verify MWallet / MCoins balance.",
          502,
        );
      }
      if (mwalletAmount > balance.walletBalance + 0.001) {
        throw new AppError(
          "CONFLICT",
          `Insufficient MWallet balance (available ₹${balance.walletBalance.toFixed(2)}).`,
          409,
        );
      }
      if (mcoinsAmount > balance.coinBalance) {
        throw new AppError(
          "CONFLICT",
          `Insufficient MCoins balance (available ${balance.coinBalance}).`,
          409,
        );
      }
    }

    const { data, error } = await supabase.rpc(
      "pos_complete_sale_with_customer",
      {
        p_station_session_token: station.token,
        p_lines: input.lines.map((line) => ({
          variant_id: line.variantId,
          ...(line.batchId ? { batch_id: line.batchId } : {}),
          qty: line.qty,
          ...(line.unitPrice === undefined
            ? {}
            : { unit_price: line.unitPrice }),
          ...(line.discount === undefined ? {} : { discount: line.discount }),
        })),
        p_tenders: input.tenders.map((tender) => ({
          method: tender.method,
          amount: tender.amount,
          ...(tender.reference ? { reference: tender.reference } : {}),
        })),
        p_customer_id: (input.customerId ?? null) as unknown as string,
        p_customer_name: input.customerName ?? "",
        p_customer_phone: input.customerPhone ?? "",
        p_customer_gstin: input.customerGstin ?? "",
        p_notes: input.notes ?? "",
        p_idempotency_key: idempotencyKey,
        p_sales_associate_id: input.salesAssociateId ?? null,
        p_bill_discount_type: input.billDiscountType ?? "none",
        p_bill_discount_value: input.billDiscountValue ?? 0,
        p_extra_charge_amount: input.extraChargeAmount ?? 0,
        p_extra_charge_label: input.extraChargeLabel ?? null,
        p_coupon_code: input.couponCode ?? null,
      },
    );
    if (error) throw fromDbError(error);
    const result = data as unknown as {
      sale_id: string;
      sale_no: string;
      grand_total: number;
      paid_total: number;
      due_total: number;
      station_id: string;
    };

    if (externalCustomerId && mwalletAmount > 0) {
      await debitOnlineWalletForPosSale({
        externalCustomerId,
        amount: mwalletAmount,
        saleId: result.sale_id,
        note: `POS bill ${result.sale_no}`,
        tokenId: input.walletTokenId,
      });
    }
    if (externalCustomerId && mcoinsAmount > 0) {
      await redeemOnlineCoinsForPosSale({
        externalCustomerId,
        amount: Math.round(mcoinsAmount),
        saleId: result.sale_id,
        note: `${Math.round(mcoinsAmount)} M Coins redeemed at POS (${result.sale_no})`,
        verificationId: input.mcoinsVerificationId,
      });
    }

    const giftCardAmount = input.tenders
      .filter((t) => t.method === "gift_card")
      .reduce((sum, t) => sum + t.amount, 0);
    if (giftCardAmount > 0) {
      if (!input.giftCardId) {
        throw new AppError(
          "VALIDATION_FAILED",
          "Validate a gift card before applying gift card payment.",
          400,
        );
      }
      const { error: gcErr } = await supabase.rpc(
        "pos_redeem_gift_card" as never,
        {
          p_gift_card_id: input.giftCardId,
          p_amount: giftCardAmount,
          p_sale_id: result.sale_id,
          p_note: `POS bill ${result.sale_no}`,
        } as never,
      );
      if (gcErr) throw fromDbError(gcErr);
    }

    if (input.promoId && input.promoName && !input.couponCode) {
      await supabase.rpc(
        "pos_tag_sale_promo" as never,
        {
          p_sale_id: result.sale_id,
          p_promo_id: input.promoId,
          p_promo_name: input.promoName,
        } as never,
      );
    }

    await syncSaleSnapshotToOnline(result.sale_id);

    return result;
  });
}

async function syncSaleSnapshotToOnline(saleId: string) {
  try {
    const sale = await getSale(saleId);
    if (!sale?.customerExternalId) return;

    const variantIds = [
      ...new Set(sale.lines.map((l) => l.variantId).filter(Boolean)),
    ];
    const barcodeMap = new Map<string, string>();
    if (variantIds.length > 0) {
      const supabase = await createClient();
      const { data: barcodeRows } = await supabase
        .from("product_barcodes")
        .select("variant_id, barcode, kind")
        .in("variant_id", variantIds)
        .order("created_at", { ascending: true });
      for (const row of barcodeRows ?? []) {
        if (!row.variant_id || !row.barcode) continue;
        const existing = barcodeMap.get(row.variant_id);
        if (!existing || row.kind !== "internal") {
          barcodeMap.set(row.variant_id, row.barcode);
        }
      }
    }

    const coinsEarned =
      sale.status === "completed" ? computePosEarnedCoins(sale.tenders) : 0;

    await upsertPosStorePurchaseToOnline({
      id: sale.id,
      userId: sale.customerExternalId,
      saleNo: sale.saleNo,
      locationName: sale.location.name,
      status: sale.status === "voided" ? "voided" : "completed",
      grandTotal: sale.grandTotal,
      paidTotal: sale.paidTotal,
      dueTotal: sale.dueTotal,
      returnedTotal: sale.returnedTotal,
      discountTotal: sale.discountTotal,
      billDiscountAmount: sale.billDiscountAmount,
      extraChargeAmount: sale.extraChargeAmount,
      extraChargeLabel: sale.extraChargeLabel,
      gstTotal: sale.gstTotal,
      coinsEarned,
      tenders: sale.tenders.map((t) => ({
        method: t.method,
        amount: t.amount,
      })),
      items: sale.lines.map((l) => ({
        sku: l.sku,
        barcode: barcodeMap.get(l.variantId) ?? null,
        productName: l.productName,
        variantName: l.variantName,
        qty: l.qty,
        unitPrice: l.unitPrice,
        discountAmount: l.discountAmount,
        lineTotal: l.lineTotal,
      })),
      purchasedAt: sale.createdAt,
    });

    if (sale.status === "completed") {
      const eligibleAmount = sale.tenders
        .filter(
          (t) =>
            t.method !== "mwallet" &&
            t.method !== "mcoins" &&
            t.method !== "gift_card",
        )
        .reduce((sum, t) => sum + t.amount, 0);
      if (eligibleAmount >= 100) {
        await awardOnlineCoinsForPosSale({
          externalCustomerId: sale.customerExternalId,
          saleId: sale.id,
          saleNo: sale.saleNo,
          eligibleAmount,
        });
      }
    }
  } catch {
    // Non-fatal: POS sale is already committed.
  }
}

export async function voidSale(input: VoidSaleInput, idempotencyKey: string) {
  return runOperation("pos.sale.void", async () => {
    const station = await requireStation();
    const supabase = await createClient();
    const saleBefore = await getSale(input.saleId);

    const { data, error } = await supabase.rpc("pos_void_sale", {
      p_station_session_token: station.token,
      p_sale_id: input.saleId,
      p_reason: input.reason,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);

    if (saleBefore?.customerExternalId) {
      const mwalletPaid = saleBefore.tenders
        .filter((t) => t.method === "mwallet")
        .reduce((sum, t) => sum + t.amount, 0);
      if (mwalletPaid > 0) {
        await creditOnlineWalletForPosVoid({
          externalCustomerId: saleBefore.customerExternalId,
          amount: mwalletPaid,
          saleId: input.saleId,
          note: `POS bill ${saleBefore.saleNo} voided`,
        });
      }
      try {
        await reverseOnlineCoinsForPosSale({
          externalCustomerId: saleBefore.customerExternalId,
          saleId: input.saleId,
          reversalId: input.saleId,
          ratio: 1,
          note: `POS bill ${saleBefore.saleNo} voided`,
        });
      } catch {
        // Non-fatal: POS void is already committed.
      }
    }

    await syncSaleSnapshotToOnline(input.saleId);

    return data as unknown as { sale_id: string; status: string };
  });
}

export async function createSaleReturn(
  input: ReturnSaleInput,
  idempotencyKey: string,
) {
  return runOperation("pos.sale.return", async () => {
    const station = await requireStation();
    const supabase = await createClient();

    const mwalletRefund = Number(
      input.tenders
        .filter((t) => t.method === "mwallet")
        .reduce((sum, t) => sum + t.amount, 0)
        .toFixed(2),
    );
    let saleMeta: SaleDetail | null = null;
    if (mwalletRefund > 0) {
      saleMeta = await getSale(input.saleId);
      if (!saleMeta?.customerExternalId) {
        throw new AppError(
          "VALIDATION_FAILED",
          "MWallet refund requires a customer linked to an online store account.",
          400,
        );
      }
    }

    const { data, error } = await supabase.rpc("pos_create_sale_return", {
      p_station_session_token: station.token,
      p_sale_id: input.saleId,
      p_lines: input.lines.map((line) => ({
        sale_line_id: line.saleLineId,
        qty: line.qty,
      })),
      p_tenders: input.tenders.map((tender) => ({
        method: tender.method,
        amount: tender.amount,
        ...(tender.reference ? { reference: tender.reference } : {}),
      })),
      p_reason: input.reason,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
    const result = data as unknown as {
      return_id: string;
      return_no: string;
      refund_total: number;
    };

    if (mwalletRefund > 0 && saleMeta?.customerExternalId) {
      await creditOnlineWalletForPosReturn({
        externalCustomerId: saleMeta.customerExternalId,
        amount: mwalletRefund,
        returnId: result.return_id,
        note: `POS return ${result.return_no} (bill ${saleMeta.saleNo})`,
      });
    }

    try {
      const returnSale = saleMeta ?? (await getSale(input.saleId));
      if (
        returnSale?.customerExternalId &&
        returnSale.grandTotal > 0 &&
        result.refund_total > 0
      ) {
        await reverseOnlineCoinsForPosSale({
          externalCustomerId: returnSale.customerExternalId,
          saleId: input.saleId,
          reversalId: result.return_id,
          ratio: result.refund_total / returnSale.grandTotal,
          note: `POS return ${result.return_no} (bill ${returnSale.saleNo})`,
        });
      }
    } catch {
      // Non-fatal: POS return is already committed.
    }

    await syncSaleSnapshotToOnline(input.saleId);

    return result;
  });
}

export async function savePosSettings(input: PosSettingsInput) {
  return runOperation("pos.settings.update", async () => {
    const user = await getCurrentUser();
    const supabase = await createClient();
    const { error } = await supabase.from("pos_settings").upsert(
      {
        location_id: input.locationId,
        receipt_header: input.receiptHeader || null,
        gstin: input.gstin || null,
        phone: input.phone || null,
        footer_note: input.footerNote || null,
        upi_id: input.upiId || null,
        upi_payee_name: input.upiPayeeName || null,
        invoice_theme: input.invoiceTheme,
        invoice_accent: input.invoiceAccent,
        invoice_title: input.invoiceTitle,
        show_logo: input.showLogo,
        show_mrp_savings: input.showMrpSavings,
        show_gst_split: input.showGstSplit,
        show_associate: input.showAssociate,
        show_amount_words: input.showAmountWords,
        show_upi_qr: input.showUpiQr,
        terms_text: input.termsText || null,
        bank_details: input.bankDetails || null,
        signature_label: input.signatureLabel,
        updated_by: user?.id ?? null,
      } as never,
      { onConflict: "location_id" },
    );
    if (error) throw fromDbError(error);
    return { location_id: input.locationId };
  });
}

export type PosCouponRow = {
  id: string;
  code: string;
  description: string | null;
  discountType: "percent" | "amount";
  discountValue: number;
  minBillAmount: number;
  maxDiscountAmount: number | null;
  locationId: string | null;
  locationCode: string | null;
  locationName: string | null;
  startsAt: string | null;
  endsAt: string | null;
  maxUses: number | null;
  usedCount: number;
  isActive: boolean;
};

export type ValidatedPosCoupon = {
  id: string;
  code: string;
  description: string | null;
  discountType: "percent" | "amount";
  discountValue: number;
  minBillAmount: number;
  maxDiscountAmount: number | null;
  discountAmount: number;
};

export type PosCouponOption = {
  id: string;
  code: string;
  description: string | null;
  discountType: "percent" | "amount";
  discountValue: number;
  minBillAmount: number;
  maxDiscountAmount: number | null;
  startsAt: string | null;
  endsAt: string | null;
  maxUses: number | null;
  usedCount: number;
};

export async function listLocationPosCoupons(
  locationId: string,
): Promise<PosCouponOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_coupons")
    .select(
      "id, code, description, discount_type, discount_value, min_bill_amount, max_discount_amount, starts_at, ends_at, max_uses, used_count",
    )
    .eq("is_active", true)
    .or(`location_id.is.null,location_id.eq.${locationId}`)
    .order("code");

  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return [];
    throw fromDbError(error);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    code: row.code,
    description: row.description,
    discountType: row.discount_type === "amount" ? "amount" : "percent",
    discountValue: Number(row.discount_value),
    minBillAmount: Number(row.min_bill_amount),
    maxDiscountAmount:
      row.max_discount_amount == null ? null : Number(row.max_discount_amount),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    maxUses: row.max_uses,
    usedCount: Number(row.used_count ?? 0),
  }));
}

export async function listAdminPosCoupons(): Promise<PosCouponRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_coupons")
    .select(
      "id, code, description, discount_type, discount_value, min_bill_amount, max_discount_amount, location_id, starts_at, ends_at, max_uses, used_count, is_active, locations(code, name)",
    )
    .order("created_at", { ascending: false });

  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return [];
    throw fromDbError(error);
  }

  return (
    (data ?? []) as unknown as {
      id: string;
      code: string;
      description: string | null;
      discount_type: string;
      discount_value: number | string;
      min_bill_amount: number | string;
      max_discount_amount: number | string | null;
      location_id: string | null;
      starts_at: string | null;
      ends_at: string | null;
      max_uses: number | null;
      used_count: number;
      is_active: boolean;
      locations:
        | { code: string; name: string }
        | { code: string; name: string }[]
        | null;
    }[]
  ).map((row) => {
    const loc = one(row.locations);
    return {
      id: row.id,
      code: row.code,
      description: row.description,
      discountType: row.discount_type === "amount" ? "amount" : "percent",
      discountValue: Number(row.discount_value),
      minBillAmount: Number(row.min_bill_amount),
      maxDiscountAmount:
        row.max_discount_amount == null
          ? null
          : Number(row.max_discount_amount),
      locationId: row.location_id,
      locationCode: loc?.code ?? null,
      locationName: loc?.name ?? null,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      maxUses: row.max_uses,
      usedCount: row.used_count,
      isActive: row.is_active,
    };
  });
}

export async function getAdminPosCoupon(
  id: string,
): Promise<PosCouponRow | null> {
  const rows = await listAdminPosCoupons();
  return rows.find((row) => row.id === id) ?? null;
}

export async function createAdminPosCoupon(input: CreatePosCouponInput) {
  return runOperation("admin.pos_coupon.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("admin_create_pos_coupon", {
      p_code: input.code,
      p_description: input.description ?? null,
      p_discount_type: input.discountType,
      p_discount_value: input.discountValue,
      p_min_bill_amount: input.minBillAmount,
      p_max_discount_amount: input.maxDiscountAmount ?? null,
      p_location_id: input.locationId ?? null,
      p_starts_at: input.startsAt ?? null,
      p_ends_at: input.endsAt ?? null,
      p_max_uses: input.maxUses ?? null,
    });
    if (error) throw fromDbError(error);
    return data as { id: string; code: string };
  });
}

export async function updateAdminPosCoupon(input: UpdatePosCouponInput) {
  return runOperation("admin.pos_coupon.update", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("admin_update_pos_coupon", {
      p_id: input.couponId,
      p_code: input.code,
      p_description: input.description ?? null,
      p_discount_type: input.discountType,
      p_discount_value: input.discountValue,
      p_min_bill_amount: input.minBillAmount,
      p_max_discount_amount: input.maxDiscountAmount ?? null,
      p_location_id: input.locationId ?? null,
      p_starts_at: input.startsAt ?? null,
      p_ends_at: input.endsAt ?? null,
      p_max_uses: input.maxUses ?? null,
      p_is_active: input.isActive,
    });
    if (error) throw fromDbError(error);
    return data as { id: string; code: string };
  });
}

export async function validatePosCoupon(
  input: ValidatePosCouponInput,
): Promise<ValidatedPosCoupon> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("validate_pos_coupon", {
    p_location_id: input.locationId,
    p_code: input.code,
    p_subtotal: input.subtotal,
  });
  if (error) throw fromDbError(error);
  const row = (data && typeof data === "object" ? data : {}) as Record<
    string,
    unknown
  >;
  return {
    id: String(row.id ?? ""),
    code: String(row.code ?? ""),
    description: row.description == null ? null : String(row.description),
    discountType: row.discount_type === "amount" ? "amount" : "percent",
    discountValue: Number(row.discount_value ?? 0),
    minBillAmount: Number(row.min_bill_amount ?? 0),
    maxDiscountAmount:
      row.max_discount_amount == null ? null : Number(row.max_discount_amount),
    discountAmount: Number(row.discount_amount ?? 0),
  };
}

export type AdminPosPromo = PosPromoRule & {
  locationCode: string | null;
  locationName: string | null;
  createdAt: string;
  updatedAt: string;
};

type RawPromoRow = {
  id: string;
  name: string;
  promo_type: string;
  buy_qty: number;
  get_qty: number;
  get_discount_pct: number | string;
  min_bill_total: number | string;
  discount_value: number | string;
  target_brand: string | null;
  target_category: string | null;
  location_id: string | null;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

function mapPromoRow(row: RawPromoRow): PosPromoRule {
  return {
    id: row.id,
    name: row.name,
    promoType: row.promo_type as PromoType,
    buyQty: Number(row.buy_qty ?? 2),
    getQty: Number(row.get_qty ?? 1),
    getDiscountPct: Number(row.get_discount_pct ?? 100),
    minBillTotal: Number(row.min_bill_total ?? 0),
    discountValue: Number(row.discount_value ?? 0),
    targetBrand: row.target_brand,
    targetCategory: row.target_category,
    locationId: row.location_id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    isActive: row.is_active,
  };
}

export async function listActiveLocationPromos(
  locationId: string,
): Promise<PosPromoRule[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_promos" as never)
    .select(
      "id, name, promo_type, buy_qty, get_qty, get_discount_pct, min_bill_total, discount_value, target_brand, target_category, location_id, starts_at, ends_at, is_active, created_at, updated_at",
    )
    .eq("is_active", true)
    .or(`location_id.is.null,location_id.eq.${locationId}`)
    .order("created_at", { ascending: false });
  if (error) {
    // Graceful fallback if migration has not yet been applied
    if (error.code === "42P01" || error.code === "PGRST205") return [];
    throw fromDbError(error);
  }
  return ((data ?? []) as unknown as RawPromoRow[]).map(mapPromoRow);
}

export async function listAdminPosPromos(): Promise<AdminPosPromo[]> {
  await requirePermission("admin.roles");
  const supabase = await createClient();
  const [res, locations] = await Promise.all([
    supabase
      .from("pos_promos" as never)
      .select(
        "id, name, promo_type, buy_qty, get_qty, get_discount_pct, min_bill_total, discount_value, target_brand, target_category, location_id, starts_at, ends_at, is_active, created_at, updated_at",
      )
      .order("created_at", { ascending: false }),
    listLocations(),
  ]);
  if (res.error) throw fromDbError(res.error);
  const locMap = new Map(locations.map((l) => [l.id, l]));
  return ((res.data ?? []) as unknown as RawPromoRow[]).map((row) => {
    const loc = row.location_id ? locMap.get(row.location_id) : undefined;
    return {
      ...mapPromoRow(row),
      locationCode: loc?.code ?? null,
      locationName: loc?.name ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

export async function getAdminPosPromo(
  id: string,
): Promise<AdminPosPromo | null> {
  await requirePermission("admin.roles");
  const rows = await listAdminPosPromos();
  return rows.find((r) => r.id === id) ?? null;
}

export async function createAdminPosPromo(input: CreatePosPromoInput) {
  return runOperation("admin.pos_promo.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "admin_create_pos_promo" as never,
      {
        p_name: input.name,
        p_promo_type: input.promoType,
        p_buy_qty: input.buyQty,
        p_get_qty: input.getQty,
        p_get_discount_pct: input.getDiscountPct,
        p_min_bill_total: input.minBillTotal,
        p_discount_value: input.discountValue,
        p_target_brand: input.targetBrand ?? null,
        p_target_category: input.targetCategory ?? null,
        p_location_id: input.locationId ?? null,
        p_starts_at: input.startsAt ?? null,
        p_ends_at: input.endsAt ?? null,
      } as never,
    );
    if (error) throw fromDbError(error);
    return data as unknown as { id: string; name: string };
  });
}

export async function updateAdminPosPromo(input: UpdatePosPromoInput) {
  return runOperation("admin.pos_promo.update", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "admin_update_pos_promo" as never,
      {
        p_id: input.promoId,
        p_name: input.name,
        p_promo_type: input.promoType,
        p_buy_qty: input.buyQty,
        p_get_qty: input.getQty,
        p_get_discount_pct: input.getDiscountPct,
        p_min_bill_total: input.minBillTotal,
        p_discount_value: input.discountValue,
        p_target_brand: input.targetBrand ?? null,
        p_target_category: input.targetCategory ?? null,
        p_location_id: input.locationId ?? null,
        p_starts_at: input.startsAt ?? null,
        p_ends_at: input.endsAt ?? null,
        p_is_active: input.isActive,
      } as never,
    );
    if (error) throw fromDbError(error);
    return data as unknown as { id: string; name: string };
  });
}

export type PosGiftCardRow = {
  id: string;
  code: string;
  initialAmount: number;
  balance: number;
  issuedToName: string | null;
  issuedToPhone: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
};

export async function listAdminGiftCards(): Promise<PosGiftCardRow[]> {
  await requirePermission("admin.roles");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_gift_cards" as never)
    .select(
      "id, code, initial_amount, balance, issued_to_name, issued_to_phone, expires_at, is_active, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return [];
    throw fromDbError(error);
  }
  return (
    (data ?? []) as unknown as {
      id: string;
      code: string;
      initial_amount: number | string;
      balance: number | string;
      issued_to_name: string | null;
      issued_to_phone: string | null;
      expires_at: string | null;
      is_active: boolean;
      created_at: string;
    }[]
  ).map((r) => ({
    id: r.id,
    code: r.code,
    initialAmount: Number(r.initial_amount),
    balance: Number(r.balance),
    issuedToName: r.issued_to_name,
    issuedToPhone: r.issued_to_phone,
    expiresAt: r.expires_at,
    isActive: r.is_active,
    createdAt: r.created_at,
  }));
}

export async function createAdminGiftCard(input: CreateGiftCardInput) {
  return runOperation("admin.gift_card.create", async () => {
    await requirePermission("admin.roles");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "admin_create_gift_card" as never,
      {
        p_code: input.code ?? null,
        p_initial_amount: input.initialAmount,
        p_issued_to_name: input.issuedToName ?? null,
        p_issued_to_phone: input.issuedToPhone ?? null,
        p_expires_at: input.expiresAt ?? null,
      } as never,
    );
    if (error) throw fromDbError(error);
    return data as unknown as { id: string; code: string; balance: number };
  });
}

export async function validatePosGiftCard(code: string): Promise<{
  id: string;
  code: string;
  balance: number;
  issuedToName: string | null;
}> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "validate_pos_gift_card" as never,
    { p_code: code } as never,
  );
  if (error) throw fromDbError(error);
  const row = (data && typeof data === "object" ? data : {}) as Record<
    string,
    unknown
  >;
  return {
    id: String(row.id ?? ""),
    code: String(row.code ?? ""),
    balance: Number(row.balance ?? 0),
    issuedToName:
      row.issued_to_name == null ? null : String(row.issued_to_name),
  };
}
