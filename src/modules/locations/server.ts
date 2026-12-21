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

export async function listLocationPickupFlags(): Promise<Map<string, boolean>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("locations")
    .select("id, pickup_enabled");
  const map = new Map<string, boolean>();
  if (error) {
    // Graceful fallback before 20261221001700_bopis_pickup.sql is applied.
    return map;
  }
  for (const row of data ?? []) {
    map.set(
      row.id,
      Boolean((row as { pickup_enabled?: boolean }).pickup_enabled),
    );
  }
  return map;
}

export async function setLocationPickupEnabled(
  locationId: string,
  enabled: boolean,
) {
  return runOperation("locations.set_pickup", async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc("admin_set_location_pickup", {
      p_location_id: locationId,
      p_pickup_enabled: enabled,
    });
    if (error) throw fromDbError(error);
  });
}
