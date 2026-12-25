"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { safePushOnlineStock } from "@/modules/integrations/online-stock-sync";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import {
  cancelTransfer,
  closeTransfer,
  createTransfer,
  dispatchTransfer,
  listTransferRequestCandidates,
  receiveTransfer,
  requestTransfer,
  reserveTransfer,
  resolveDiscrepancy,
  transitionTransfer,
} from "./server";
import {
  candidateQuerySchema,
  closeTransferSchema,
  createTransferSchema,
  receiveTransferSchema,
  requestTransferSchema,
  resolveDiscrepancySchema,
  TRANSFER_REQUEST_CANDIDATE_PAGE_SIZE,
  transitionTransferSchema,
} from "./schemas";
import type { CandidateQueryInput } from "./schemas";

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

function refresh(id: string) {
  revalidatePath("/transfers");
  revalidatePath(`/transfers/${id}`);
  revalidatePath("/stock");
}

export async function createTransferAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = createTransferSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let transferId: string;
  try {
    const result = await createTransfer(parsed.data, crypto.randomUUID());
    transferId = result.transfer_id;
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/transfers");
  redirect(`/transfers/${transferId}`);
}

export async function requestTransferAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = requestTransferSchema.safeParse(parse(formData));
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

export async function listRequestCandidatesAction(input: CandidateQueryInput) {
  const parsed = candidateQuerySchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const page = parsed.data.page ?? 1;
  try {
    return await listTransferRequestCandidates({
      destinationLocationId: parsed.data.destinationLocationId,
      query: parsed.data.query,
      outOfStockOnly: parsed.data.outOfStockOnly ?? true,
      limit: TRANSFER_REQUEST_CANDIDATE_PAGE_SIZE,
      offset: (page - 1) * TRANSFER_REQUEST_CANDIDATE_PAGE_SIZE,
    });
  } catch (error) {
    return { error: toActionError(error).error };
  }
}

export async function transitionTransferAction(
  formData: FormData,
): Promise<void> {
  const parsed = transitionTransferSchema.safeParse(parse(formData));
  if (!parsed.success) return;
  await transitionTransfer(parsed.data, crypto.randomUUID());
  await safePushOnlineStock();
  refresh(parsed.data.id);
}

export async function resolveDiscrepancyAction(
  formData: FormData,
): Promise<void> {
  const parsed = resolveDiscrepancySchema.safeParse(parse(formData));
  if (!parsed.success) return;
  await resolveDiscrepancy(parsed.data, crypto.randomUUID());
  refresh(parsed.data.transferId);
}

export async function reserveTransferAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await reserveTransfer(id, crypto.randomUUID());
  await safePushOnlineStock();
  refresh(id);
}

export async function dispatchTransferAction(
  formData: FormData,
): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await dispatchTransfer(id, crypto.randomUUID());
  await safePushOnlineStock();
  refresh(id);
}

export async function cancelTransferAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  await cancelTransfer(id, crypto.randomUUID());
  await safePushOnlineStock();
  refresh(id);
}

export async function closeTransferAction(formData: FormData): Promise<void> {
  const parsed = closeTransferSchema.safeParse(parse(formData));
  if (!parsed.success) return;
  await closeTransfer(parsed.data, crypto.randomUUID());
  refresh(parsed.data.transferId);
}

export async function receiveTransferAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = receiveTransferSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await receiveTransfer(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock();

  refresh(parsed.data.transferId);
  redirect(`/transfers/${parsed.data.transferId}`);
}
