"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { safePushOnlineStock } from "@/modules/integrations/online-stock-sync";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import {
  approveCount,
  cancelCount,
  createAdjustment,
  createConversion,
  postOpening,
  quarantineStock,
  resolveQuarantine,
  postReceipt,
  postTransfer,
  saveCountLines,
  startCount,
  submitCount,
  transitionAdjustment,
  transitionConversion,
  upsertStorageBin,
} from "./server";
import {
  adjustmentSchema,
  multiAdjustmentSchema,
  type MultiAdjustmentInput,
  adjustmentTransitionSchema,
  countApproveSchema,
  countCancelSchema,
  countSaveSchema,
  conversionSchema,
  multiConversionSchema,
  type MultiConversionInput,
  conversionTransitionSchema,
  countStartSchema,
  openingSchema,
  quarantineResolveSchema,
  quarantineSchema,
  receiptSchema,
  transferSchema,
} from "./schemas";

export type FormState = {
  ok?: boolean;
  error?: string;
  correlationId?: string;
};

function parse(formData: FormData) {
  return Object.fromEntries(formData);
}

export async function postOpeningAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = openingSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await postOpening(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock();

  revalidatePath("/stock");
  redirect("/stock");
}

export type BulkOpeningResult = {
  ok?: boolean;
  error?: string;
  postedCount?: number;
  failed?: { sku: string; message: string }[];
};

export async function postBulkOpeningAction(input: {
  locationId: string;
  referenceNo?: string;
  rows: {
    variantId: string;
    sku: string;
    qty: number;
    unitCost: number;
    batchId?: string | null;
  }[];
}): Promise<BulkOpeningResult> {
  if (!input.locationId || input.rows.length === 0) {
    return { error: "Select a location and enter at least one quantity." };
  }

  let postedCount = 0;
  const postedVariantIds: string[] = [];
  const failed: { sku: string; message: string }[] = [];

  const supabase = await createClient();
  const variantIds = Array.from(new Set(input.rows.map((r) => r.variantId)));
  const { data: existingBalances } = await supabase
    .from("inventory_balances")
    .select("variant_id")
    .eq("location_id", input.locationId)
    .in("variant_id", variantIds)
    .gt("on_hand", 0);

  const alreadyStocked = new Set(
    (existingBalances ?? []).map((b) => b.variant_id),
  );

  for (const row of input.rows) {
    if (alreadyStocked.has(row.variantId)) {
      failed.push({
        sku: row.sku,
        message: "Already has stock at this location. Use Stock Adjustment.",
      });
      continue;
    }

    const parsed = openingSchema.safeParse({
      locationId: input.locationId,
      variantId: row.variantId,
      batchId: row.batchId || undefined,
      qty: row.qty,
      unitCost: row.unitCost,
      referenceNo: input.referenceNo || undefined,
    });
    if (!parsed.success) {
      failed.push({ sku: row.sku, message: firstIssue(parsed.error) });
      continue;
    }

    try {
      await postOpening(parsed.data, crypto.randomUUID());
      postedCount += 1;
      postedVariantIds.push(row.variantId);
    } catch (error) {
      failed.push({
        sku: row.sku,
        message: toActionError(error).error ?? "Failed to post.",
      });
    }
  }

  if (postedVariantIds.length > 0) {
    await safePushOnlineStock(postedVariantIds);
    revalidatePath("/stock");
    revalidatePath("/stock/opening");
  }

  return {
    ok: failed.length === 0,
    postedCount,
    failed: failed.length > 0 ? failed : undefined,
  };
}

export async function postReceiptAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = receiptSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await postReceipt(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock();

  revalidatePath("/stock");
  redirect("/stock");
}

export async function postTransferAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = transferSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await postTransfer(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock();

  revalidatePath("/transfers");
  revalidatePath("/stock");
  redirect("/transfers");
}

export async function createAdjustmentAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = adjustmentSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let adjustmentId: string;
  try {
    const result = await createAdjustment(parsed.data, crypto.randomUUID());
    adjustmentId = result.adjustment_id;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/stock");
  revalidatePath("/stock/adjustments");
  redirect(`/stock/adjustments/${adjustmentId}`);
}

export async function createMultiAdjustmentAction(
  input: MultiAdjustmentInput,
): Promise<FormState> {
  const parsed = multiAdjustmentSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let adjustmentId: string;
  try {
    const result = await createAdjustment(parsed.data, crypto.randomUUID());
    adjustmentId = result.adjustment_id;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/stock");
  revalidatePath("/stock/adjustments");
  redirect(`/stock/adjustments/${adjustmentId}`);
}

export async function transitionAdjustmentAction(
  formData: FormData,
): Promise<void> {
  const parsed = adjustmentTransitionSchema.safeParse(parse(formData));
  if (!parsed.success) return;

  await transitionAdjustment(parsed.data, crypto.randomUUID());

  await safePushOnlineStock();

  revalidatePath("/stock");
  revalidatePath("/stock/adjustments");
  revalidatePath(`/stock/adjustments/${parsed.data.id}`);
}

export async function createConversionAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = conversionSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let conversionId: string;
  try {
    const result = await createConversion(parsed.data, crypto.randomUUID());
    conversionId = result.conversion_id;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/stock");
  revalidatePath("/stock/conversions");
  redirect(`/stock/conversions/${conversionId}`);
}

export async function createMultiConversionAction(
  input: MultiConversionInput,
): Promise<FormState> {
  const parsed = multiConversionSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let conversionId: string;
  try {
    const result = await createConversion(parsed.data, crypto.randomUUID());
    conversionId = result.conversion_id;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/stock");
  revalidatePath("/stock/conversions");
  redirect(`/stock/conversions/${conversionId}`);
}

export async function transitionConversionAction(
  formData: FormData,
): Promise<void> {
  const parsed = conversionTransitionSchema.safeParse(parse(formData));
  if (!parsed.success) return;

  await transitionConversion(parsed.data, crypto.randomUUID());

  await safePushOnlineStock();

  revalidatePath("/stock");
  revalidatePath("/stock/conversions");
  revalidatePath(`/stock/conversions/${parsed.data.id}`);
}

export async function quarantineStockAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = quarantineSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await quarantineStock(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock();

  revalidatePath("/stock");
  revalidatePath("/stock/quarantine");
  revalidatePath("/stock/expiry");
  redirect("/stock/quarantine");
}

export async function resolveQuarantineAction(
  formData: FormData,
): Promise<void> {
  const parsed = quarantineResolveSchema.safeParse(parse(formData));
  if (!parsed.success) return;

  await resolveQuarantine(parsed.data, crypto.randomUUID());

  await safePushOnlineStock();

  revalidatePath("/stock");
  revalidatePath("/stock/quarantine");
  revalidatePath("/stock/expiry");
}

export async function startCountAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = countStartSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let sessionId: string;
  try {
    const result = await startCount(parsed.data, crypto.randomUUID());
    sessionId = result.session_id;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/stock/counts");
  redirect(`/stock/counts/${sessionId}`);
}

export async function saveCountAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const parsed = countSaveSchema.safeParse({
    id,
    items: [...formData.entries()]
      .filter(([key]) => key.startsWith("counted_"))
      .map(([key, value]) => ({
        id: key.slice("counted_".length),
        countedQty: value,
      })),
  });

  if (!parsed.success) redirect(`/stock/counts/${id}`);

  await saveCountLines(parsed.data);
  revalidatePath("/stock/counts");
  revalidatePath(`/stock/counts/${id}`);
}

export async function submitCountAction(formData: FormData): Promise<void> {
  const parsed = countCancelSchema
    .pick({ id: true })
    .safeParse({ id: formData.get("id") });
  if (!parsed.success) return;

  await submitCount(parsed.data.id, crypto.randomUUID());
  revalidatePath("/stock/counts");
  revalidatePath(`/stock/counts/${parsed.data.id}`);
}

export async function approveCountAction(formData: FormData): Promise<void> {
  const parsed = countApproveSchema.safeParse({
    id: formData.get("id"),
    acknowledge: formData.get("acknowledge"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) return;

  await approveCount(parsed.data, crypto.randomUUID());
  await safePushOnlineStock();
  revalidatePath("/stock");
  revalidatePath("/stock/counts");
  revalidatePath(`/stock/counts/${parsed.data.id}`);
  revalidatePath("/stock/adjustments");
}

export async function cancelCountAction(formData: FormData): Promise<void> {
  const parsed = countCancelSchema.safeParse({
    id: formData.get("id"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) return;

  await cancelCount(parsed.data, crypto.randomUUID());
  revalidatePath("/stock/counts");
  revalidatePath(`/stock/counts/${parsed.data.id}`);
}

export async function upsertStorageBinAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const locationId = String(formData.get("locationId") ?? "").trim();
  const code = String(formData.get("code") ?? "")
    .trim()
    .toUpperCase();
  const name = String(formData.get("name") ?? "").trim() || null;
  const isActive = formData.get("isActive") !== "off";

  if (!locationId || !code || code.length > 40) {
    return { error: "Select a branch and enter a bin code (1–40 chars)." };
  }
  try {
    await upsertStorageBin({ locationId, code, name, isActive });
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath("/stock/bins");
  return { ok: true };
}
