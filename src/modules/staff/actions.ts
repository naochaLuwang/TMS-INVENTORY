"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import { createStaff, updateStaff } from "./server";
import { createStaffSchema, updateStaffSchema } from "./schemas";

export type FormState = { error?: string; correlationId?: string };

function parse(formData: FormData): Record<string, unknown> {
  return {
    ...Object.fromEntries(formData),
    locationIds: formData
      .getAll("locationIds")
      .filter((value): value is string => typeof value === "string" && !!value),
  };
}

export async function createStaffAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = createStaffSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await createStaff(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/admin/users");
  redirect("/admin/users");
}

export async function updateStaffAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = updateStaffSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await updateStaff(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/admin/users");
  redirect("/admin/users");
}
