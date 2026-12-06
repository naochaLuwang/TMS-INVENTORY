"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import { createLocation } from "./server";
import { locationSchema } from "./schemas";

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
