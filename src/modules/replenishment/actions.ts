"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import { requestTransfer } from "@/modules/transfers/server";
import { requestTransferSchema } from "@/modules/transfers/schemas";
import { setReorderRule } from "./server";
import { reorderRuleSchema } from "./schemas";

export type FormState = { error?: string; correlationId?: string };

export async function setReorderRuleAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = reorderRuleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await setReorderRule(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/stock/replenishment");
  return {};
}

export async function raiseReplenishmentAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const variantIds = formData.getAll("variant").map(String);
  const parsed = requestTransferSchema.safeParse({
    sourceLocationId: formData.get("sourceLocationId"),
    destinationLocationId: formData.get("destinationLocationId"),
    reason: formData.get("reason"),
    lines: variantIds.map((variantId) => ({
      variantId,
      qty: formData.get(`qty_${variantId}`),
    })),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let transferId: string;
  try {
    const result = await requestTransfer(parsed.data, crypto.randomUUID());
    transferId = result.transfer_id;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/transfers");
  redirect(`/transfers/${transferId}`);
}
