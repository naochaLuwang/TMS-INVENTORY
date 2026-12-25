import "server-only";

import { createClient } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import type {
  AdjustmentInput,
  MultiAdjustmentInput,
  AdjustmentTransitionInput,
  ConversionInput,
  MultiConversionInput,
  ConversionTransitionInput,
  CountApproveInput,
  CountCancelInput,
  CountSaveInput,
  CountStartInput,
  OpeningInput,
  QuarantineInput,
  QuarantineResolveInput,
  ReceiptInput,
  TransferInput,
} from "./schemas";

type Nested<T> = T | T[] | null;

function one<T>(value: Nested<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export type BalanceRow = {
  id: string;
  variantId: string;
  locationId: string;
  binId: string | null;
  onHand: number;
  reserved: number;
  avgUnitCost: number;
  classification: string;
  locationName: string;
  locationCode: string;
  sku: string;
  variantName: string;
  productName: string;
  batchNo: string | null;
  expiryDate: string | null;
  batchId: string | null;
  productId: string | null;
  sellingPrice: number | null;
  hasBatchPriceOverride: boolean;
};

export type MovementRow = {
  id: string;
  movementGroupId: string | null;
  movementType: string;
  signedQty: number;
  classification: string;
  createdAt: string;
  referenceType: string | null;
  referenceId: string | null;
  referenceNo: string | null;
  reason: string | null;
  locationName: string;
  sourceLocationName: string;
  destinationLocationName: string;
  sku: string;
  variantName: string;
  batchNo: string | null;
};

export type MovementFlowRow = {
  createdAt: string;
  movementType: string;
  signedQty: number;
  sku: string;
};

const movementSelect =
  "id, movement_group_id, movement_type, signed_qty, classification, created_at, reference_type, reference_id, reference_no, reason, locations!inventory_movements_location_id_fkey!inner(name, is_system), source:locations!inventory_movements_source_location_id_fkey(name), destination:locations!inventory_movements_destination_location_id_fkey(name), product_variants(sku, name), product_batches(batch_no)";

function mapMovement(row: {
  id: string;
  movement_group_id: string | null;
  movement_type: string;
  signed_qty: number;
  classification: string;
  created_at: string;
  reference_type: string | null;
  reference_id: string | null;
  reference_no: string | null;
  reason: string | null;
  locations: Nested<{ name: string; is_system: boolean }>;
  source: Nested<{ name: string }>;
  destination: Nested<{ name: string }>;
  product_variants: Nested<{ sku: string; name: string }>;
  product_batches: Nested<{ batch_no: string | null }>;
}): MovementRow {
  const location = one(row.locations);
  const source = one(row.source);
  const destination = one(row.destination);
  const variant = one(row.product_variants);
  const batch = one(row.product_batches);

  return {
    id: row.id,
    movementGroupId: row.movement_group_id,
    movementType: row.movement_type,
    signedQty: row.signed_qty,
    classification: row.classification,
    createdAt: row.created_at,
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    referenceNo: row.reference_no,
    reason: row.reason,
    locationName: location?.name ?? "",
    sourceLocationName: source?.name ?? "",
    destinationLocationName: destination?.name ?? "",
    sku: variant?.sku ?? "",
    variantName: variant?.name ?? "",
    batchNo: batch?.batch_no ?? null,
  };
}

export type BalanceSnapshot = {
  rows: BalanceRow[];
  /** True when the read hit the cap, so totals must not be called complete. */
  truncated: boolean;
};

const balanceSelect =
  "id, variant_id, location_id, batch_id, bin_id, on_hand_qty, reserved_qty, avg_unit_cost, classification, locations(code, name), product_variants(sku, name, product_id, mrp, selling_price, products(name, mrp, selling_price)), product_batches(batch_no, expiry_date, selling_price)";

const BALANCE_PAGE_SIZE = 1000;

/** Upper bound on one screen's balance read; the caller is told when it binds. */
export const BALANCE_READ_LIMIT = 5000;

type BalanceDbRow = {
  id: string;
  variant_id: string;
  location_id: string;
  bin_id: string | null;
  on_hand_qty: number;
  reserved_qty: number;
  avg_unit_cost: number | string;
  classification: string;
  locations: Nested<{ code: string; name: string }>;
  product_variants: Nested<{
    sku: string;
    name: string;
    product_id?: string | null;
    mrp?: number | string | null;
    selling_price?: number | string | null;
    products: Nested<{
      name: string;
      mrp?: number | string | null;
      selling_price?: number | string | null;
    }>;
  }>;
  product_batches: Nested<{
    batch_no: string | null;
    expiry_date: string | null;
    selling_price?: number | string | null;
  }>;
  batch_id: string | null;
};

function toNullableNumber(
  value: number | string | null | undefined,
): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function mapBalance(row: BalanceDbRow): BalanceRow {
  const location = one(row.locations);
  const variant = one(row.product_variants);
  const product = one(variant?.products ?? null);
  const batch = one(row.product_batches);
  const batchPrice = toNullableNumber(batch?.selling_price);
  const sellingPrice =
    batchPrice ??
    toNullableNumber(variant?.selling_price) ??
    toNullableNumber(product?.selling_price) ??
    toNullableNumber(variant?.mrp) ??
    toNullableNumber(product?.mrp);

  return {
    id: row.id,
    variantId: row.variant_id,
    locationId: row.location_id,
    binId: row.bin_id ?? null,
    onHand: row.on_hand_qty,
    reserved: row.reserved_qty,
    avgUnitCost: Number(row.avg_unit_cost),
    classification: row.classification,
    locationName: location?.name ?? "",
    locationCode: location?.code ?? "",
    sku: variant?.sku ?? "",
    variantName: variant?.name ?? "",
    productName: product?.name ?? "",
    batchNo: batch?.batch_no ?? null,
    expiryDate: batch?.expiry_date ?? null,
    batchId: row.batch_id ?? null,
    productId: variant?.product_id ?? null,
    sellingPrice,
    hasBatchPriceOverride: batchPrice !== null,
  };
}

/**
 * Every balance the signed-in user can see, read a page at a time so the stock
 * screen's totals are not silently cut to the first 200 rows. Stops at
 * BALANCE_READ_LIMIT and says so.
 */
export async function listBalances(
  locationId?: string | null,
): Promise<BalanceSnapshot> {
  const supabase = await createClient();
  const rows: BalanceRow[] = [];

  for (let from = 0; from < BALANCE_READ_LIMIT; from += BALANCE_PAGE_SIZE) {
    const to = Math.min(from + BALANCE_PAGE_SIZE, BALANCE_READ_LIMIT) - 1;
    let query = supabase
      .from("inventory_balances")
      .select(balanceSelect)
      .order("updated_at", { ascending: false })
      .order("id")
      .range(from, to);
    if (locationId) {
      query = query.eq("location_id", locationId);
    }
    const { data, error } = await query;

    if (error) throw fromDbError(error);

    const page = data ?? [];
    for (const row of page) rows.push(mapBalance(row as BalanceDbRow));
    if (page.length < to - from + 1) break;
  }

  return { rows, truncated: rows.length >= BALANCE_READ_LIMIT };
}

export async function listSellableStockSummary(
  locationId?: string | null,
): Promise<{
  byLocVariant: Record<string, number>;
  byVariant: Record<string, { onHand: number; reserved: number }>;
  truncated: boolean;
}> {
  const supabase = await createClient();
  const byLocVariant: Record<string, number> = {};
  const byVariant: Record<string, { onHand: number; reserved: number }> = {};
  let fetchedCount = 0;

  for (let from = 0; from < BALANCE_READ_LIMIT; from += BALANCE_PAGE_SIZE) {
    const to = Math.min(from + BALANCE_PAGE_SIZE, BALANCE_READ_LIMIT) - 1;
    let query = supabase
      .from("inventory_balances")
      .select("location_id, variant_id, on_hand_qty, reserved_qty")
      .eq("classification", "sellable")
      .gt("on_hand_qty", 0)
      .order("id")
      .range(from, to);
    if (locationId) {
      query = query.eq("location_id", locationId);
    }
    const { data, error } = await query;
    if (error) throw fromDbError(error);

    const page = data ?? [];
    fetchedCount += page.length;
    for (const row of page) {
      const locKey = `${row.location_id}:${row.variant_id}`;
      byLocVariant[locKey] =
        (byLocVariant[locKey] ?? 0) + Number(row.on_hand_qty ?? 0);

      const cur = byVariant[row.variant_id] ?? { onHand: 0, reserved: 0 };
      cur.onHand += Number(row.on_hand_qty ?? 0);
      cur.reserved += Number(row.reserved_qty ?? 0);
      byVariant[row.variant_id] = cur;
    }
    if (page.length < to - from + 1) break;
  }

  return {
    byLocVariant,
    byVariant,
    truncated: fetchedCount >= BALANCE_READ_LIMIT,
  };
}

export type StockSummary = {
  unitsOnHand: number;
  unitsReserved: number;
  unitsAvailable: number;
  unitsInTransit: number;
  stockValue: number;
  productCount: number;
  expiredCount: number;
  expiredValue: number;
  expiring90Count: number;
  expiryValue90: number;
};

/**
 * Exact SQL summary for sellable stock KPIs. Falls back to `null` if the
 * migration has not yet been applied in the target database.
 */
export async function getStockSummary(
  locationId?: string | null,
): Promise<StockSummary | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_stock_summary", {
    p_location_id: (locationId ?? null) as unknown as string,
  });

  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      return null;
    }
    throw fromDbError(error);
  }

  const row = (data && typeof data === "object" ? data : {}) as Record<
    string,
    unknown
  >;
  return {
    unitsOnHand: Number(row.units_on_hand ?? 0),
    unitsReserved: Number(row.units_reserved ?? 0),
    unitsAvailable: Number(row.units_available ?? 0),
    unitsInTransit: Number(row.units_in_transit ?? 0),
    stockValue: Number(row.stock_value ?? 0),
    productCount: Number(row.product_count ?? 0),
    expiredCount: Number(row.expired_count ?? 0),
    expiredValue: Number(row.expired_value ?? 0),
    expiring90Count: Number(row.expiring_90_count ?? 0),
    expiryValue90: Number(row.expiry_value_90 ?? 0),
  };
}

const expirySelect =
  "id, variant_id, location_id, batch_id, bin_id, on_hand_qty, reserved_qty, avg_unit_cost, classification, locations!inner(code, name), product_variants!inner(sku, name, products(name)), product_batches!inner(batch_no, expiry_date)";

/** Quarantined balances with stock on hand, limited by location RLS. */
export async function listQuarantinedBalances(): Promise<BalanceRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inventory_balances")
    .select(balanceSelect)
    .eq("classification", "quarantined")
    .gt("on_hand_qty", 0)
    .order("updated_at", { ascending: false })
    .limit(500);

  if (error) throw fromDbError(error);
  return (data ?? []).map((row) => mapBalance(row as BalanceDbRow));
}

/**
 * Balances with an expiry date that are still on hand, capped at 1,000 rows.
 * The caller computes the expiry band against the IST date.
 */
export async function listExpiringBalances(): Promise<BalanceRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inventory_balances")
    .select(expirySelect)
    .in("classification", ["sellable", "quarantined", "expired"])
    .gt("on_hand_qty", 0)
    .not("product_batches.expiry_date", "is", null)
    .order("updated_at", { ascending: false })
    .limit(1000);

  if (error) throw fromDbError(error);
  return (data ?? []).map((row) => mapBalance(row as unknown as BalanceDbRow));
}

/** Balances for one variant, limited by the caller's location RLS. */
export async function listVariantBalances(
  variantId: string,
): Promise<BalanceRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inventory_balances")
    .select(balanceSelect)
    .eq("variant_id", variantId)
    .order("updated_at", { ascending: false });

  if (error) throw fromDbError(error);
  return (data ?? []).map((row) => mapBalance(row as BalanceDbRow));
}

export async function listMovements(): Promise<MovementRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inventory_movements")
    .select(movementSelect)
    .eq("locations.is_system", false)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => mapMovement(row));
}

/**
 * Cap on products resolved from one search term. The ids travel in the query
 * string, so this keeps the URL inside the gateway's header limit; when it binds
 * the caller is told the result set is partial.
 */
const MAX_SEARCH_VARIANTS = 150;

/** Strips PostgREST filter syntax so a search term cannot alter the query. */
function searchFilterValue(value: string) {
  return value
    .replace(/[,()"'\\*%]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Variant ids whose SKU, variant name or product name contains the term. */
async function findVariantIds(
  term: string,
): Promise<{ ids: string[]; truncated: boolean }> {
  const value = searchFilterValue(term);
  if (!value) return { ids: [], truncated: false };

  const supabase = await createClient();
  const pattern = `*${value}*`;
  const [byVariant, byProduct] = await Promise.all([
    supabase
      .from("product_variants")
      .select("id")
      .or(`sku.ilike.${pattern},name.ilike.${pattern}`)
      .limit(MAX_SEARCH_VARIANTS),
    supabase
      .from("product_variants")
      .select("id, products!inner(name)")
      .ilike("products.name", pattern)
      .limit(MAX_SEARCH_VARIANTS),
  ]);

  if (byVariant.error) throw fromDbError(byVariant.error);
  if (byProduct.error) throw fromDbError(byProduct.error);

  const ids = [
    ...new Set(
      [...(byVariant.data ?? []), ...(byProduct.data ?? [])].map(
        (row) => row.id as string,
      ),
    ),
  ];

  return {
    ids: ids.slice(0, MAX_SEARCH_VARIANTS),
    truncated: ids.length > MAX_SEARCH_VARIANTS,
  };
}

/**
 * One page of the ledger, newest first, filtered in the database so a year of
 * movements is not read to show twenty-five. The search matches the SKU,
 * product name, variant name, reference or reason.
 */
export async function listMovementsPage(opts: {
  term?: string | null;
  locationId?: string | null;
  movementType?: string | null;
  /** Inclusive UTC instant of the first IST midnight in the window. */
  fromIso?: string;
  /** Exclusive UTC instant of the day after the window. */
  toIso?: string;
  page: number;
  pageSize: number;
}): Promise<{ rows: MovementRow[]; total: number; searchLimited: boolean }> {
  const supabase = await createClient();
  const value = searchFilterValue(opts.term ?? "");
  const page = Math.max(1, Math.trunc(opts.page) || 1);
  let searchLimited = false;

  let query = supabase
    .from("inventory_movements")
    .select(movementSelect, { count: "exact" })
    .eq("locations.is_system", false);

  if (opts.locationId) query = query.eq("location_id", opts.locationId);
  if (opts.movementType) {
    query = query.eq("movement_type", opts.movementType);
  }
  if (opts.fromIso) query = query.gte("created_at", opts.fromIso);
  if (opts.toIso) query = query.lt("created_at", opts.toIso);

  if (value) {
    // A product match is the more precise filter, so it wins; a term that names
    // no product is treated as a reference or reason search.
    const variants = await findVariantIds(value);
    searchLimited = variants.truncated;
    if (variants.ids.length > 0) {
      query = query.in("variant_id", variants.ids);
    } else {
      query = query.or(`reference_no.ilike.*${value}*,reason.ilike.*${value}*`);
    }
  }

  const from = (page - 1) * opts.pageSize;
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + opts.pageSize - 1);

  if (error) throw fromDbError(error);

  const total = count ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / opts.pageSize));
  if (page > pageCount) return listMovementsPage({ ...opts, page: pageCount });

  return {
    rows: (data ?? []).map((row) => mapMovement(row)),
    total,
    searchLimited,
  };
}

export async function listMovementsForVariants(
  variantIds: string[],
  locationId?: string | null,
  limit: number | null = 200,
): Promise<MovementRow[]> {
  if (variantIds.length === 0) return [];

  const supabase = await createClient();
  let query = supabase
    .from("inventory_movements")
    .select(movementSelect)
    .eq("locations.is_system", false)
    .in("variant_id", variantIds);
  if (locationId) query = query.eq("location_id", locationId);
  query = query.order("created_at", { ascending: false });
  if (limit !== null) query = query.limit(limit);
  const { data, error } = await query;

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => mapMovement(row));
}

/**
 * Ledger rows inside a reporting window for the overview charts and insights.
 * Capped, and the caller is told when the cap was hit so totals are never
 * presented as complete when they are not.
 */
export async function listMovementFlow(
  fromIso: string,
  toIso: string,
  limit = 2000,
  locationId?: string | null,
): Promise<{ rows: MovementFlowRow[]; truncated: boolean }> {
  const supabase = await createClient();
  let query = supabase
    .from("inventory_movements")
    .select("created_at, movement_type, signed_qty, product_variants(sku)")
    .gte("created_at", fromIso)
    .lt("created_at", toIso)
    .order("created_at", { ascending: false })
    .limit(limit + 1);
  if (locationId) {
    query = query.eq("location_id", locationId);
  }
  const { data, error } = await query;

  if (error) throw fromDbError(error);

  const rows = (data ?? []).map((row) => {
    const variant = one(row.product_variants as Nested<{ sku: string }>);
    return {
      createdAt: row.created_at as string,
      movementType: row.movement_type as string,
      signedQty: row.signed_qty as number,
      sku: variant?.sku ?? "",
    };
  });

  return { rows: rows.slice(0, limit), truncated: rows.length > limit };
}

export type AdjustmentStatus = "submitted" | "posted" | "rejected";

export type AdjustmentRow = {
  id: string;
  adjustmentNo: string;
  status: AdjustmentStatus;
  locationId: string;
  locationName: string;
  locationCode: string;
  reason: string;
  referenceNo: string | null;
  proofImagePath: string | null;
  requestedByName: string;
  submittedAt: string;
  approvedAt: string | null;
  rejectedAt: string | null;
  rejectedReason: string | null;
  lineCount: number;
  netDelta: number;
};

export type AdjustmentLine = {
  id: string;
  sku: string;
  variantName: string;
  batchNo: string | null;
  expiryDate: string | null;
  classification: string;
  qtyDelta: number;
  unitCost: number | null;
};

export type AdjustmentDetail = AdjustmentRow & { lines: AdjustmentLine[] };

const adjustmentSelect =
  "id, adjustment_no, status, location_id, reason, reference_no, submitted_at, approved_at, rejected_at, rejected_reason, locations(name, code), requested_by_profile:profiles!stock_adjustments_requested_by_fkey(full_name, email), lines:stock_adjustment_items(qty_delta)";

type AdjustmentDbRow = {
  id: string;
  adjustment_no: string;
  status: AdjustmentStatus;
  location_id: string;
  reason: string;
  reference_no: string | null;
  proof_image_path?: string | null;
  submitted_at: string;
  approved_at: string | null;
  rejected_at: string | null;
  rejected_reason: string | null;
  locations: Nested<{ name: string; code: string }>;
  requested_by_profile: Nested<{
    full_name: string | null;
    email: string | null;
  }>;
  lines?: { qty_delta: number }[] | null;
};

function mapAdjustment(row: AdjustmentDbRow): AdjustmentRow {
  const location = one(row.locations);
  const profile = one(row.requested_by_profile);
  const lines = Array.isArray(row.lines) ? row.lines : [];
  const netDelta = lines.reduce((sum, l) => sum + Number(l.qty_delta ?? 0), 0);

  return {
    id: row.id,
    adjustmentNo: row.adjustment_no,
    status: row.status,
    locationId: row.location_id,
    locationName: location?.name ?? "",
    locationCode: location?.code ?? "",
    reason: row.reason,
    referenceNo: row.reference_no,
    proofImagePath: row.proof_image_path ?? null,
    requestedByName: profile?.full_name ?? profile?.email ?? "—",
    submittedAt: row.submitted_at,
    approvedAt: row.approved_at,
    rejectedAt: row.rejected_at,
    rejectedReason: row.rejected_reason,
    lineCount: lines.length,
    netDelta,
  };
}

export async function listAdjustments(): Promise<AdjustmentRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_adjustments")
    .select(adjustmentSelect)
    .order("submitted_at", { ascending: false })
    .limit(100);

  if (error) throw fromDbError(error);
  return (data ?? []).map((row) => mapAdjustment(row as AdjustmentDbRow));
}

export async function getAdjustment(
  id: string,
): Promise<AdjustmentDetail | null> {
  const supabase = await createClient();
  let { data, error } = await supabase
    .from("stock_adjustments")
    .select(
      `id, adjustment_no, status, location_id, reason, reference_no, proof_image_path, submitted_at, approved_at, rejected_at, rejected_reason, locations(name, code), requested_by_profile:profiles!stock_adjustments_requested_by_fkey(full_name, email), lines:stock_adjustment_items(qty_delta)`,
    )
    .eq("id", id)
    .maybeSingle();

  if (error?.code === "42703" || error?.code === "PGRST204") {
    const fb = await supabase
      .from("stock_adjustments")
      .select(adjustmentSelect)
      .eq("id", id)
      .maybeSingle();
    data = fb.data as unknown as typeof data;
    error = fb.error;
  }

  if (error) throw fromDbError(error);
  if (!data) return null;

  const { data: items, error: itemsError } = await supabase
    .from("stock_adjustment_items")
    .select(
      "id, classification, qty_delta, unit_cost, product_variants(sku, name), product_batches(batch_no, expiry_date)",
    )
    .eq("adjustment_id", id)
    .order("variant_id");

  if (itemsError) throw fromDbError(itemsError);

  const lines: AdjustmentLine[] = (items ?? []).map((row) => {
    const variant = one(
      row.product_variants as Nested<{ sku: string; name: string }>,
    );
    const batch = one(
      row.product_batches as Nested<{
        batch_no: string | null;
        expiry_date: string | null;
      }>,
    );
    return {
      id: row.id as string,
      sku: variant?.sku ?? "",
      variantName: variant?.name ?? "",
      batchNo: batch?.batch_no ?? null,
      expiryDate: batch?.expiry_date ?? null,
      classification: row.classification as string,
      qtyDelta: row.qty_delta as number,
      unitCost: row.unit_cost === null ? null : Number(row.unit_cost),
    };
  });

  return { ...mapAdjustment(data as AdjustmentDbRow), lines };
}

export async function createAdjustment(
  input: AdjustmentInput | MultiAdjustmentInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.adjustment.create", async () => {
    const supabase = await createClient();
    const lines =
      "lines" in input
        ? input.lines.map((line) => ({
            variant_id: line.variantId,
            batch_id: line.batchId ?? null,
            classification: "sellable",
            qty_delta: line.qtyDelta,
          }))
        : [
            {
              variant_id: input.variantId,
              batch_id: input.batchId ?? null,
              classification: "sellable",
              qty_delta: input.qtyDelta,
            },
          ];

    const { data, error } = await supabase.rpc("create_stock_adjustment", {
      p_location_id: input.locationId,
      p_lines: lines,
      p_reason: input.reason,
      p_reference_no: (input.referenceNo ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    const res = data as unknown as {
      adjustment_id: string;
      adjustment_no: string;
      status: string;
    };
    if ("proofImagePath" in input && input.proofImagePath) {
      await supabase.rpc(
        "set_stock_adjustment_proof" as never,
        {
          p_adjustment_id: res.adjustment_id,
          p_proof_path: input.proofImagePath,
        } as never,
      );
    }
    return res;
  });
}

export async function transitionAdjustment(
  input: AdjustmentTransitionInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.adjustment.transition", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("transition_stock_adjustment", {
      p_adjustment_id: input.id,
      p_action: input.action,
      p_reason: (input.reason ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export type ConversionStatus = "submitted" | "posted" | "rejected";

export type ConversionRow = {
  id: string;
  conversionNo: string;
  status: ConversionStatus;
  locationId: string;
  locationName: string;
  locationCode: string;
  reason: string;
  requestedByName: string;
  submittedAt: string;
  approvedAt: string | null;
  rejectedAt: string | null;
  rejectedReason: string | null;
};

export type ConversionLine = {
  id: string;
  sku: string;
  variantName: string;
  batchNo: string | null;
  expiryDate: string | null;
  fromClassification: string;
  toClassification: string;
  qty: number;
};

export type ConversionDetail = ConversionRow & { lines: ConversionLine[] };

const conversionSelect =
  "id, conversion_no, status, location_id, reason, submitted_at, approved_at, rejected_at, rejected_reason, locations(name, code), requested_by_profile:profiles!stock_conversions_requested_by_fkey(full_name, email)";

type ConversionDbRow = {
  id: string;
  conversion_no: string;
  status: ConversionStatus;
  location_id: string;
  reason: string;
  submitted_at: string;
  approved_at: string | null;
  rejected_at: string | null;
  rejected_reason: string | null;
  locations: Nested<{ name: string; code: string }>;
  requested_by_profile: Nested<{
    full_name: string | null;
    email: string | null;
  }>;
};

function mapConversion(row: ConversionDbRow): ConversionRow {
  const location = one(row.locations);
  const profile = one(row.requested_by_profile);

  return {
    id: row.id,
    conversionNo: row.conversion_no,
    status: row.status,
    locationId: row.location_id,
    locationName: location?.name ?? "",
    locationCode: location?.code ?? "",
    reason: row.reason,
    requestedByName: profile?.full_name ?? profile?.email ?? "—",
    submittedAt: row.submitted_at,
    approvedAt: row.approved_at,
    rejectedAt: row.rejected_at,
    rejectedReason: row.rejected_reason,
  };
}

export async function listConversions(): Promise<ConversionRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_conversions")
    .select(conversionSelect)
    .order("submitted_at", { ascending: false })
    .limit(100);

  if (error) throw fromDbError(error);
  return (data ?? []).map((row) => mapConversion(row as ConversionDbRow));
}

export async function getConversion(
  id: string,
): Promise<ConversionDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_conversions")
    .select(conversionSelect)
    .eq("id", id)
    .maybeSingle();

  if (error) throw fromDbError(error);
  if (!data) return null;

  const { data: items, error: itemsError } = await supabase
    .from("stock_conversion_items")
    .select(
      "id, from_classification, to_classification, qty, product_variants(sku, name), product_batches(batch_no, expiry_date)",
    )
    .eq("conversion_id", id)
    .order("variant_id");

  if (itemsError) throw fromDbError(itemsError);

  const lines: ConversionLine[] = (items ?? []).map((row) => {
    const variant = one(
      row.product_variants as Nested<{ sku: string; name: string }>,
    );
    const batch = one(
      row.product_batches as Nested<{
        batch_no: string | null;
        expiry_date: string | null;
      }>,
    );
    return {
      id: row.id as string,
      sku: variant?.sku ?? "",
      variantName: variant?.name ?? "",
      batchNo: batch?.batch_no ?? null,
      expiryDate: batch?.expiry_date ?? null,
      fromClassification: row.from_classification as string,
      toClassification: row.to_classification as string,
      qty: row.qty as number,
    };
  });

  return { ...mapConversion(data as ConversionDbRow), lines };
}

export async function createConversion(
  input: ConversionInput | MultiConversionInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.conversion.create", async () => {
    const supabase = await createClient();
    const lines =
      "lines" in input
        ? input.lines.map((line) => ({
            variant_id: line.variantId,
            batch_id: line.batchId ?? null,
            to_classification: line.toClassification,
            qty: line.qty,
          }))
        : [
            {
              variant_id: input.variantId,
              batch_id: input.batchId ?? null,
              to_classification: input.toClassification,
              qty: input.qty,
            },
          ];

    const { data, error } = await supabase.rpc("create_stock_conversion", {
      p_location_id: input.locationId,
      p_lines: lines,
      p_reason: input.reason,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as unknown as {
      conversion_id: string;
      conversion_no: string;
      status: string;
    };
  });
}

export async function transitionConversion(
  input: ConversionTransitionInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.conversion.transition", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("transition_stock_conversion", {
      p_conversion_id: input.id,
      p_action: input.action,
      p_reason: (input.reason ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export type CountStatus = "counting" | "submitted" | "approved" | "cancelled";

export type CountRow = {
  id: string;
  countNo: string;
  status: CountStatus;
  locationId: string;
  locationName: string;
  locationCode: string;
  notes: string | null;
  isBlind: boolean;
  assignedTo: string | null;
  assignedToName: string | null;
  sectionLabel: string | null;
  brandFilter: string | null;
  startedByName: string;
  startedAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
  cancelledReason: string | null;
  adjustmentId: string | null;
};

export type CountItem = {
  id: string;
  sku: string;
  variantName: string;
  brand: string | null;
  batchNo: string | null;
  classification: string;
  expectedQty: number;
  countedQty: number | null;
};

export type CountDetail = CountRow & { items: CountItem[] };

const countSelect =
  "id, count_no, status, location_id, notes, is_blind, assigned_to, section_label, brand_filter, started_at, submitted_at, approved_at, cancelled_reason, adjustment_id, locations(name, code), starter:profiles!stock_count_sessions_started_by_fkey(full_name, email)";

type CountDbRow = {
  id: string;
  count_no: string;
  status: CountStatus;
  location_id: string;
  notes: string | null;
  is_blind?: boolean;
  assigned_to?: string | null;
  section_label?: string | null;
  brand_filter?: string | null;
  started_at: string;
  submitted_at: string | null;
  approved_at: string | null;
  cancelled_reason: string | null;
  adjustment_id: string | null;
  locations: Nested<{ name: string; code: string }>;
  starter: Nested<{ full_name: string | null; email: string | null }>;
};

function mapCount(
  row: CountDbRow,
  assigneeNames?: Map<string, string>,
): CountRow {
  const location = one(row.locations);
  const starter = one(row.starter);
  const assignedTo = row.assigned_to ?? null;

  return {
    id: row.id,
    countNo: row.count_no,
    status: row.status,
    locationId: row.location_id,
    locationName: location?.name ?? "",
    locationCode: location?.code ?? "",
    notes: row.notes,
    isBlind: Boolean(row.is_blind),
    assignedTo,
    assignedToName: assignedTo
      ? (assigneeNames?.get(assignedTo) ?? null)
      : null,
    sectionLabel: row.section_label ?? null,
    brandFilter: row.brand_filter ?? null,
    startedByName: starter?.full_name ?? starter?.email ?? "—",
    startedAt: row.started_at,
    submittedAt: row.submitted_at,
    approvedAt: row.approved_at,
    cancelledReason: row.cancelled_reason,
    adjustmentId: row.adjustment_id,
  };
}

async function resolveAssociateNames(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ids: (string | null | undefined)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const map = new Map<string, string>();
  if (unique.length === 0) return map;
  const { data } = await supabase
    .from("pos_sales_associates")
    .select("id, name")
    .in("id", unique);
  for (const row of data ?? []) {
    map.set(row.id, row.name);
  }
  return map;
}

const countSelectFallback =
  "id, count_no, status, location_id, notes, started_at, submitted_at, approved_at, cancelled_reason, adjustment_id, locations(name, code), starter:profiles!stock_count_sessions_started_by_fkey(full_name, email)";

export async function listCounts(): Promise<CountRow[]> {
  const supabase = await createClient();
  let { data, error } = await supabase
    .from("stock_count_sessions")
    .select(countSelect)
    .order("started_at", { ascending: false })
    .limit(100);

  if (
    error?.code === "42703" ||
    error?.code === "PGRST204" ||
    error?.code === "PGRST200"
  ) {
    const fb = await supabase
      .from("stock_count_sessions")
      .select(countSelectFallback)
      .order("started_at", { ascending: false })
      .limit(100);
    data = fb.data as unknown as typeof data;
    error = fb.error;
  }

  if (error) throw fromDbError(error);
  const rows = (data ?? []) as unknown as CountDbRow[];
  const assigneeNames = await resolveAssociateNames(
    supabase,
    rows.map((r) => r.assigned_to),
  );
  return rows.map((row) => mapCount(row, assigneeNames));
}

export async function getCount(id: string): Promise<CountDetail | null> {
  const supabase = await createClient();
  let { data, error } = await supabase
    .from("stock_count_sessions")
    .select(countSelect)
    .eq("id", id)
    .maybeSingle();

  if (
    error?.code === "42703" ||
    error?.code === "PGRST204" ||
    error?.code === "PGRST200"
  ) {
    const fb = await supabase
      .from("stock_count_sessions")
      .select(countSelectFallback)
      .eq("id", id)
      .maybeSingle();
    data = fb.data as unknown as typeof data;
    error = fb.error;
  }

  if (error) throw fromDbError(error);
  if (!data) return null;

  const { data: items, error: itemsError } = await supabase
    .from("stock_count_items")
    .select(
      "id, classification, expected_qty, counted_qty, product_variants(sku, name, products(brands(name))), product_batches(batch_no)",
    )
    .eq("session_id", id)
    .order("variant_id");

  if (itemsError) throw fromDbError(itemsError);

  const lines: CountItem[] = (items ?? []).map((row) => {
    const variant = one(
      row.product_variants as Nested<{
        sku: string;
        name: string;
        products: Nested<{ brands: Nested<{ name: string }> }>;
      }>,
    );
    const product = variant ? one(variant.products) : null;
    const brandRow = product ? one(product.brands) : null;
    const batch = one(
      row.product_batches as Nested<{ batch_no: string | null }>,
    );
    return {
      id: row.id as string,
      sku: variant?.sku ?? "",
      variantName: variant?.name ?? "",
      brand: brandRow?.name ?? null,
      batchNo: batch?.batch_no ?? null,
      classification: row.classification as string,
      expectedQty: row.expected_qty as number,
      countedQty: row.counted_qty as number | null,
    };
  });

  const countRow = data as unknown as CountDbRow;
  const assigneeNames = await resolveAssociateNames(supabase, [
    countRow.assigned_to,
  ]);
  return { ...mapCount(countRow, assigneeNames), items: lines };
}

export type CountAssociateOption = {
  id: string;
  name: string;
  locationIds: string[];
};

export async function getCountAssignmentOptions(): Promise<{
  associates: CountAssociateOption[];
  brands: string[];
}> {
  const supabase = await createClient();
  const [associatesRes, brandsRes] = await Promise.all([
    supabase
      .from("pos_sales_associates")
      .select("id, name, location_id")
      .eq("is_active", true)
      .order("name")
      .limit(300),
    supabase
      .from("brands")
      .select("name")
      .eq("is_active", true)
      .order("name")
      .limit(1000),
  ]);

  const associates: CountAssociateOption[] = (associatesRes.data ?? []).map(
    (a) => ({
      id: a.id,
      name: a.name,
      locationIds: a.location_id ? [a.location_id] : [],
    }),
  );

  const brandSet = new Set<string>();
  for (const row of brandsRes.data ?? []) {
    const b = row.name?.trim();
    if (b) brandSet.add(b);
  }
  const brands = [...brandSet].sort((a, b) => a.localeCompare(b));

  return { associates, brands };
}

export async function startCount(
  input: CountStartInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.count.start", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("start_stock_count", {
      p_location_id: input.locationId,
      p_notes: (input.notes ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
      p_is_blind: input.isBlind,
      p_assigned_to: (input.assignedTo ?? null) as unknown as string,
      p_section_label: (input.sectionLabel ?? null) as unknown as string,
      p_brand_filter: (input.brandFilter ?? null) as unknown as string,
    } as never);

    if (
      error?.code === "PGRST202" &&
      !input.assignedTo &&
      !input.sectionLabel &&
      !input.brandFilter
    ) {
      const fallback = await supabase.rpc("start_stock_count", {
        p_location_id: input.locationId,
        p_notes: (input.notes ?? null) as unknown as string,
        p_idempotency_key: idempotencyKey,
        p_is_blind: input.isBlind,
      } as never);
      if (fallback.error) throw fromDbError(fallback.error);
      return fallback.data as unknown as {
        session_id: string;
        count_no: string;
        line_count: number;
      };
    }

    if (error) throw fromDbError(error);
    return data as unknown as {
      session_id: string;
      count_no: string;
      line_count: number;
    };
  });
}

export async function saveCountLines(input: CountSaveInput) {
  return runOperation("inventory.count.save", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("save_stock_count_lines", {
      p_session_id: input.id,
      p_items: input.items.map((item) => ({
        item_id: item.id,
        counted_qty: item.countedQty,
      })),
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export async function submitCount(id: string, idempotencyKey: string) {
  return runOperation("inventory.count.submit", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("submit_stock_count", {
      p_session_id: id,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export async function approveCount(
  input: CountApproveInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.count.approve", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("approve_stock_count", {
      p_session_id: input.id,
      p_acknowledge_movements: input.acknowledge,
      p_reason: (input.reason ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export async function cancelCount(
  input: CountCancelInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.count.cancel", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("cancel_stock_count", {
      p_session_id: input.id,
      p_reason: input.reason,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export async function quarantineStock(
  input: QuarantineInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.quarantine.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("quarantine_stock", {
      p_location_id: input.locationId,
      p_lines: [
        {
          variant_id: input.variantId,
          batch_id: (input.batchId ?? null) as unknown as string,
          qty: input.qty,
        },
      ],
      p_reason: input.reason,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as unknown as {
      movement_group_id: string;
      line_count: number;
      total_qty: number;
    };
  });
}

export async function resolveQuarantine(
  input: QuarantineResolveInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.quarantine.resolve", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("resolve_quarantine", {
      p_location_id: input.locationId,
      p_lines: [
        {
          variant_id: input.variantId,
          batch_id: (input.batchId ?? null) as unknown as string,
          bin_id: (input.binId ?? null) as unknown as string,
          qty: input.qty,
        },
      ],
      p_action: input.action,
      p_reason: input.reason,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export async function postOpening(input: OpeningInput, idempotencyKey: string) {
  return runOperation("inventory.opening_balance", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("post_opening_balance", {
      p_location_id: input.locationId,
      p_variant_id: input.variantId,
      p_batch_id: (input.batchId ?? null) as unknown as string,
      p_bin_id: null as unknown as string,
      p_classification: "sellable",
      p_qty: input.qty,
      p_unit_cost: input.unitCost ?? 0,
      p_reference_no: (input.referenceNo ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export async function postReceipt(input: ReceiptInput, idempotencyKey: string) {
  return runOperation("inventory.receipt", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("post_purchase_receipt", {
      p_location_id: input.locationId,
      p_lines: [
        {
          variant_id: input.variantId,
          batch_id: input.batchId ?? null,
          classification: "sellable",
          qty: input.qty,
          unit_cost: input.unitCost ?? null,
        },
      ],
      p_reference_no: (input.referenceNo ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export async function postTransfer(
  input: TransferInput,
  idempotencyKey: string,
) {
  return runOperation("inventory.transfer", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("post_transfer", {
      p_source_location_id: input.sourceLocationId,
      p_destination_location_id: input.destinationLocationId,
      p_lines: [
        {
          variant_id: input.variantId,
          batch_id: input.batchId ?? null,
          qty: input.qty,
        },
      ],
      p_reference_no: (input.referenceNo ?? null) as unknown as string,
      p_reason: (input.reason ?? null) as unknown as string,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data;
  });
}

export type StorageBinRow = {
  id: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  code: string;
  name: string | null;
  isActive: boolean;
};

export async function listStorageBins(
  locationId?: string | null,
): Promise<StorageBinRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("storage_bins")
    .select("id, location_id, code, name, is_active, locations(code, name)")
    .order("code", { ascending: true });
  if (locationId) {
    query = query.eq("location_id", locationId);
  }
  const { data, error } = await query;
  if (error) throw fromDbError(error);
  return (data ?? []).map((row) => {
    const loc = one(row.locations as Nested<{ code: string; name: string }>);
    return {
      id: row.id,
      locationId: row.location_id,
      locationCode: loc?.code ?? "",
      locationName: loc?.name ?? "",
      code: row.code,
      name: row.name,
      isActive: row.is_active,
    };
  });
}

export async function upsertStorageBin(input: {
  locationId: string;
  code: string;
  name?: string | null;
  isActive: boolean;
}) {
  return runOperation("inventory.bin.upsert", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "upsert_storage_bin" as never,
      {
        p_location_id: input.locationId,
        p_code: input.code,
        p_name: input.name ?? null,
        p_is_active: input.isActive,
      } as never,
    );
    if (error) throw fromDbError(error);
    return data as unknown as { id: string; code: string };
  });
}
