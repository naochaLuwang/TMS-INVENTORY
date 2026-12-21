import "server-only";

import { createClient } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import type { LocationInput } from "./schemas";

export async function listLocations() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("locations")
    .select(
      "id, code, name, type, address, is_active, inventory_frozen, is_system",
    )
    .order("code");

  if (error) throw fromDbError(error);
  return data ?? [];
}

export async function createLocation(input: LocationInput) {
  return runOperation("locations.create", async () => {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("locations")
      .insert({
        code: input.code,
        name: input.name,
        type: input.type,
        address: input.address ?? null,
      })
      .select("id")
      .single();

    if (error) throw fromDbError(error);
    return data;
  });
}
