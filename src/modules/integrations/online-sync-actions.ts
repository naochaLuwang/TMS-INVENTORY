"use server";

import { revalidatePath } from "next/cache";
import { toActionError } from "@/lib/errors/app-error";
import {
  pushOnlineStockToStore,
  setOnlineAutoPushEnabled,
  syncOnlineProductsToTms,
  type ProductSyncSummary,
} from "./online-stock-sync";

export type OnlineSyncActionState = {
  ok?: boolean;
  error?: string;
  correlationId?: string;
  summary?: ProductSyncSummary;
  stockUpdated?: number;
};

export async function syncOnlineProductsAction(): Promise<OnlineSyncActionState> {
  try {
    const summary = await syncOnlineProductsToTms();
    revalidatePath("/catalogue");
    return { ok: true, summary };
  } catch (error) {
    return toActionError(error);
  }
}

export async function pushOnlineStockAction(): Promise<OnlineSyncActionState> {
  try {
    const res = await pushOnlineStockToStore();
    revalidatePath("/catalogue");
    return { ok: true, stockUpdated: res.updated };
  } catch (error) {
    return toActionError(error);
  }
}

export async function toggleOnlineAutoPushAction(
  enabled: boolean,
): Promise<OnlineSyncActionState> {
  try {
    await setOnlineAutoPushEnabled(enabled);
    revalidatePath("/catalogue");
    return { ok: true };
  } catch (error) {
    return toActionError(error);
  }
}
