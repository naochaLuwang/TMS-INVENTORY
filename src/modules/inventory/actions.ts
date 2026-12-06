"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import {
  postAdjustment,
  postOpening,
  postReceipt,
  postTransfer,
} from "./server";
import {
  adjustmentSchema,
  openingSchema,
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

export async function postAdjustmentAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = adjustmentSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await postAdjustment(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/stock");
  redirect("/stock");
}
