import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors/app-error";

export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/sign-in");
  }
  return user;
}

export async function hasPermission(permission: string) {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("has_permission", {
    p_permission: permission,
  });
  return !error && !!data;
}

/** Admin console gate: signed-in and holding admin.roles, else back to the app. */
export async function requireAdmin() {
  const user = await requireUser();
  if (!(await hasPermission("admin.roles"))) {
    redirect("/dashboard");
  }
  return user;
}

export async function requirePermission(permission: string) {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("has_permission", {
    p_permission: permission,
  });
  if (error || !data) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission for this action.",
      403,
    );
  }
}

export async function requireLocationAccess(locationId: string) {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("has_location_access", {
    p_location_id: locationId,
  });
  if (error || !data) {
    throw new AppError(
      "LOCATION_FORBIDDEN",
      "You do not have access to that location.",
      403,
    );
  }
}
