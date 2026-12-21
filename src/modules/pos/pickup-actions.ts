"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { toActionError } from "@/lib/errors/app-error";
import { safePushOnlineStock } from "@/modules/integrations/online-stock-sync";
import {
  dispatchDeliveryOrder,
  handoverPickupOrder,
  releasePickupOrder,
  reserveAndMarkReadyPickup,
} from "./pickup";
import type { FormState } from "./actions";

const reserveSchema = z.object({
  externalOrderId: z.string().trim().min(1),
  locationId: z.string().uuid(),
  paymentStatus: z.string().trim().default("pending"),
  lines: z.array(
    z.object({
      barcode: z.string().trim().min(1),
      qty: z.coerce.number().int().positive(),
    }),
  ),
});

export async function reservePickupAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  let parsedLines: unknown = [];
  try {
    parsedLines = JSON.parse(String(formData.get("lines") ?? "[]"));
  } catch {
    return { error: "Invalid order items." };
  }
  const parsed = reserveSchema.safeParse({
    externalOrderId: formData.get("externalOrderId"),
    locationId: formData.get("locationId"),
    paymentStatus: formData.get("paymentStatus") ?? "pending",
    lines: parsedLines,
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid pickup input.",
    };
  }

  try {
    await reserveAndMarkReadyPickup(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock();

  revalidatePath("/online-orders");
  revalidatePath(`/online-orders/${parsed.data.externalOrderId}`);
  revalidatePath("/pos");
  revalidatePath("/stock");
  return { ok: true };
}

const handoverSchema = z.object({
  externalOrderId: z.string().trim().min(1),
  locationId: z.string().uuid(),
  shiftId: z.string().uuid().optional().or(z.literal("")),
  collectedAmount: z.coerce.number().min(0).default(0),
  collectedMethod: z.string().trim().optional(),
});

export async function handoverPickupAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = handoverSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid handover input.",
    };
  }

  try {
    await handoverPickupOrder({
      externalOrderId: parsed.data.externalOrderId,
      locationId: parsed.data.locationId,
      shiftId: parsed.data.shiftId || null,
      collectedAmount: parsed.data.collectedAmount,
      collectedMethod: parsed.data.collectedMethod || null,
    });
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock();

  revalidatePath("/online-orders");
  revalidatePath(`/online-orders/${parsed.data.externalOrderId}`);
  revalidatePath("/pos");
  revalidatePath("/stock");
  return { ok: true };
}

const releaseSchema = z.object({
  externalOrderId: z.string().trim().min(1),
  nextWebsiteStatus: z.enum(["no_show", "cancelled"]).default("no_show"),
});

export async function releasePickupAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = releaseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: "Invalid release request." };
  }

  try {
    await releasePickupOrder(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock();

  revalidatePath("/online-orders");
  revalidatePath(`/online-orders/${parsed.data.externalOrderId}`);
  revalidatePath("/pos");
  revalidatePath("/stock");
  return { ok: true };
}

export async function dispatchDeliveryAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const externalOrderId = String(formData.get("externalOrderId") ?? "").trim();
  if (!externalOrderId) return { error: "Order ID required." };

  try {
    await dispatchDeliveryOrder(externalOrderId);
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock();

  revalidatePath("/online-orders");
  revalidatePath(`/online-orders/${externalOrderId}`);
  revalidatePath("/stock");
  return { ok: true };
}
