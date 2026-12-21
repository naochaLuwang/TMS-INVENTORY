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
  setCatalogPresetDiscount,
  setCatalogStatus,
  updateBatchPrice,
  updateCatalogItem,
  type ImportResult,
} from "./server";
import {
  barcodeSchema,
  batchSchema,
  catalogItemSchema,
  catalogStatusSchema,
  setCatalogPresetDiscountSchema,
  updateBatchPriceSchema,
  updateCatalogItemSchema,
} from "./schemas";

export type FormState = {
  ok?: boolean;
  error?: string;
  correlationId?: string;
};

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

export async function updateCatalogItemAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = updateCatalogItemSchema.safeParse(
    Object.fromEntries(formData),
  );
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  try {
    await updateCatalogItem(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/catalogue");
  revalidatePath(`/catalogue/${parsed.data.variantId}`);
  redirect(`/catalogue/${parsed.data.variantId}`);
}

export async function setCatalogPresetDiscountAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = setCatalogPresetDiscountSchema.safeParse(
    Object.fromEntries(formData),
  );
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  try {
    await setCatalogPresetDiscount(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/catalogue/presets");
  revalidatePath("/catalogue");
  revalidatePath("/pos");
  return { ok: true };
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

export async function updateBatchPriceAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = updateBatchPriceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  try {
    await updateBatchPrice(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/stock");
  revalidatePath("/pos");
  revalidatePath("/catalogue");
  if (parsed.data.variantId) {
    revalidatePath(`/catalogue/${parsed.data.variantId}`);
    revalidatePath(`/catalogue/${parsed.data.variantId}/edit`);
  }
  return { ok: true };
}

export async function setCatalogStatusAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = catalogStatusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  try {
    await setCatalogStatus(
      {
        entity: parsed.data.entity,
        id: parsed.data.id,
        status: parsed.data.status,
      },
      crypto.randomUUID(),
    );
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/catalogue");
  revalidatePath(`/catalogue/${parsed.data.variantId}`);
  revalidatePath(`/catalogue/${parsed.data.variantId}/edit`);
  redirect(`/catalogue/${parsed.data.variantId}/edit`);
}
