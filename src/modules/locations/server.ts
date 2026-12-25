import "server-only";

import { createClient } from "@/lib/supabase/server";
import { requireCapability } from "@/lib/auth/viewer";
import { AppError, fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import type { LocationInput, UpdateLocationInput } from "./schemas";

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

export async function getLocation(id: string) {
  await requireCapability("locations.read");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("locations")
    .select(
      "id, code, name, type, address, is_active, inventory_frozen, is_system, online_fulfillment_enabled",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) throw fromDbError(error);
  return data;
}

export async function updateLocation(input: UpdateLocationInput) {
  return runOperation("locations.update", async () => {
    await requireCapability("locations.write");
    const supabase = await createClient();
    const { data: existing, error: lookupError } = await supabase
      .from("locations")
      .select("id, is_system")
      .eq("id", input.locationId)
      .maybeSingle();

    if (lookupError) throw fromDbError(lookupError);
    if (!existing) {
      throw new AppError("NOT_FOUND", "Location not found.", 404);
    }
    if (existing.is_system) {
      throw new AppError(
        "FORBIDDEN",
        "System locations cannot be edited.",
        403,
      );
    }

    const { error } = await supabase
      .from("locations")
      .update({
        code: input.code,
        name: input.name,
        type: input.type,
        address: input.address ?? null,
        is_active: input.isActive,
        online_fulfillment_enabled: input.onlineFulfillmentEnabled,
      })
      .eq("id", input.locationId);

    if (error) throw fromDbError(error);
    return { id: input.locationId };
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
