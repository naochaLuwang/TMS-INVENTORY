import "server-only";

import { createClient } from "@/lib/supabase/server";
import { AppError, fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import type {
  GoodsReceiptInput,
  PurchaseOrderInput,
  PurchaseReturnInput,
  RequisitionInput,
  SupplierInput,
} from "./schemas";

type Nested<T> = T | T[] | null;

function one<T>(value: Nested<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export type SupplierRow = {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  address: string | null;
  paymentTerms: string | null;
  leadTimeDays: number | null;
  isActive: boolean;
  archivedAt: string | null;
};

export type VariantOption = {
  id: string;
  sku: string;
  name: string;
  productName: string;
  trackBatches: boolean;
  trackExpiry: boolean;
  defaultCost: number | null;
};

export type PurchaseOrderLine = {
  id: string;
  variantId: string;
  sku: string;
  variantName: string;
  orderedQty: number;
  receivedQty: number;
  acceptedQty: number;
  damagedQty: number;
  rejectedQty: number;
  unitCost: number;
};

export type PurchaseOrderRow = {
  id: string;
  poNo: string;
  status: string;
  supplierName: string;
  locationName: string;
  orderDate: string;
  expectedDate: string | null;
  lineCount: number;
  totalValue: number;
  createdAt: string;
};

export type PurchaseOrderDetail = PurchaseOrderRow & {
  supplierId: string;
  locationId: string;
  requisitionId: string | null;
  terms: string | null;
  notes: string | null;
  lines: PurchaseOrderLine[];
};

export type GoodsReceiptRow = {
  id: string;
  grnNo: string;
  status: string;
  poNo: string;
  supplierName: string;
  locationName: string;
  receiptDate: string;
  postedAt: string | null;
};

export type GoodsReceiptDetail = GoodsReceiptRow & {
  poId: string;
  locationId: string;
  supplierInvoiceNo: string | null;
  freightCost: number;
  dutyCost: number;
  otherCharges: number;
  lines: {
    id: string;
    poItemId: string;
    variantId: string;
    sku: string;
    variantName: string;
    orderedQty: number;
    acceptedQty: number;
    damagedQty: number;
    rejectedQty: number;
    unitCost: number;
  }[];
};

export type PurchaseReturnRow = {
  id: string;
  returnNo: string;
  status: string;
  grnNo: string;
  supplierName: string;
  returnDate: string;
  reason: string;
  postedAt: string | null;
};

export type RequisitionRow = {
  id: string;
  requisitionNo: string;
  status: string;
  locationName: string;
  supplierName: string | null;
  requestedAt: string;
  lineCount: number;
};

// ---------------------------------------------------------------------------
// Suppliers
// ---------------------------------------------------------------------------

export async function listSuppliers(): Promise<SupplierRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("suppliers")
    .select(
      "id, code, name, contact_name, email, phone, gstin, address, payment_terms, lead_time_days, is_active, archived_at",
    )
    .order("name");

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    contactName: row.contact_name,
    email: row.email,
    phone: row.phone,
    gstin: row.gstin,
    address: row.address,
    paymentTerms: row.payment_terms,
    leadTimeDays: row.lead_time_days,
    isActive: row.is_active,
    archivedAt: row.archived_at,
  }));
}

export async function getSupplier(id: string): Promise<SupplierRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("suppliers")
    .select(
      "id, code, name, contact_name, email, phone, gstin, address, payment_terms, lead_time_days, is_active, archived_at",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) throw fromDbError(error);
  if (!data) return null;

  return {
    id: data.id,
    code: data.code,
    name: data.name,
    contactName: data.contact_name,
    email: data.email,
    phone: data.phone,
    gstin: data.gstin,
    address: data.address,
    paymentTerms: data.payment_terms,
    leadTimeDays: data.lead_time_days,
    isActive: data.is_active,
    archivedAt: data.archived_at,
  };
}

export async function createSupplier(
  input: SupplierInput,
): Promise<{ supplierId: string }> {
  return runOperation("procurement.supplier.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("suppliers")
      .insert({
        code: input.code,
        name: input.name,
        contact_name: input.contactName ?? null,
        email: input.email ?? null,
        phone: input.phone ?? null,
        address: input.address ?? null,
        gstin: input.gstin ?? null,
        payment_terms: input.paymentTerms ?? null,
        lead_time_days: input.leadTimeDays ?? 0,
      })
      .select("id")
      .single();

    if (error) throw fromDbError(error);
    return { supplierId: data.id };
  });
}

export async function updateSupplier(
  id: string,
  input: SupplierInput,
): Promise<{ supplierId: string }> {
  return runOperation("procurement.supplier.update", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("suppliers")
      .update({
        code: input.code,
        name: input.name,
        contact_name: input.contactName ?? null,
        email: input.email ?? null,
        phone: input.phone ?? null,
        address: input.address ?? null,
        gstin: input.gstin ?? null,
        payment_terms: input.paymentTerms ?? null,
        lead_time_days: input.leadTimeDays ?? 0,
      })
      .eq("id", id)
      .select("id")
      .single();

    if (error) throw fromDbError(error);
    return { supplierId: data.id };
  });
}

export async function archiveSupplier(id: string): Promise<void> {
  return runOperation("procurement.supplier.archive", async () => {
    const supabase = await createClient();
    const { error } = await supabase
      .from("suppliers")
      .update({ is_active: false, archived_at: new Date().toISOString() })
      .eq("id", id);

    if (error) throw fromDbError(error);
  });
}

// ---------------------------------------------------------------------------
// Variant options (shared by requisition / PO / GRN pickers)
// ---------------------------------------------------------------------------

export async function listVariantOptions(): Promise<VariantOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_variants")
    .select(
      "id, sku, name, default_cost, products(name, track_batches, track_expiry)",
    )
    .eq("status", "active")
    .order("sku")
    .limit(500);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => {
    const product = one(
      row.products as Nested<{
        name: string;
        track_batches: boolean;
        track_expiry: boolean;
      }>,
    );
    return {
      id: row.id,
      sku: row.sku,
      name: row.name,
      productName: product?.name ?? "",
      trackBatches: product?.track_batches ?? false,
      trackExpiry: product?.track_expiry ?? false,
      defaultCost: row.default_cost == null ? null : Number(row.default_cost),
    };
  });
}

// ---------------------------------------------------------------------------
// Requisitions
// ---------------------------------------------------------------------------

export async function listRequisitions(): Promise<RequisitionRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchase_requisitions")
    .select(
      "id, requisition_no, status, created_at, locations(name), suppliers(name), purchase_requisition_items(id)",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => {
    const location = one(row.locations as Nested<{ name: string }>);
    const supplier = one(row.suppliers as Nested<{ name: string }>);
    const items = (row.purchase_requisition_items ?? []) as { id: string }[];
    return {
      id: row.id,
      requisitionNo: row.requisition_no,
      status: row.status,
      locationName: location?.name ?? "",
      supplierName: supplier?.name ?? null,
      requestedAt: row.created_at,
      lineCount: items.length,
    };
  });
}

export async function createRequisition(
  input: RequisitionInput,
  idempotencyKey: string,
): Promise<{ requisition_id: string; requisition_no: string }> {
  return runOperation("procurement.requisition.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_purchase_requisition", {
      p_payload: {
        requested_for_location_id: input.locationId,
        supplier_id: input.supplierId ?? null,
        notes: input.notes ?? null,
        items: input.lines.map((line) => ({
          variant_id: line.variantId,
          qty: line.qty,
          unit_cost: line.unitCost ?? null,
          notes: line.notes ?? null,
        })),
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { requisition_id: string; requisition_no: string };
  });
}

export async function transitionRequisition(
  id: string,
  action: string,
  reason: string | null,
  idempotencyKey: string,
): Promise<{ requisition_id: string; status: string }> {
  return runOperation("procurement.requisition.transition", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "transition_purchase_requisition",
      {
        p_requisition_id: id,
        p_action: action,
        p_reason: reason,
        p_idempotency_key: idempotencyKey,
      },
    );

    if (error) throw fromDbError(error);
    return data as { requisition_id: string; status: string };
  });
}

// ---------------------------------------------------------------------------
// Purchase orders
// ---------------------------------------------------------------------------

export async function listPurchaseOrders(): Promise<PurchaseOrderRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchase_orders")
    .select(
      "id, po_no, status, order_date, expected_date, created_at, suppliers(name), locations(name), purchase_order_items(ordered_qty, unit_cost)",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => {
    const supplier = one(row.suppliers as Nested<{ name: string }>);
    const location = one(row.locations as Nested<{ name: string }>);
    const items = (row.purchase_order_items ?? []) as {
      ordered_qty: number;
      unit_cost: number;
    }[];
    return {
      id: row.id,
      poNo: row.po_no,
      status: row.status,
      supplierName: supplier?.name ?? "",
      locationName: location?.name ?? "",
      orderDate: row.order_date,
      expectedDate: row.expected_date,
      lineCount: items.length,
      totalValue: items.reduce(
        (sum, item) => sum + item.ordered_qty * Number(item.unit_cost),
        0,
      ),
      createdAt: row.created_at,
    };
  });
}

export async function getPurchaseOrder(
  id: string,
): Promise<PurchaseOrderDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchase_orders")
    .select(
      "id, po_no, status, supplier_id, location_id, requisition_id, order_date, expected_date, terms, notes, created_at, suppliers(name), locations(name), purchase_order_items(id, variant_id, ordered_qty, received_qty, accepted_qty, damaged_qty, rejected_qty, unit_cost, product_variants(sku, name))",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) throw fromDbError(error);
  if (!data) return null;

  const supplier = one(data.suppliers as Nested<{ name: string }>);
  const location = one(data.locations as Nested<{ name: string }>);
  const items = (data.purchase_order_items ?? []) as {
    id: string;
    variant_id: string;
    ordered_qty: number;
    received_qty: number;
    accepted_qty: number;
    damaged_qty: number;
    rejected_qty: number;
    unit_cost: number;
    product_variants: Nested<{ sku: string; name: string }>;
  }[];

  const lines: PurchaseOrderLine[] = items.map((item) => {
    const variant = one(item.product_variants);
    return {
      id: item.id,
      variantId: item.variant_id,
      sku: variant?.sku ?? "",
      variantName: variant?.name ?? "",
      orderedQty: item.ordered_qty,
      receivedQty: item.received_qty,
      acceptedQty: item.accepted_qty,
      damagedQty: item.damaged_qty,
      rejectedQty: item.rejected_qty,
      unitCost: Number(item.unit_cost),
    };
  });

  return {
    id: data.id,
    poNo: data.po_no,
    status: data.status,
    supplierId: data.supplier_id,
    locationId: data.location_id,
    requisitionId: data.requisition_id,
    supplierName: supplier?.name ?? "",
    locationName: location?.name ?? "",
    orderDate: data.order_date,
    expectedDate: data.expected_date,
    terms: data.terms,
    notes: data.notes,
    lineCount: lines.length,
    totalValue: lines.reduce(
      (sum, line) => sum + line.orderedQty * line.unitCost,
      0,
    ),
    createdAt: data.created_at,
    lines,
  };
}

export async function createPurchaseOrder(
  input: PurchaseOrderInput,
  idempotencyKey: string,
): Promise<{ po_id: string; po_no: string }> {
  return runOperation("procurement.purchase_order.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_purchase_order", {
      p_payload: {
        supplier_id: input.supplierId,
        location_id: input.locationId,
        requisition_id: input.requisitionId ?? null,
        expected_date: input.expectedDate ?? null,
        terms: input.terms ?? null,
        notes: input.notes ?? null,
        items: input.lines.map((line) => ({
          variant_id: line.variantId,
          ordered_qty: line.orderedQty,
          unit_cost: line.unitCost,
          tax_rate: line.taxRate ?? 0,
          discount: line.discount ?? 0,
          scheme_type: line.schemeType ?? "none",
          scheme_qty: line.schemeQty ?? 0,
          scheme_value: line.schemeValue ?? 0,
          notes: line.notes ?? null,
        })),
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { po_id: string; po_no: string };
  });
}

export async function transitionPurchaseOrder(
  id: string,
  action: string,
  reason: string | null,
  idempotencyKey: string,
): Promise<{ po_id: string; status: string }> {
  return runOperation("procurement.purchase_order.transition", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("transition_purchase_order", {
      p_po_id: id,
      p_action: action,
      p_reason: reason,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { po_id: string; status: string };
  });
}

// ---------------------------------------------------------------------------
// Goods receipts
// ---------------------------------------------------------------------------

export async function listGoodsReceipts(): Promise<GoodsReceiptRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("goods_receipts")
    .select(
      "id, grn_no, status, receipt_date, posted_at, purchase_orders(po_no), suppliers(name), locations(name)",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => {
    const po = one(row.purchase_orders as Nested<{ po_no: string }>);
    const supplier = one(row.suppliers as Nested<{ name: string }>);
    const location = one(row.locations as Nested<{ name: string }>);
    return {
      id: row.id,
      grnNo: row.grn_no,
      status: row.status,
      poNo: po?.po_no ?? "",
      supplierName: supplier?.name ?? "",
      locationName: location?.name ?? "",
      receiptDate: row.receipt_date,
      postedAt: row.posted_at,
    };
  });
}

export async function getGoodsReceipt(
  id: string,
): Promise<GoodsReceiptDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("goods_receipts")
    .select(
      "id, grn_no, status, po_id, location_id, receipt_date, posted_at, supplier_invoice_no, freight_cost, duty_cost, other_charges, purchase_orders(po_no), suppliers(name), locations(name), goods_receipt_items(id, po_item_id, variant_id, ordered_qty, accepted_qty, damaged_qty, rejected_qty, unit_cost, product_variants(sku, name))",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) throw fromDbError(error);
  if (!data) return null;

  const po = one(data.purchase_orders as Nested<{ po_no: string }>);
  const supplier = one(data.suppliers as Nested<{ name: string }>);
  const location = one(data.locations as Nested<{ name: string }>);
  const items = (data.goods_receipt_items ?? []) as {
    id: string;
    po_item_id: string;
    variant_id: string;
    ordered_qty: number;
    accepted_qty: number;
    damaged_qty: number;
    rejected_qty: number;
    unit_cost: number;
    product_variants: Nested<{ sku: string; name: string }>;
  }[];

  return {
    id: data.id,
    grnNo: data.grn_no,
    status: data.status,
    poId: data.po_id,
    locationId: data.location_id,
    poNo: po?.po_no ?? "",
    supplierName: supplier?.name ?? "",
    locationName: location?.name ?? "",
    receiptDate: data.receipt_date,
    postedAt: data.posted_at,
    supplierInvoiceNo: data.supplier_invoice_no,
    freightCost: Number(data.freight_cost),
    dutyCost: Number(data.duty_cost),
    otherCharges: Number(data.other_charges),
    lines: items.map((item) => {
      const variant = one(item.product_variants);
      return {
        id: item.id,
        poItemId: item.po_item_id,
        variantId: item.variant_id,
        sku: variant?.sku ?? "",
        variantName: variant?.name ?? "",
        orderedQty: item.ordered_qty,
        acceptedQty: item.accepted_qty,
        damagedQty: item.damaged_qty,
        rejectedQty: item.rejected_qty,
        unitCost: Number(item.unit_cost),
      };
    }),
  };
}

export async function createGoodsReceipt(
  input: GoodsReceiptInput,
  idempotencyKey: string,
): Promise<{ grn_id: string; grn_no: string }> {
  return runOperation("procurement.goods_receipt.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_goods_receipt", {
      p_payload: {
        po_id: input.poId,
        receipt_date: input.receiptDate ?? null,
        supplier_invoice_no: input.supplierInvoiceNo ?? null,
        supplier_invoice_date: input.supplierInvoiceDate ?? null,
        freight_cost: input.freightCost ?? 0,
        duty_cost: input.dutyCost ?? 0,
        other_charges: input.otherCharges ?? 0,
        landed_cost_method: input.landedCostMethod,
        notes: input.notes ?? null,
        items: input.lines.map((line) => ({
          po_item_id: line.poItemId,
          variant_id: line.variantId,
          qty: line.qty,
          accepted_qty: line.acceptedQty,
          damaged_qty: line.damagedQty,
          rejected_qty: line.rejectedQty,
          unit_cost: line.unitCost,
          batch_no: line.batchNo ?? null,
          expiry_date: line.expiryDate ?? null,
          manufactured_on: line.manufacturedOn ?? null,
        })),
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { grn_id: string; grn_no: string };
  });
}

export async function postGoodsReceipt(
  id: string,
  idempotencyKey: string,
): Promise<{ grn_id: string; movement_group_id: string; line_count: number }> {
  return runOperation("procurement.goods_receipt.post", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("post_goods_receipt", {
      p_grn_id: id,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as {
      grn_id: string;
      movement_group_id: string;
      line_count: number;
    };
  });
}

// ---------------------------------------------------------------------------
// Purchase returns
// ---------------------------------------------------------------------------

export async function listPurchaseReturns(): Promise<PurchaseReturnRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchase_returns")
    .select(
      "id, return_no, status, return_date, reason, posted_at, goods_receipts(grn_no), suppliers(name)",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw fromDbError(error);

  return (data ?? []).map((row) => {
    const grn = one(row.goods_receipts as Nested<{ grn_no: string }>);
    const supplier = one(row.suppliers as Nested<{ name: string }>);
    return {
      id: row.id,
      returnNo: row.return_no,
      status: row.status,
      grnNo: grn?.grn_no ?? "",
      supplierName: supplier?.name ?? "",
      returnDate: row.return_date,
      reason: row.reason,
      postedAt: row.posted_at,
    };
  });
}

export async function createPurchaseReturn(
  input: PurchaseReturnInput,
  idempotencyKey: string,
): Promise<{ return_id: string; return_no: string }> {
  return runOperation("procurement.purchase_return.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("create_purchase_return", {
      p_payload: {
        grn_id: input.grnId,
        reason: input.reason,
        return_date: input.returnDate ?? null,
        notes: input.notes ?? null,
        items: input.lines.map((line) => ({
          grn_item_id: line.grnItemId,
          return_qty: line.returnQty,
          unit_cost: line.unitCost ?? null,
        })),
      },
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as { return_id: string; return_no: string };
  });
}

export async function postPurchaseReturn(
  id: string,
  idempotencyKey: string,
): Promise<{
  return_id: string;
  movement_group_id: string;
  line_count: number;
}> {
  return runOperation("procurement.purchase_return.post", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("post_purchase_return", {
      p_return_id: id,
      p_idempotency_key: idempotencyKey,
    });

    if (error) throw fromDbError(error);
    return data as {
      return_id: string;
      movement_group_id: string;
      line_count: number;
    };
  });
}

export async function requireSupplier(id: string): Promise<SupplierRow> {
  const supplier = await getSupplier(id);
  if (!supplier) throw new AppError("NOT_FOUND", "Supplier not found.", 404);
  return supplier;
}
