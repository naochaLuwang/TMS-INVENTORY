"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin, requireUser } from "@/lib/auth/session";
import { toActionError } from "@/lib/errors/app-error";

export async function unlockManagerElevationAction(passcode: string): Promise<{
  ok?: boolean;
  error?: string;
  expiresAt?: string | null;
}> {
  await requireUser();
  const trimmed = passcode.trim();
  if (!trimmed) {
    return { error: "Enter the manager passcode." };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "unlock_manager_elevation" as never,
      { p_passcode: trimmed } as never,
    );
    if (error) {
      return toActionError(error);
    }
    const result = data as { expires_at?: string | null } | null;
    revalidatePath("/", "layout");
    return { ok: true, expiresAt: result?.expires_at ?? null };
  } catch (error) {
    return toActionError(error);
  }
}

export async function lockManagerElevationAction(): Promise<{ ok: boolean }> {
  await requireUser();
  const supabase = await createClient();
  await supabase.rpc("lock_manager_elevation" as never);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setManagerPasscodeAction(input: {
  locationId: string | null;
  passcode: string;
}): Promise<{ ok?: boolean; error?: string }> {
  await requireAdmin();
  const trimmed = input.passcode.trim();
  if (trimmed.length < 4 || trimmed.length > 32) {
    return { error: "Passcode must be 4 to 32 characters." };
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc(
      "admin_set_manager_passcode" as never,
      {
        p_location_id: input.locationId || null,
        p_passcode: trimmed,
      } as never,
    );
    if (error) return toActionError(error);
    revalidatePath("/admin/users");
    return { ok: true };
  } catch (error) {
    return toActionError(error);
  }
}

export async function rotateManagerPasscodeAction(
  locationId: string | null,
): Promise<{ ok?: boolean; error?: string; passcode?: string }> {
  await requireAdmin();
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "admin_rotate_manager_passcode" as never,
      { p_location_id: locationId || null } as never,
    );
    if (error) return toActionError(error);
    revalidatePath("/admin/users");
    const result = data as { current_passcode?: string } | null;
    return { ok: true, passcode: result?.current_passcode };
  } catch (error) {
    return toActionError(error);
  }
}
