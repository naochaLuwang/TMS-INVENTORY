"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import {
  archiveSupplier,
  createGoodsReceipt,
  createPurchaseOrder,
  createPurchaseReturn,
  createRequisition,
  createSupplier,
  postGoodsReceipt,
  postPurchaseReturn,
  transitionPurchaseOrder,
  transitionRequisition,
  updateSupplier,
} from "./server";
import {
  goodsReceiptSchema,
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
  revalidatePath("/procurement/goods-receipts");
  revalidatePath(`/procurement/goods-receipts/${id}`);
  revalidatePath("/stock");
  revalidatePath("/procurement/purchase-orders");
  revalidatePath(`/procurement/purchase-orders`);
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
  revalidatePath("/procurement/returns");
  revalidatePath("/stock");
}
