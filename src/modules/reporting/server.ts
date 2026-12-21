import "server-only";

import { createClient } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors/app-error";
import { listBalances, listMovementsPage } from "@/modules/inventory/server";
import type { MovementRow } from "@/modules/inventory/server";
import {
  aggregateGstSummary,
  aggregateItemSales,
  aggregateSalesByDay,
  aggregateStockValuation,
  aggregateTenderMix,
  summariseStockValuation,
  type AssociatePerformanceRow,
  type CategoryValuationRow,
  type ConversionReportRow,
  type ConversionReportTotals,
  type CouponPerformanceRow,
  type DailySalesRow,
  type DeadStockRow,
  type DueAgingRow,
  type DueAgingTotals,
  type GstSlabRow,
  type GstSummaryTotals,
  type ItemQtyByLocationRow,
  type ItemQtyLocation,
  type ItemSalesRow,
  type ItemSalesTotals,
  type LoyaltyActivityReportRow,
  type LoyaltyReportTotals,
  type PurchaseRegisterRow,
  type PurchaseRegisterTotals,
  type ReturnVoidRow,
  type SalesReportTotals,
  type ShiftReconciliationRow,
  type StockValuationReport,
  type StockValuationRow,
  type TenderMixRow,
  type TenderMixTotals,
  type TransferSummaryRow,
  type TransferSummaryTotals,
} from "./report-rows";

/** Rows a single export may carry; beyond this the report must be narrowed. */
export const MOVEMENT_REPORT_LIMIT = 5000;
export const SALES_REPORT_LIMIT = 5000;

export async function getStockValuationReport(opts: {
  locationId?: string;
}): Promise<StockValuationReport> {
  const snapshot = await listBalances();
  const scoped = opts.locationId
    ? snapshot.rows.filter((row) => row.locationId === opts.locationId)
    : snapshot.rows;
  const rows = aggregateStockValuation(scoped);

  return {
    rows,
    totals: summariseStockValuation(rows),
    truncated: snapshot.truncated,
  };
}

export async function getMovementReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
  movementType?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ rows: MovementRow[]; total: number; truncated: boolean }> {
  const result = await listMovementsPage({
    locationId: opts.locationId ?? null,
    movementType: opts.movementType ?? null,
    fromIso: opts.fromIso,
    toIso: opts.toIso,
    page: opts.page ?? 1,
    pageSize: opts.pageSize ?? MOVEMENT_REPORT_LIMIT,
  });

  return {
    rows: result.rows,
    total: result.total,
    truncated: result.total > MOVEMENT_REPORT_LIMIT,
  };
}

/** Daily POS sales summary with void counts and returns. */
export async function getSalesReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: DailySalesRow[];
  totals: SalesReportTotals;
  truncated: boolean;
}> {
  const supabase = await createClient();

  let salesQuery = supabase
    .from("sales")
    .select(
      "created_at, status, discount_total, taxable_total, gst_total, grand_total, due_total",
      { count: "exact" },
    )
    .gte("created_at", opts.fromIso)
    .lt("created_at", opts.toIso);
  let returnsQuery = supabase
    .from("sales_returns")
    .select("created_at, refund_total", { count: "exact" })
    .gte("created_at", opts.fromIso)
    .lt("created_at", opts.toIso);

  if (opts.locationId) {
    salesQuery = salesQuery.eq("location_id", opts.locationId);
    returnsQuery = returnsQuery.eq("location_id", opts.locationId);
  }

  const [salesRes, returnsRes] = await Promise.all([
    salesQuery
      .order("created_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
    returnsQuery
      .order("created_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
  ]);

  if (salesRes.error) throw fromDbError(salesRes.error);
  if (returnsRes.error) throw fromDbError(returnsRes.error);

  const salesRows = (salesRes.data ?? []).map((row) => ({
    createdAt: row.created_at,
    status: row.status,
    discountTotal: Number(row.discount_total),
    taxableTotal: Number(row.taxable_total),
    gstTotal: Number(row.gst_total),
    grandTotal: Number(row.grand_total),
    dueTotal: Number(row.due_total),
  }));
  const returnRows = (returnsRes.data ?? []).map((row) => ({
    createdAt: row.created_at,
    refundTotal: Number(row.refund_total),
  }));

  const summary = aggregateSalesByDay(salesRows, returnRows);
  const truncated =
    (salesRes.count ?? salesRows.length) > salesRows.length ||
    (returnsRes.count ?? returnRows.length) > returnRows.length;

  return { ...summary, truncated };
}

/** Item-wise POS sales summary (completed bills only, ex-GST margin). */
export async function getItemSaleReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: ItemSalesRow[];
  totals: ItemSalesTotals;
  truncated: boolean;
}> {
  const supabase = await createClient();

  let query = supabase
    .from("sale_lines")
    .select(
      "variant_id, sku, product_name, variant_name, qty, discount_amount, taxable_value, gst_amount, line_total, cost_amount, sales!inner(created_at, location_id, status)",
      { count: "exact" },
    )
    .eq("sales.status", "completed")
    .gte("sales.created_at", opts.fromIso)
    .lt("sales.created_at", opts.toIso);

  if (opts.locationId) {
    query = query.eq("sales.location_id", opts.locationId);
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);

  if (error) throw fromDbError(error);

  const lines = (data ?? []).map((row) => ({
    variantId: row.variant_id,
    sku: row.sku,
    productName: row.product_name,
    variantName: row.variant_name,
    qty: row.qty,
    discountAmount: Number(row.discount_amount),
    taxableValue: Number(row.taxable_value),
    gstAmount: Number(row.gst_amount),
    lineTotal: Number(row.line_total),
    costAmount: Number(row.cost_amount),
  }));

  const summary = aggregateItemSales(lines);
  return {
    ...summary,
    truncated: (count ?? lines.length) > lines.length,
  };
}

/** Item-wise quantity sold per location (completed POS bills only). */
export async function getItemQuantityByLocationReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: ItemQtyByLocationRow[];
  locations: ItemQtyLocation[];
  totalQty: number;
  truncated: boolean;
}> {
  const supabase = await createClient();

  let query = supabase
    .from("sale_lines")
    .select(
      "variant_id, sku, product_name, variant_name, qty, sales!inner(created_at, location_id, status, location:locations(id, code, name))",
      { count: "exact" },
    )
    .eq("sales.status", "completed")
    .gte("sales.created_at", opts.fromIso)
    .lt("sales.created_at", opts.toIso);

  if (opts.locationId) {
    query = query.eq("sales.location_id", opts.locationId);
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);

  if (error) throw fromDbError(error);

  const locMap = new Map<string, ItemQtyLocation>();
  const itemMap = new Map<string, ItemQtyByLocationRow>();
  let totalQty = 0;

  for (const row of data ?? []) {
    const sale = one(row.sales);
    const loc = sale ? one(sale.location) : null;
    const locCode: string = loc?.code ? String(loc.code) : "UNK";
    const locId: string = loc?.id ? String(loc.id) : locCode;
    const locName: string = loc?.name ? String(loc.name) : locCode;
    const qty = Number(row.qty ?? 0);

    const locEntry = locMap.get(locCode) ?? {
      id: locId,
      code: locCode,
      name: locName,
      totalQty: 0,
    };
    locEntry.totalQty += qty;
    locMap.set(locCode, locEntry);

    const item: ItemQtyByLocationRow = itemMap.get(row.variant_id) ?? {
      variantId: row.variant_id,
      sku: row.sku,
      productName: row.product_name,
      variantName: row.variant_name,
      totalQty: 0,
      byLocation: {},
    };
    item.totalQty += qty;
    item.byLocation[locCode] = (item.byLocation[locCode] ?? 0) + qty;
    itemMap.set(row.variant_id, item);

    totalQty += qty;
  }

  const locations = [...locMap.values()].sort((a, b) =>
    a.code.localeCompare(b.code),
  );
  const rows = [...itemMap.values()].sort(
    (a, b) => b.totalQty - a.totalQty || a.sku.localeCompare(b.sku),
  );

  return {
    rows,
    locations,
    totalQty,
    truncated: (count ?? (data ?? []).length) > (data ?? []).length,
  };
}

type Nested<T> = T | T[] | null;
function one<T>(value: Nested<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function profileLabel(
  profile: { full_name: string | null; username: string } | null | undefined,
) {
  if (!profile) return "—";
  return profile.full_name?.trim() || profile.username || "—";
}

/** GST slab + HSN breakdown over completed POS bills. */
export async function getGstReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: GstSlabRow[];
  totals: GstSummaryTotals;
  truncated: boolean;
}> {
  const supabase = await createClient();
  const rpcRes = await supabase.rpc("report_gst_summary", {
    p_from: opts.fromIso,
    p_to: opts.toIso,
    p_location_id: opts.locationId ?? null,
  });

  if (!rpcRes.error && Array.isArray(rpcRes.data)) {
    const rows: GstSlabRow[] = (
      rpcRes.data as Array<Record<string, unknown>>
    ).map((row) => {
      const gstRate = Number(row.gst_rate ?? 0);
      const hsnCode = String(row.hsn_code ?? "Unclassified");
      const gstAmount = round2(Number(row.gst_amount ?? 0));
      const cgst = round2(gstAmount / 2);
      const sgst = round2(gstAmount - cgst);
      return {
        key: `${gstRate}:${hsnCode}`,
        gstRate,
        hsnCode,
        qty: Number(row.qty ?? 0),
        taxableValue: round2(Number(row.taxable_value ?? 0)),
        cgst,
        sgst,
        gstAmount,
        grossValue: round2(Number(row.gross_value ?? 0)),
      };
    });
    const totals: GstSummaryTotals = {
      qty: rows.reduce((s, r) => s + r.qty, 0),
      taxableValue: round2(rows.reduce((s, r) => s + r.taxableValue, 0)),
      cgst: round2(rows.reduce((s, r) => s + r.cgst, 0)),
      sgst: round2(rows.reduce((s, r) => s + r.sgst, 0)),
      gstAmount: round2(rows.reduce((s, r) => s + r.gstAmount, 0)),
      grossValue: round2(rows.reduce((s, r) => s + r.grossValue, 0)),
    };
    return { rows, totals, truncated: false };
  }

  if (rpcRes.error && rpcRes.error.code !== "PGRST202") {
    throw fromDbError(rpcRes.error);
  }

  let query = supabase
    .from("sale_lines")
    .select(
      "gst_rate, hsn_code, qty, taxable_value, gst_amount, line_total, sales!inner(created_at, location_id, status)",
      { count: "exact" },
    )
    .eq("sales.status", "completed")
    .gte("sales.created_at", opts.fromIso)
    .lt("sales.created_at", opts.toIso);

  if (opts.locationId) {
    query = query.eq("sales.location_id", opts.locationId);
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);

  if (error) throw fromDbError(error);

  const lines = (data ?? []).map((row) => ({
    gstRate: Number(row.gst_rate),
    hsnCode: row.hsn_code,
    qty: row.qty,
    taxableValue: Number(row.taxable_value),
    gstAmount: Number(row.gst_amount),
    lineTotal: Number(row.line_total),
  }));

  return {
    ...aggregateGstSummary(lines),
    truncated: (count ?? lines.length) > lines.length,
  };
}

/** POS tender mix (completed sales collected minus return refunds + due balance). */
export async function getTenderMixReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: TenderMixRow[];
  totals: TenderMixTotals;
  truncated: boolean;
}> {
  const supabase = await createClient();
  const rpcRes = await supabase.rpc("report_tender_mix", {
    p_from: opts.fromIso,
    p_to: opts.toIso,
    p_location_id: opts.locationId ?? null,
  });

  if (
    !rpcRes.error &&
    rpcRes.data &&
    typeof rpcRes.data === "object" &&
    !Array.isArray(rpcRes.data)
  ) {
    const payload = rpcRes.data as {
      methods?: Array<Record<string, unknown>>;
      due_total?: unknown;
    };
    const methods = payload.methods ?? [];
    const tenders = methods.flatMap((m) => {
      const collected = Number(m.collected ?? 0);
      const count = Number(m.payment_count ?? 0);
      if (count <= 0 && collected <= 0) return [];
      return Array.from({ length: Math.max(1, count) }, (_, i) => ({
        method: String(m.method ?? "other"),
        amount: i === 0 ? collected : 0,
      }));
    });
    const refunds = methods
      .filter((m) => Number(m.refunded ?? 0) > 0)
      .map((m) => ({
        method: String(m.method ?? "other"),
        amount: Number(m.refunded ?? 0),
      }));
    return {
      ...aggregateTenderMix(tenders, refunds, Number(payload.due_total ?? 0)),
      truncated: false,
    };
  }

  if (rpcRes.error && rpcRes.error.code !== "PGRST202") {
    throw fromDbError(rpcRes.error);
  }

  let tendersQuery = supabase
    .from("sale_tenders")
    .select("method, amount, sales!inner(created_at, location_id, status)", {
      count: "exact",
    })
    .eq("sales.status", "completed")
    .gte("sales.created_at", opts.fromIso)
    .lt("sales.created_at", opts.toIso);

  let refundsQuery = supabase
    .from("sale_return_tenders")
    .select("method, amount, sales_returns!inner(created_at, location_id)", {
      count: "exact",
    })
    .gte("sales_returns.created_at", opts.fromIso)
    .lt("sales_returns.created_at", opts.toIso);

  let duesQuery = supabase
    .from("sales")
    .select("due_total")
    .eq("status", "completed")
    .gt("due_total", 0)
    .gte("created_at", opts.fromIso)
    .lt("created_at", opts.toIso);

  if (opts.locationId) {
    tendersQuery = tendersQuery.eq("sales.location_id", opts.locationId);
    refundsQuery = refundsQuery.eq(
      "sales_returns.location_id",
      opts.locationId,
    );
    duesQuery = duesQuery.eq("location_id", opts.locationId);
  }

  const [tendersRes, refundsRes, duesRes] = await Promise.all([
    tendersQuery
      .order("created_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
    refundsQuery
      .order("created_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
    duesQuery.limit(SALES_REPORT_LIMIT),
  ]);

  if (tendersRes.error) throw fromDbError(tendersRes.error);
  if (refundsRes.error) throw fromDbError(refundsRes.error);
  if (duesRes.error) throw fromDbError(duesRes.error);

  const tenders = (tendersRes.data ?? []).map((row) => ({
    method: row.method,
    amount: Number(row.amount),
  }));
  const refunds = (refundsRes.data ?? []).map((row) => ({
    method: row.method,
    amount: Number(row.amount),
  }));
  const dueTotal = (duesRes.data ?? []).reduce(
    (sum, row) => sum + Number(row.due_total),
    0,
  );

  const truncated =
    (tendersRes.count ?? tenders.length) > tenders.length ||
    (refundsRes.count ?? refunds.length) > refunds.length;

  return { ...aggregateTenderMix(tenders, refunds, dueTotal), truncated };
}

/** POS shift reconciliation rows in date range. */
export async function getShiftReconciliationReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: ShiftReconciliationRow[];
  totals: {
    shifts: number;
    openShifts: number;
    varianceShifts: number;
    netVariance: number;
  };
  truncated: boolean;
}> {
  const supabase = await createClient();
  let query = supabase
    .from("pos_shifts")
    .select(
      "id, shift_no, status, opened_at, closed_at, opening_float, expected_cash, counted_cash, cash_difference, opened_by, locations(name)",
      { count: "exact" },
    )
    .gte("opened_at", opts.fromIso)
    .lt("opened_at", opts.toIso);

  if (opts.locationId) {
    query = query.eq("location_id", opts.locationId);
  }

  const { data, error, count } = await query
    .order("opened_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);

  if (error) throw fromDbError(error);

  const actorIds = [
    ...new Set((data ?? []).map((row) => row.opened_by).filter(Boolean)),
  ];
  const profileById = new Map<
    string,
    { full_name: string | null; username: string }
  >();
  if (actorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, username")
      .in("id", actorIds);
    for (const p of profiles ?? []) {
      profileById.set(p.id, { full_name: p.full_name, username: p.username });
    }
  }

  const rows: ShiftReconciliationRow[] = (data ?? []).map((row) => {
    const location = one(row.locations as Nested<{ name: string }>);
    return {
      id: row.id,
      shiftNo: row.shift_no,
      status: row.status,
      locationName: location?.name ?? "",
      openedByName: profileLabel(profileById.get(row.opened_by)),
      openedAt: row.opened_at,
      closedAt: row.closed_at,
      openingFloat: Number(row.opening_float),
      expectedCash:
        row.expected_cash == null ? null : Number(row.expected_cash),
      countedCash: row.counted_cash == null ? null : Number(row.counted_cash),
      cashDifference:
        row.cash_difference == null ? null : Number(row.cash_difference),
    };
  });

  let openShifts = 0;
  let varianceShifts = 0;
  let netVariance = 0;
  for (const row of rows) {
    if (row.status === "open") openShifts += 1;
    if (row.cashDifference != null) {
      netVariance += row.cashDifference;
      if (Math.abs(row.cashDifference) >= 0.01) varianceShifts += 1;
    }
  }

  return {
    rows,
    totals: {
      shifts: rows.length,
      openShifts,
      varianceShifts,
      netVariance: round2(netVariance),
    },
    truncated: (count ?? rows.length) > rows.length,
  };
}

/** Unified POS returns and voided bills log. */
export async function getReturnsVoidsReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: ReturnVoidRow[];
  totals: {
    events: number;
    returnCount: number;
    returnTotal: number;
    voidCount: number;
    voidTotal: number;
    totalReversal: number;
  };
  truncated: boolean;
}> {
  const supabase = await createClient();

  let returnsQuery = supabase
    .from("sales_returns")
    .select(
      "id, return_no, sale_id, reason, refund_total, created_at, processed_by, locations(name), sales(sale_no)",
      { count: "exact" },
    )
    .gte("created_at", opts.fromIso)
    .lt("created_at", opts.toIso);

  let voidsQuery = supabase
    .from("sales")
    .select(
      "id, sale_no, grand_total, void_reason, voided_at, voided_by, created_at, locations(name)",
      { count: "exact" },
    )
    .eq("status", "voided")
    .gte("voided_at", opts.fromIso)
    .lt("voided_at", opts.toIso);

  if (opts.locationId) {
    returnsQuery = returnsQuery.eq("location_id", opts.locationId);
    voidsQuery = voidsQuery.eq("location_id", opts.locationId);
  }

  const [returnsRes, voidsRes] = await Promise.all([
    returnsQuery
      .order("created_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
    voidsQuery
      .order("voided_at", { ascending: false })
      .limit(SALES_REPORT_LIMIT),
  ]);

  if (returnsRes.error) throw fromDbError(returnsRes.error);
  if (voidsRes.error) throw fromDbError(voidsRes.error);

  const returnIds = (returnsRes.data ?? []).map((row) => row.id);
  const channelsByReturn = new Map<string, Map<string, number>>();
  if (returnIds.length > 0) {
    const { data: tenderRows, error: tenderError } = await supabase
      .from("sale_return_tenders")
      .select("return_id, method, amount")
      .in("return_id", returnIds);
    if (tenderError) throw fromDbError(tenderError);
    for (const tender of tenderRows ?? []) {
      const byMethod =
        channelsByReturn.get(tender.return_id) ?? new Map<string, number>();
      byMethod.set(
        tender.method,
        (byMethod.get(tender.method) ?? 0) + Number(tender.amount),
      );
      channelsByReturn.set(tender.return_id, byMethod);
    }
  }

  const actorIds = [
    ...new Set(
      [
        ...(returnsRes.data ?? []).map((r) => r.processed_by),
        ...(voidsRes.data ?? []).map((v) => v.voided_by),
      ].filter((id): id is string => Boolean(id)),
    ),
  ];

  const profileById = new Map<
    string,
    { full_name: string | null; username: string }
  >();
  if (actorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, username")
      .in("id", actorIds);
    for (const p of profiles ?? []) {
      profileById.set(p.id, { full_name: p.full_name, username: p.username });
    }
  }

  const returnRows: ReturnVoidRow[] = (returnsRes.data ?? []).map((row) => {
    const location = one(row.locations as Nested<{ name: string }>);
    const sale = one(row.sales as Nested<{ sale_no: string }>);
    return {
      id: `ret-${row.id}`,
      kind: "return",
      docNo: row.return_no,
      saleId: row.sale_id,
      saleNo: sale?.sale_no ?? "—",
      locationName: location?.name ?? "",
      actorName: profileLabel(profileById.get(row.processed_by)),
      reason: row.reason,
      amount: Number(row.refund_total),
      channels: [...(channelsByReturn.get(row.id) ?? new Map()).entries()]
        .map(([method, amount]) => ({ method, amount: round2(amount) }))
        .sort((a, b) => b.amount - a.amount),
      occurredAt: row.created_at,
    };
  });

  const voidRows: ReturnVoidRow[] = (voidsRes.data ?? []).map((row) => {
    const location = one(row.locations as Nested<{ name: string }>);
    return {
      id: `void-${row.id}`,
      kind: "void",
      docNo: row.sale_no,
      saleId: row.id,
      saleNo: row.sale_no,
      locationName: location?.name ?? "",
      actorName: profileLabel(
        row.voided_by ? profileById.get(row.voided_by) : undefined,
      ),
      reason: row.void_reason?.trim() || "—",
      amount: Number(row.grand_total),
      channels: [],
      occurredAt: row.voided_at ?? row.created_at,
    };
  });

  const rows = [...returnRows, ...voidRows].sort((a, b) =>
    b.occurredAt.localeCompare(a.occurredAt),
  );
  const returnTotal = round2(
    returnRows.reduce((sum, row) => sum + row.amount, 0),
  );
  const voidTotal = round2(voidRows.reduce((sum, row) => sum + row.amount, 0));

  return {
    rows,
    totals: {
      events: rows.length,
      returnCount: returnRows.length,
      returnTotal,
      voidCount: voidRows.length,
      voidTotal,
      totalReversal: round2(returnTotal + voidTotal),
    },
    truncated:
      (returnsRes.count ?? returnRows.length) > returnRows.length ||
      (voidsRes.count ?? voidRows.length) > voidRows.length,
  };
}

/** Purchase register over direct purchase invoices and PO goods receipts. */
export async function getPurchaseRegisterReport(opts: {
  startDay: string;
  endDay: string;
  locationId?: string;
}): Promise<{
  rows: PurchaseRegisterRow[];
  totals: PurchaseRegisterTotals;
  truncated: boolean;
}> {
  const supabase = await createClient();
  let query = supabase
    .from("goods_receipts")
    .select(
      "id, grn_no, source, status, receipt_date, supplier_invoice_no, freight_cost, duty_cost, other_charges, suppliers(name, gstin), locations(name), goods_receipt_items(ordered_qty, accepted_qty, damaged_qty, unit_cost)",
      { count: "exact" },
    )
    .gte("receipt_date", opts.startDay)
    .lte("receipt_date", opts.endDay);

  if (opts.locationId) {
    query = query.eq("location_id", opts.locationId);
  }

  const { data, error, count } = await query
    .order("receipt_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);

  if (error) throw fromDbError(error);

  const rows: PurchaseRegisterRow[] = (data ?? []).map((row) => {
    const supplier = one(
      row.suppliers as Nested<{ name: string; gstin: string | null }>,
    );
    const location = one(row.locations as Nested<{ name: string }>);
    const items = (row.goods_receipt_items ?? []) as {
      ordered_qty: number;
      accepted_qty: number;
      damaged_qty: number;
      unit_cost: number;
    }[];

    const acceptedQty = items.reduce((sum, item) => sum + item.accepted_qty, 0);
    const damagedQty = items.reduce((sum, item) => sum + item.damaged_qty, 0);
    const subtotal = round2(
      items.reduce(
        (sum, item) => sum + item.ordered_qty * Number(item.unit_cost),
        0,
      ),
    );
    const landedCharges = round2(
      Number(row.freight_cost ?? 0) +
        Number(row.duty_cost ?? 0) +
        Number(row.other_charges ?? 0),
    );

    return {
      id: row.id,
      docNo: row.grn_no,
      source: row.source === "direct_invoice" ? "direct_invoice" : "po_receipt",
      status: row.status,
      supplierName: supplier?.name ?? "",
      supplierGstin: supplier?.gstin ?? null,
      supplierInvoiceNo: row.supplier_invoice_no,
      locationName: location?.name ?? "",
      receiptDate: row.receipt_date,
      acceptedQty,
      damagedQty,
      subtotal,
      landedCharges,
      total: round2(subtotal + landedCharges),
    };
  });

  // Cancelled drafts moved no stock and are excluded from monetary totals.
  const active = rows.filter((row) => row.status !== "cancelled");
  const totals: PurchaseRegisterTotals = {
    count: active.length,
    acceptedQty: active.reduce((sum, row) => sum + row.acceptedQty, 0),
    damagedQty: active.reduce((sum, row) => sum + row.damagedQty, 0),
    subtotal: round2(active.reduce((sum, row) => sum + row.subtotal, 0)),
    landedCharges: round2(
      active.reduce((sum, row) => sum + row.landedCharges, 0),
    ),
    total: round2(active.reduce((sum, row) => sum + row.total, 0)),
  };

  return {
    rows,
    totals,
    truncated: (count ?? rows.length) > rows.length,
  };
}

/** MWallet & MCoins activity report over a date range. */
export async function getLoyaltyReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: LoyaltyActivityReportRow[];
  totals: LoyaltyReportTotals;
}> {
  const supabase = await createClient();

  let saleQuery = supabase
    .from("sale_tenders")
    .select(
      "id, method, amount, sales!inner(id, sale_no, location_id, status, customer_name, customer_phone, created_at, customers(member_code))",
    )
    .eq("sales.status", "completed")
    .in("method", ["mwallet", "mcoins"])
    .gte("sales.created_at", opts.fromIso)
    .lt("sales.created_at", opts.toIso);

  let returnQuery = supabase
    .from("sale_return_tenders")
    .select(
      "id, method, amount, sales_returns!inner(id, return_no, sale_id, location_id, created_at, sales(customer_name, customer_phone, customers(member_code)))",
    )
    .eq("method", "mwallet")
    .gte("sales_returns.created_at", opts.fromIso)
    .lt("sales_returns.created_at", opts.toIso);

  if (opts.locationId) {
    saleQuery = saleQuery.eq("sales.location_id", opts.locationId);
    returnQuery = returnQuery.eq("sales_returns.location_id", opts.locationId);
  }

  const [saleRes, returnRes] = await Promise.all([
    saleQuery.limit(SALES_REPORT_LIMIT),
    returnQuery.limit(SALES_REPORT_LIMIT),
  ]);
  if (saleRes.error) throw fromDbError(saleRes.error);
  if (returnRes.error) throw fromDbError(returnRes.error);

  const rows: LoyaltyActivityReportRow[] = [];
  let mwalletRedeemed = 0;
  let mwalletRefunded = 0;
  let mcoinsRedeemed = 0;

  for (const row of saleRes.data ?? []) {
    const sale = one(row.sales);
    if (!sale) continue;
    const customer = one(sale.customers) as {
      member_code?: string | null;
    } | null;
    const amount = round2(Number(row.amount));
    const method = row.method === "mcoins" ? "mcoins" : "mwallet";
    if (method === "mcoins") mcoinsRedeemed += amount;
    else mwalletRedeemed += amount;
    rows.push({
      id: `sale-${row.id}`,
      kind: "sale",
      docNo: sale.sale_no,
      saleId: sale.id,
      method,
      methodLabel: method === "mcoins" ? "MCoins" : "MWallet",
      amount,
      customerName: sale.customer_name?.trim() || "Walk-in",
      customerPhone: sale.customer_phone ?? null,
      memberCode: customer?.member_code ?? null,
      createdAt: sale.created_at,
    });
  }

  for (const row of returnRes.data ?? []) {
    const ret = one(row.sales_returns);
    if (!ret) continue;
    const sale = one(ret.sales);
    const customer = sale
      ? (one(sale.customers) as { member_code?: string | null } | null)
      : null;
    const amount = round2(Number(row.amount));
    mwalletRefunded += amount;
    rows.push({
      id: `return-${row.id}`,
      kind: "return",
      docNo: ret.return_no,
      saleId: ret.sale_id,
      method: "mwallet",
      methodLabel: "MWallet",
      amount,
      customerName: sale?.customer_name?.trim() || "Walk-in",
      customerPhone: sale?.customer_phone ?? null,
      memberCode: customer?.member_code ?? null,
      createdAt: ret.created_at,
    });
  }

  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    rows,
    totals: {
      mwalletRedeemed: round2(mwalletRedeemed),
      mwalletRefunded: round2(mwalletRefunded),
      netMwallet: round2(mwalletRedeemed - mwalletRefunded),
      mcoinsRedeemed: round2(mcoinsRedeemed),
      transactionsCount: rows.length,
    },
  };
}

/** Sales associate & coupon performance report over a date range. */
export async function getAssociateCouponReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  associates: AssociatePerformanceRow[];
  coupons: CouponPerformanceRow[];
  truncated: boolean;
}> {
  const supabase = await createClient();
  let query = supabase
    .from("sales")
    .select(
      "id, sales_associate_name, coupon_code, grand_total, discount_total",
      { count: "exact" },
    )
    .eq("status", "completed")
    .gte("created_at", opts.fromIso)
    .lt("created_at", opts.toIso);

  if (opts.locationId) {
    query = query.eq("location_id", opts.locationId);
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);
  if (error) throw fromDbError(error);

  const sales = data ?? [];
  const qtyBySale = new Map<string, number>();
  if (sales.length > 0) {
    const saleIds = sales.map((s) => s.id);
    for (let i = 0; i < saleIds.length; i += 200) {
      const chunk = saleIds.slice(i, i + 200);
      const { data: lines, error: linesErr } = await supabase
        .from("sale_lines")
        .select("sale_id, qty")
        .in("sale_id", chunk);
      if (linesErr) throw fromDbError(linesErr);
      for (const line of lines ?? []) {
        qtyBySale.set(
          line.sale_id,
          (qtyBySale.get(line.sale_id) ?? 0) + Number(line.qty),
        );
      }
    }
  }

  const assocMap = new Map<
    string,
    {
      billsCount: number;
      qtySold: number;
      grossSales: number;
      discountTotal: number;
    }
  >();
  const couponMap = new Map<
    string,
    { billsCount: number; discountTotal: number; grossSales: number }
  >();

  for (const s of sales) {
    const assocName = s.sales_associate_name?.trim() || "Unassigned";
    const cur = assocMap.get(assocName) ?? {
      billsCount: 0,
      qtySold: 0,
      grossSales: 0,
      discountTotal: 0,
    };
    cur.billsCount += 1;
    cur.qtySold += qtyBySale.get(s.id) ?? 0;
    cur.grossSales += Number(s.grand_total);
    cur.discountTotal += Number(s.discount_total);
    assocMap.set(assocName, cur);

    const code = s.coupon_code?.trim();
    if (code) {
      const c = couponMap.get(code) ?? {
        billsCount: 0,
        discountTotal: 0,
        grossSales: 0,
      };
      c.billsCount += 1;
      c.discountTotal += Number(s.discount_total);
      c.grossSales += Number(s.grand_total);
      couponMap.set(code, c);
    }
  }

  const associates: AssociatePerformanceRow[] = [...assocMap.entries()]
    .map(([associateName, v]) => ({
      associateName,
      billsCount: v.billsCount,
      qtySold: v.qtySold,
      grossSales: round2(v.grossSales),
      discountTotal: round2(v.discountTotal),
      avgBill: v.billsCount > 0 ? round2(v.grossSales / v.billsCount) : 0,
    }))
    .sort((a, b) => b.grossSales - a.grossSales);

  const coupons: CouponPerformanceRow[] = [...couponMap.entries()]
    .map(([couponCode, v]) => ({
      couponCode,
      billsCount: v.billsCount,
      discountTotal: round2(v.discountTotal),
      grossSales: round2(v.grossSales),
    }))
    .sort((a, b) => b.discountTotal - a.discountTotal);

  return {
    associates,
    coupons,
    truncated: (count ?? sales.length) > sales.length,
  };
}

/** Open customer dues aged from bill date. */
export async function getDuesAgingReport(opts: {
  locationId?: string;
}): Promise<{
  rows: DueAgingRow[];
  totals: DueAgingTotals;
}> {
  const supabase = await createClient();
  let query = supabase
    .from("sales")
    .select(
      "id, sale_no, created_at, customer_name, customer_phone, grand_total, paid_total, due_total, location:locations(code, name)",
    )
    .eq("status", "completed")
    .gt("due_total", 0)
    .order("created_at", { ascending: true })
    .limit(SALES_REPORT_LIMIT);

  if (opts.locationId) {
    query = query.eq("location_id", opts.locationId);
  }

  const { data, error } = await query;
  if (error) throw fromDbError(error);

  const nowMs = Date.now();
  let bucket0to7 = 0;
  let bucket8to30 = 0;
  let bucket30Plus = 0;
  let dueTotal = 0;

  const rows: DueAgingRow[] = (data ?? []).map((row) => {
    const loc = one(row.location);
    const ageDays = Math.max(
      0,
      Math.floor((nowMs - Date.parse(row.created_at)) / 86_400_000),
    );
    const bucket: DueAgingRow["bucket"] =
      ageDays <= 7 ? "0-7d" : ageDays <= 30 ? "8-30d" : "30+d";
    const due = round2(Number(row.due_total));
    dueTotal += due;
    if (bucket === "0-7d") bucket0to7 += due;
    else if (bucket === "8-30d") bucket8to30 += due;
    else bucket30Plus += due;

    return {
      saleId: row.id,
      saleNo: row.sale_no,
      createdAt: row.created_at,
      ageDays,
      bucket,
      customerName: row.customer_name?.trim() || "Walk-in",
      customerPhone: row.customer_phone ?? null,
      locationLabel: loc ? `${loc.code} · ${loc.name}` : "—",
      grandTotal: round2(Number(row.grand_total)),
      paidTotal: round2(Number(row.paid_total)),
      dueTotal: due,
    };
  });

  return {
    rows,
    totals: {
      openBills: rows.length,
      dueTotal: round2(dueTotal),
      bucket0to7: round2(bucket0to7),
      bucket8to30: round2(bucket8to30),
      bucket30Plus: round2(bucket30Plus),
    },
  };
}

/** Inter-branch transfer summary over a date range. */
export async function getTransferSummaryReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: TransferSummaryRow[];
  totals: TransferSummaryTotals;
}> {
  const supabase = await createClient();
  let query = supabase
    .from("stock_transfers")
    .select(
      "id, transfer_no, status, source_location_id, destination_location_id, created_at, dispatched_at, received_at, source:locations!stock_transfers_source_location_id_fkey(code, name), dest:locations!stock_transfers_destination_location_id_fkey(code, name), lines:stock_transfer_items(requested_qty, dispatched_qty, received_qty, unit_cost)",
    )
    .gte("created_at", opts.fromIso)
    .lt("created_at", opts.toIso)
    .order("created_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);

  if (opts.locationId) {
    query = query.or(
      `source_location_id.eq.${opts.locationId},destination_location_id.eq.${opts.locationId}`,
    );
  }

  const { data, error } = await query;
  if (error) throw fromDbError(error);

  const rows: TransferSummaryRow[] = (data ?? []).map((row) => {
    const src = one(row.source);
    const dst = one(row.dest);
    const lines = Array.isArray(row.lines) ? row.lines : [];
    let requestedQty = 0;
    let dispatchedQty = 0;
    let receivedQty = 0;
    let estimatedValue = 0;
    for (const line of lines) {
      const req = Number(line.requested_qty ?? 0);
      const disp = Number(line.dispatched_qty ?? 0);
      const rec = Number(line.received_qty ?? 0);
      requestedQty += req;
      dispatchedQty += disp;
      receivedQty += rec;
      estimatedValue += (disp > 0 ? disp : req) * Number(line.unit_cost ?? 0);
    }
    const discrepancyQty =
      row.status === "received" ||
      row.status === "partially_received" ||
      row.status === "closed"
        ? Math.max(0, dispatchedQty - receivedQty)
        : 0;

    return {
      id: row.id,
      transferNo: row.transfer_no,
      status: row.status,
      fromLabel: src ? `${src.code} · ${src.name}` : "—",
      toLabel: dst ? `${dst.code} · ${dst.name}` : "—",
      createdAt: row.created_at,
      dispatchedAt: row.dispatched_at,
      receivedAt: row.received_at,
      requestedQty,
      dispatchedQty,
      receivedQty,
      discrepancyQty,
      estimatedValue: round2(estimatedValue),
    };
  });

  const active = rows.filter((r) => r.status !== "cancelled");
  return {
    rows,
    totals: {
      count: active.length,
      requestedQty: active.reduce((s, r) => s + r.requestedQty, 0),
      dispatchedQty: active.reduce((s, r) => s + r.dispatchedQty, 0),
      receivedQty: active.reduce((s, r) => s + r.receivedQty, 0),
      discrepancyQty: active.reduce((s, r) => s + r.discrepancyQty, 0),
      estimatedValue: round2(active.reduce((s, r) => s + r.estimatedValue, 0)),
    },
  };
}

/** Category valuation rollup and 90-day dead stock list for Stock valuation. */
export async function getStockInsights(
  stockRows: readonly StockValuationRow[],
  locationId?: string,
): Promise<{
  categories: CategoryValuationRow[];
  deadStock: DeadStockRow[];
}> {
  const supabase = await createClient();
  const variantIds = Array.from(new Set(stockRows.map((r) => r.variantId)));
  const categoryByVariant = new Map<string, string>();

  for (let i = 0; i < variantIds.length; i += 200) {
    const chunk = variantIds.slice(i, i + 200);
    const { data, error } = await supabase
      .from("product_variants")
      .select("id, product:products(category:categories(name))")
      .in("id", chunk);
    if (error) throw fromDbError(error);
    for (const row of data ?? []) {
      const product = one(row.product);
      const category = product ? one(product.category) : null;
      categoryByVariant.set(row.id, category?.name?.trim() || "Uncategorized");
    }
  }

  const catMap = new Map<
    string,
    { skus: Set<string>; sellableQty: number; value: number }
  >();
  let totalValue = 0;
  for (const row of stockRows) {
    const cat = categoryByVariant.get(row.variantId) ?? "Uncategorized";
    const cur = catMap.get(cat) ?? {
      skus: new Set<string>(),
      sellableQty: 0,
      value: 0,
    };
    cur.skus.add(row.sku);
    cur.sellableQty += row.sellable;
    cur.value += row.value;
    totalValue += row.value;
    catMap.set(cat, cur);
  }

  const categories: CategoryValuationRow[] = [...catMap.entries()]
    .map(([categoryName, v]) => ({
      categoryName,
      skuCount: v.skus.size,
      sellableQty: v.sellableQty,
      value: round2(v.value),
      sharePct: totalValue > 0 ? round2((v.value / totalValue) * 100) : 0,
    }))
    .sort((a, b) => b.value - a.value);

  const sinceIso = new Date(Date.now() - 90 * 86_400_000).toISOString();
  let soldQuery = supabase
    .from("sale_lines")
    .select(
      "variant_id, sales!inner(location_id, status, created_at, location:locations(code))",
    )
    .eq("sales.status", "completed")
    .gte("sales.created_at", sinceIso)
    .limit(SALES_REPORT_LIMIT);
  if (locationId) {
    soldQuery = soldQuery.eq("sales.location_id", locationId);
  }
  const { data: soldRows, error: soldErr } = await soldQuery;
  if (soldErr) throw fromDbError(soldErr);

  const soldKeys = new Set<string>();
  for (const row of soldRows ?? []) {
    const sale = one(row.sales);
    const loc = sale ? one(sale.location) : null;
    if (!loc) continue;
    soldKeys.add(`${row.variant_id}:${loc.code}`);
  }

  const deadStock: DeadStockRow[] = stockRows
    .filter(
      (r) =>
        r.sellable > 0 && !soldKeys.has(`${r.variantId}:${r.locationCode}`),
    )
    .sort((a, b) => b.value - a.value)
    .slice(0, 50)
    .map((r) => ({
      sku: r.sku,
      productName: r.productName,
      locationCode: r.locationCode,
      locationName: r.locationName,
      sellable: r.sellable,
      value: r.value,
    }));

  return { categories, deadStock };
}

/** GSTR-1 ready B2B, B2CS, and HSN summary sheets for a date range. */
export async function getGstr1ExportData(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}) {
  const supabase = await createClient();
  let query = supabase
    .from("sale_lines")
    .select(
      "hsn_code, gst_rate, qty, taxable_value, gst_amount, line_total, sales!inner(id, sale_no, created_at, location_id, status, customer_name, customer_gstin, grand_total)",
    )
    .eq("sales.status", "completed")
    .gte("sales.created_at", opts.fromIso)
    .lt("sales.created_at", opts.toIso)
    .limit(SALES_REPORT_LIMIT);

  if (opts.locationId) {
    query = query.eq("sales.location_id", opts.locationId);
  }

  const { data, error } = await query;
  if (error) throw fromDbError(error);

  const b2bByInvoiceRate = new Map<
    string,
    {
      gstin: string;
      receiverName: string;
      invoiceNo: string;
      invoiceDate: string;
      invoiceValue: number;
      rate: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
    }
  >();

  const b2csByRate = new Map<
    number,
    { rate: number; taxableValue: number; cgst: number; sgst: number }
  >();

  const hsnByKey = new Map<
    string,
    {
      hsnCode: string;
      rate: number;
      qty: number;
      grossValue: number;
      taxableValue: number;
      cgst: number;
      sgst: number;
    }
  >();

  for (const row of data ?? []) {
    const sale = one(row.sales);
    if (!sale) continue;
    const rate = Number(row.gst_rate ?? 0);
    const taxable = Number(row.taxable_value ?? 0);
    const gst = Number(row.gst_amount ?? 0);
    const cgst = round2(gst / 2);
    const sgst = round2(gst - cgst);
    const gross = Number(row.line_total ?? 0);
    const hsnCode = row.hsn_code?.trim() || "Unclassified";
    const gstin = sale.customer_gstin?.trim() || "";

    if (gstin) {
      const key = `${sale.id}:${rate}`;
      const cur = b2bByInvoiceRate.get(key) ?? {
        gstin,
        receiverName: sale.customer_name?.trim() || "",
        invoiceNo: sale.sale_no,
        invoiceDate: sale.created_at.slice(0, 10),
        invoiceValue: round2(Number(sale.grand_total)),
        rate,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
      };
      cur.taxableValue = round2(cur.taxableValue + taxable);
      cur.cgst = round2(cur.cgst + cgst);
      cur.sgst = round2(cur.sgst + sgst);
      b2bByInvoiceRate.set(key, cur);
    } else {
      const cur = b2csByRate.get(rate) ?? {
        rate,
        taxableValue: 0,
        cgst: 0,
        sgst: 0,
      };
      cur.taxableValue = round2(cur.taxableValue + taxable);
      cur.cgst = round2(cur.cgst + cgst);
      cur.sgst = round2(cur.sgst + sgst);
      b2csByRate.set(rate, cur);
    }

    const hsnKey = `${hsnCode}:${rate}`;
    const hsnCur = hsnByKey.get(hsnKey) ?? {
      hsnCode,
      rate,
      qty: 0,
      grossValue: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
    };
    hsnCur.qty += Number(row.qty ?? 0);
    hsnCur.grossValue = round2(hsnCur.grossValue + gross);
    hsnCur.taxableValue = round2(hsnCur.taxableValue + taxable);
    hsnCur.cgst = round2(hsnCur.cgst + cgst);
    hsnCur.sgst = round2(hsnCur.sgst + sgst);
    hsnByKey.set(hsnKey, hsnCur);
  }

  return {
    b2bRows: [...b2bByInvoiceRate.values()],
    b2csRows: [...b2csByRate.values()]
      .sort((a, b) => a.rate - b.rate)
      .map((r) => ({ type: "OE", ...r, cess: 0 })),
    hsnRows: [...hsnByKey.values()]
      .sort((a, b) => a.hsnCode.localeCompare(b.hsnCode) || a.rate - b.rate)
      .map((r) => ({ ...r, uqc: "PCS" })),
  };
}

/** Stock conversion lines (Tester / GWP / Sample) across locations. */
export async function getConversionReport(opts: {
  fromIso: string;
  toIso: string;
  locationId?: string;
}): Promise<{
  rows: ConversionReportRow[];
  totals: ConversionReportTotals;
}> {
  const supabase = await createClient();
  let query = supabase
    .from("stock_conversions")
    .select(
      "id, conversion_no, status, location_id, reason, submitted_at, approved_at, locations(code, name), requested_by_profile:profiles!stock_conversions_requested_by_fkey(full_name, email), lines:stock_conversion_items(id, to_classification, qty, variant:product_variants(sku, product:products(name)), batch:product_batches(batch_no))",
    )
    .gte("submitted_at", opts.fromIso)
    .lt("submitted_at", opts.toIso)
    .order("submitted_at", { ascending: false })
    .limit(SALES_REPORT_LIMIT);

  if (opts.locationId) {
    query = query.eq("location_id", opts.locationId);
  }

  const { data, error } = await query;
  if (error) throw fromDbError(error);

  const rows: ConversionReportRow[] = [];
  const docIds = new Set<string>();
  let postedQty = 0;
  let testerQty = 0;
  let gwpQty = 0;
  let sampleQty = 0;
  let pendingQty = 0;

  for (const doc of data ?? []) {
    docIds.add(doc.id);
    const loc = one(doc.locations);
    const reqBy = one(doc.requested_by_profile);
    const locationLabel = loc ? `${loc.code} · ${loc.name}` : "—";
    const requestedByName = reqBy?.full_name || reqBy?.email || "—";
    const lines = Array.isArray(doc.lines) ? doc.lines : [];

    for (const line of lines) {
      const variant = one(line.variant);
      const product = variant ? one(variant.product) : null;
      const batch = one(line.batch);
      const qty = Number(line.qty ?? 0);

      if (doc.status === "posted") {
        postedQty += qty;
        if (line.to_classification === "tester") testerQty += qty;
        else if (line.to_classification === "gwp") gwpQty += qty;
        else if (line.to_classification === "sample") sampleQty += qty;
      } else if (doc.status === "submitted") {
        pendingQty += qty;
      }

      rows.push({
        id: line.id,
        conversionId: doc.id,
        conversionNo: doc.conversion_no,
        status: doc.status,
        locationLabel,
        sku: variant?.sku ?? "—",
        productName: product?.name ?? "—",
        batchNo: batch?.batch_no ?? "—",
        toClassification: line.to_classification,
        qty,
        reason: doc.reason,
        requestedByName,
        submittedAt: doc.submitted_at,
        approvedAt: doc.approved_at,
      });
    }
  }

  return {
    rows,
    totals: {
      documents: docIds.size,
      lines: rows.length,
      postedQty,
      testerQty,
      gwpQty,
      sampleQty,
      pendingQty,
    },
  };
}
