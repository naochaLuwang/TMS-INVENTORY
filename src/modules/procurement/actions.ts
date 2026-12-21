"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { safePushOnlineStock } from "@/modules/integrations/online-stock-sync";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import {
  archiveSupplier,
  cancelPurchaseInvoice,
  createGoodsReceipt,
  createPurchaseInvoice,
  createPurchaseOrder,
  createPurchaseReturn,
  createRequisition,
  createSupplier,
  postGoodsReceipt,
  postPurchaseInvoice,
  postPurchaseReturn,
  transitionPurchaseOrder,
  transitionRequisition,
  updateSupplier,
} from "./server";
import {
  goodsReceiptSchema,
  purchaseInvoiceSchema,
  purchaseOrderSchema,
  purchaseReturnSchema,
  requisitionSchema,
  supplierSchema,
  transitionSchema,
} from "./schemas";

export type FormState = { error?: string; correlationId?: string };

function parse(formData: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = Object.fromEntries(formData);
  if (typeof raw.lines === "string") {
    try {
      raw.lines = JSON.parse(raw.lines);
    } catch {
      raw.lines = [];
    }
  }
  return raw;
}

export async function createSupplierAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = supplierSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await createSupplier(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/procurement/suppliers");
  redirect("/procurement/suppliers");
}

export async function updateSupplierAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  const parsed = supplierSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await updateSupplier(id, parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/procurement/suppliers");
  redirect("/procurement/suppliers");
}

export async function archiveSupplierAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await archiveSupplier(id);
  revalidatePath("/procurement/suppliers");
}

export async function createRequisitionAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = requisitionSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await createRequisition(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/procurement/requisitions");
  redirect("/procurement/requisitions");
}

export async function transitionRequisitionAction(
  formData: FormData,
): Promise<void> {
  const parsed = transitionSchema.safeParse(parse(formData));
  if (!parsed.success) return;

  await transitionRequisition(
    parsed.data.id,
    parsed.data.action,
    parsed.data.reason ?? null,
    crypto.randomUUID(),
  );
  revalidatePath("/procurement/requisitions");
}

export async function createPurchaseOrderAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = purchaseOrderSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let poId: string;
  try {
    const result = await createPurchaseOrder(parsed.data, crypto.randomUUID());
    poId = result.po_id;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/procurement/purchase-orders");
  redirect(`/procurement/purchase-orders/${poId}`);
}

export async function transitionPurchaseOrderAction(
  formData: FormData,
): Promise<void> {
  const parsed = transitionSchema.safeParse(parse(formData));
  if (!parsed.success) return;

  await transitionPurchaseOrder(
    parsed.data.id,
    parsed.data.action,
    parsed.data.reason ?? null,
    crypto.randomUUID(),
  );
  revalidatePath("/procurement/purchase-orders");
  revalidatePath(`/procurement/purchase-orders/${parsed.data.id}`);
}

export async function createGoodsReceiptAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = goodsReceiptSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let grnId: string;
  try {
    const result = await createGoodsReceipt(parsed.data, crypto.randomUUID());
    grnId = result.grn_id;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/procurement/goods-receipts");
  redirect(`/procurement/goods-receipts/${grnId}`);
}

export async function postGoodsReceiptAction(
  formData: FormData,
): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await postGoodsReceipt(id, crypto.randomUUID());
  await safePushOnlineStock();
  revalidatePath("/procurement/goods-receipts");
  revalidatePath(`/procurement/goods-receipts/${id}`);
  revalidatePath("/stock");
  revalidatePath("/procurement/purchase-orders");
  revalidatePath(`/procurement/purchase-orders`);
}

export async function createPurchaseInvoiceAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const raw = parse(formData);
  const parsed = purchaseInvoiceSchema.safeParse(raw);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const intent = raw.intent === "post" ? "post" : "draft";
  const rawDraftKey =
    typeof raw.idempotencyKey === "string" ? raw.idempotencyKey.trim() : "";
  const draftKey =
    rawDraftKey.length > 0 && rawDraftKey.length <= 128
      ? rawDraftKey
      : crypto.randomUUID();
  const rawPostKey =
    typeof raw.postIdempotencyKey === "string"
      ? raw.postIdempotencyKey.trim()
      : "";
  const postKey =
    rawPostKey.length > 0 && rawPostKey.length <= 128
      ? rawPostKey
      : crypto.randomUUID();

  let invoiceId: string;
  try {
    const result = await createPurchaseInvoice(parsed.data, draftKey);
    invoiceId = result.invoiceId;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/procurement/purchase-invoices");
  revalidatePath("/procurement");

  if (intent === "post") {
    try {
      await postPurchaseInvoice(invoiceId, postKey);
      await safePushOnlineStock();
      revalidatePath(`/procurement/purchase-invoices/${invoiceId}`);
      revalidatePath("/stock");
    } catch (error) {
      const failure = toActionError(error);
      const message = failure.error ?? "Draft saved, but posting failed.";
      redirect(
        `/procurement/purchase-invoices/${invoiceId}?postError=${encodeURIComponent(message)}`,
      );
    }
  }

  redirect(`/procurement/purchase-invoices/${invoiceId}`);
}

export async function postPurchaseInvoiceAction(
  formData: FormData,
): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await postPurchaseInvoice(id, crypto.randomUUID());
  await safePushOnlineStock();
  revalidatePath("/procurement/purchase-invoices");
  revalidatePath(`/procurement/purchase-invoices/${id}`);
  revalidatePath("/procurement");
  revalidatePath("/stock");
}

export async function cancelPurchaseInvoiceAction(
  formData: FormData,
): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await cancelPurchaseInvoice(id, crypto.randomUUID());
  revalidatePath("/procurement/purchase-invoices");
  revalidatePath(`/procurement/purchase-invoices/${id}`);
  revalidatePath("/procurement");
}

export async function createPurchaseReturnAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = purchaseReturnSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await createPurchaseReturn(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/procurement/returns");
  redirect("/procurement/returns");
}

export async function postPurchaseReturnAction(
  formData: FormData,
): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await postPurchaseReturn(id, crypto.randomUUID());
  await safePushOnlineStock();
  revalidatePath("/procurement/returns");
  revalidatePath("/stock");
}
