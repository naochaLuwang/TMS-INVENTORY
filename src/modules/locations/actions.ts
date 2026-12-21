"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import { createLocation, setLocationPickupEnabled } from "./server";
import { locationSchema } from "./schemas";
import { z } from "zod";

export type FormState = { error?: string; correlationId?: string };

export async function createLocationAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = locationSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  try {
    await createLocation(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/locations");
  redirect("/locations");
}

const togglePickupSchema = z.object({
  locationId: z.string().uuid(),
  enabled: z.enum(["true", "false"]),
});

export async function toggleLocationPickupAction(formData: FormData) {
  const parsed = togglePickupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;

  await setLocationPickupEnabled(
    parsed.data.locationId,
    parsed.data.enabled === "true",
  );
  revalidatePath("/locations");
  revalidatePath("/online-orders");
  revalidatePath("/pos");
}
