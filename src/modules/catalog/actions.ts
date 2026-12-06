"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import {
  addBarcode,
  addBatch,
  createCatalogItem,
  importCatalogItems,
  updateProduct,
  updateVariant,
  type ImportResult,
} from "./server";
import {
  barcodeSchema,
  batchSchema,
  catalogItemSchema,
  updateProductSchema,
  updateVariantSchema,
} from "./schemas";

export type FormState = { error?: string; correlationId?: string };

export async function importCatalogAction(
  rows: unknown[],
): Promise<ImportResult[]> {
  if (!Array.isArray(rows) || rows.length === 0) {
    return [{ rowNumber: 0, sku: "", status: "failed", message: "No rows." }];
  }
  if (rows.length > 200) {
    return [
      {
        rowNumber: 0,
        sku: "",
        status: "failed",
        message: "Import is limited to 200 rows at a time.",
      },
    ];
  }
  return importCatalogItems(rows);
}

export async function createCatalogItemAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = catalogItemSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  let variantId: string;
  try {
    const result = await createCatalogItem(parsed.data, crypto.randomUUID());
    variantId = result.variant_id;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/catalogue");
  redirect(`/catalogue/${variantId}`);
}

export async function updateProductAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = updateProductSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  try {
    await updateProduct(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/catalogue");
  const target = parsed.data.variantId ?? parsed.data.productId;
  revalidatePath(`/catalogue/${target}`);
  redirect(`/catalogue/${target}`);
}

export async function updateVariantAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = updateVariantSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  try {
    await updateVariant(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath(`/catalogue/${parsed.data.variantId}`);
  redirect(`/catalogue/${parsed.data.variantId}`);
}

export async function addBarcodeAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = barcodeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  try {
    await addBarcode(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath(`/catalogue/${parsed.data.variantId}`);
  redirect(`/catalogue/${parsed.data.variantId}/edit`);
}

export async function addBatchAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = batchSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  try {
    await addBatch(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath(`/catalogue/${parsed.data.variantId}`);
  redirect(`/catalogue/${parsed.data.variantId}/edit`);
}
