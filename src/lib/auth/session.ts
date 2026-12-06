import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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

export async function requirePermission(permission: string) {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("has_permission", {
    p_permission: permission,
  });
  if (error || !data) {
    throw new Error("FORBIDDEN");
  }
}

export async function requireLocationAccess(locationId: string) {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("has_location_access", {
    p_location_id: locationId,
  });
  if (error || !data) {
    throw new Error("LOCATION_FORBIDDEN");
  }
}
