"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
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
} from "./server";
import {
  adjustmentSchema,
  adjustmentTransitionSchema,
  countApproveSchema,
  countCancelSchema,
  countSaveSchema,
  conversionSchema,
  conversionTransitionSchema,
  countStartSchema,
  openingSchema,
  quarantineResolveSchema,
  quarantineSchema,
  receiptSchema,
  transferSchema,
} from "./schemas";

export type FormState = { error?: string; correlationId?: string };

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

  revalidatePath("/stock");
  redirect("/stock");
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

export async function transitionAdjustmentAction(
  formData: FormData,
): Promise<void> {
  const parsed = adjustmentTransitionSchema.safeParse(parse(formData));
  if (!parsed.success) return;

  await transitionAdjustment(parsed.data, crypto.randomUUID());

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

export async function transitionConversionAction(
  formData: FormData,
): Promise<void> {
  const parsed = conversionTransitionSchema.safeParse(parse(formData));
  if (!parsed.success) return;

  await transitionConversion(parsed.data, crypto.randomUUID());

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
