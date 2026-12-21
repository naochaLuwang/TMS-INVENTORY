import "server-only";

import { createClient } from "@/lib/supabase/server";
import { AppError, fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import { getCurrentUser, requirePermission } from "@/lib/auth/session";
import { listLocations } from "@/modules/locations/server";
import { defaultPrice } from "./totals";
import {
  getPosStationSession,
  type PosStationSession,
} from "./station-session";
import type {
  CashMovementInput,
  CreateSalesAssociateInput,
  CreateStationInput,
  CustomerSearchInput,
  CloseShiftInput,
  CompleteSaleInput,
  OpenShiftInput,
  PosSettingsInput,
  ReturnSaleInput,
  UnlockStationInput,
  UpdateSalesAssociateInput,
  UpdateStationInput,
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
};

export type AdminSalesAssociate = {
  id: string;
  name: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export async function listLocationSalesAssociates(
  locationId: string,
): Promise<PosSalesAssociateOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_sales_associates")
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

export async function listAdminSalesAssociates(): Promise<
  AdminSalesAssociate[]
> {
  await requirePermission("admin.roles");
  const supabase = await createClient();
  const [result, locations] = await Promise.all([
    supabase
      .from("pos_sales_associates")
      .select("id, name, location_id, is_active, created_at, updated_at")
      .order("name"),
    listLocations(),
  ]);
  if (result.error) throw fromDbError(result.error);

  const locationById = new Map(
    locations.map((location) => [location.id, location]),
  );
  return (result.data ?? [])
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
    });
    if (error) throw fromDbError(error);
    return data as unknown as { id: string; location_id: string; name: string };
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
    });
    if (error) throw fromDbError(error);
    return data as unknown as { id: string; location_id: string; name: string };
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
  gstRate: number;
  mrp: number | null;
  price: number | null;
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
      "variant_id, batch_id, on_hand_qty, reserved_qty, product_variants!inner(sku, name, mrp, selling_price, product_id, products!inner(name, gst_rate, mrp, selling_price), product_barcodes(barcode)), product_batches(batch_no, expiry_date, selling_price)",
    )
    .eq("location_id", locationId)
    .eq("classification", "sellable")
    .gt("on_hand_qty", 0);

  if (error) throw fromDbError(error);

  const byBatch = new Map<string, PosProduct>();
  type VariantJoin = {
    sku: string;
    name: string;
    mrp: number | null;
    selling_price: number | null;
    products:
      | {
          name: string;
          gst_rate: number;
          mrp: number | null;
          selling_price: number | null;
        }
      | {
          name: string;
          gst_rate: number;
          mrp: number | null;
          selling_price: number | null;
        }[];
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
    byBatch.set(key, {
      variantId: row.variant_id,
      sku: variant.sku,
      barcodes: [...barcodes],
      productName: product.name,
      variantName: variant.name,
      gstRate: product.gst_rate,
      mrp: variant.mrp ?? product.mrp ?? null,
      price: defaultPrice({
        variantSelling: batchPrice ?? variant.selling_price,
        productSelling: product.selling_price,
        variantMrp: variant.mrp,
        productMrp: product.mrp,
      }),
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
  returnsCount: number;
  refundsTotal: number;
  refundsCash: number;
  refundsUpi: number;
  refundsCard: number;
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
    returnsCount: num("returns_count"),
    refundsTotal: num("refunds_total"),
    refundsCash: num("refunds_cash"),
    refundsUpi: num("refunds_upi"),
    refundsCard: num("refunds_card"),
    payInTotal: num("pay_in_total"),
    payOutTotal: num("pay_out_total"),
  };
}

export type CashMovementRow = {
  id: string;
  kind: string;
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
    .select("id, kind, amount, reason, created_at")
    .eq("shift_id", shiftId)
    .order("created_at", { ascending: false });

  if (error) throw fromDbError(error);
  return (data ?? []).map((row) => ({
    id: row.id,
    kind: row.kind,
    amount: Number(row.amount),
    reason: row.reason,
    createdAt: row.created_at,
  }));
}

export type PosSettings = {
  locationId: string;
  receiptHeader: string | null;
  gstin: string | null;
  phone: string | null;
  footerNote: string | null;
};

export async function getPosSettings(
  locationId: string,
): Promise<PosSettings | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_settings")
    .select("location_id, receipt_header, gstin, phone, footer_note")
    .eq("location_id", locationId)
    .maybeSingle();

  if (error) throw fromDbError(error);
  if (!data) return null;
  return {
    locationId: data.location_id,
    receiptHeader: data.receipt_header,
    gstin: data.gstin,
    phone: data.phone,
    footerNote: data.footer_note,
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
};

export type SaleStageFilter = "all" | "completed" | "due" | "voided";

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

  if (saleIds.length > 0) {
    const [tendersRes, linesRes] = await Promise.all([
      supabase
        .from("sale_tenders")
        .select("sale_id, method")
        .in("sale_id", saleIds),
      supabase.from("sale_lines").select("sale_id, qty").in("sale_id", saleIds),
    ]);
    if (tendersRes.error) throw fromDbError(tendersRes.error);
    if (linesRes.error) throw fromDbError(linesRes.error);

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
    })),
    total: count ?? rows.length,
  };
}

export type PosSalesBreakdowns = {
  openDueCount: number;
  openDueTotal: number;
  todayByAssociate: { key: string; label: string; value: number }[];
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
      .select("sales_associate_name, grand_total")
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

  const byAssoc = new Map<string, number>();
  for (const row of todaySalesRes.data ?? []) {
    const label = row.sales_associate_name?.trim() || "Unassigned";
    byAssoc.set(label, (byAssoc.get(label) ?? 0) + Number(row.grand_total));
  }

  return {
    openDueCount: dues.length,
    openDueTotal: Math.round(openDueTotal * 100) / 100,
    todayByAssociate: [...byAssoc.entries()]
      .map(([label, value]) => ({
        key: label,
        label,
        value: Math.round(value * 100) / 100,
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
  customerName: string | null;
  customerPhone: string | null;
  customerGstin: string | null;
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
      "id, sale_no, status, location_id, shift_id, customer_name, customer_phone, customer_gstin, sales_associate_name, bill_discount_type, bill_discount_value, bill_discount_amount, extra_charge_amount, extra_charge_label, notes, taxable_total, gst_total, discount_total, grand_total, paid_total, due_total, sold_by, created_at, voided_at, void_reason",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!sale) return null;

  const [locationResult, lineResult, tenderResult, returnResult, allocResult] =
    await Promise.all([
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
    customerName: sale.customer_name,
    customerPhone: sale.customer_phone,
    customerGstin: sale.customer_gstin,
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
  gstin: string | null;
};

function customerSearchValue(value: string) {
  return value
    .replace(/[,()"'\\*%]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

/** Saved customers at this location, newest first when no search text is given. */
export async function searchPosCustomers(
  input: CustomerSearchInput,
): Promise<PosCustomer[]> {
  const value = customerSearchValue(input.query ?? "");
  if (!value) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, phone, gstin")
    .or(`name.ilike.*${value}*,phone.ilike.*${value}*`)
    .order("name")
    .limit(20);
  if (error) throw fromDbError(error);
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone,
    gstin: row.gstin,
  }));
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
      },
    );
    if (error) throw fromDbError(error);
    return data as unknown as {
      sale_id: string;
      sale_no: string;
      grand_total: number;
      paid_total: number;
      due_total: number;
      station_id: string;
    };
  });
}

export async function voidSale(input: VoidSaleInput, idempotencyKey: string) {
  return runOperation("pos.sale.void", async () => {
    const station = await requireStation();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("pos_void_sale", {
      p_station_session_token: station.token,
      p_sale_id: input.saleId,
      p_reason: input.reason,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw fromDbError(error);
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
    return data as unknown as {
      return_id: string;
      return_no: string;
      refund_total: number;
    };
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
        updated_by: user?.id ?? null,
      },
      { onConflict: "location_id" },
    );
    if (error) throw fromDbError(error);
    return { location_id: input.locationId };
  });
}
