import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors/app-error";
import { listLocations } from "@/modules/locations/server";
import { requireUser } from "./session";

export const CAPABILITIES = [
  "admin.roles",
  "audit.read",
  "catalog.read",
  "catalog.write",
  "inventory.adjust",
  "inventory.adjust.approve",
  "inventory.convert",
  "inventory.convert.approve",
  "inventory.count",
  "inventory.count.approve",
  "inventory.opening_balance",
  "inventory.quarantine",
  "inventory.read",
  "inventory.receive",
  "inventory.replenish",
  "inventory.reserve",
  "inventory.transfer",
  "locations.read",
  "locations.write",
  "pos.discount",
  "pos.price_override",
  "pos.read",
  "pos.refund",
  "pos.sell",
  "pos.settings",
  "pos.shift",
  "pos.void",
  "procurement.approve",
  "procurement.read",
  "procurement.receive",
  "procurement.return",
  "procurement.write",
  "transfer.approve",
  "transfer.request",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

export type Viewer = {
  permissions: Capability[];
  locationCount: number;
};

const known = new Set<string>(CAPABILITIES);

function isCapability(value: string | undefined): value is Capability {
  return value !== undefined && known.has(value);
}

/** One per-request read of the signed-in user's permissions and location scope. */
export const getViewer = cache(async (): Promise<Viewer> => {
  const user = await requireUser();
  const supabase = await createClient();

  const [roleRows, permissionRows, locations] = await Promise.all([
    supabase.from("user_roles").select("role_id").eq("user_id", user.id),
    supabase.from("permissions").select("id, code"),
    listLocations(),
  ]);

  if (roleRows.error) throw fromDbError(roleRows.error);
  if (permissionRows.error) throw fromDbError(permissionRows.error);

  const roleIds = (roleRows.data ?? []).map((row) => row.role_id);
  const grantRows =
    roleIds.length === 0
      ? { data: [] as { permission_id: string }[], error: null }
      : await supabase
          .from("role_permissions")
          .select("permission_id")
          .in("role_id", roleIds);

  if (grantRows.error) throw fromDbError(grantRows.error);

  const codeById = new Map(
    (permissionRows.data ?? []).map((row) => [row.id, row.code]),
  );
  const permissions = [
    ...new Set(
      (grantRows.data ?? [])
        .map((row) => codeById.get(row.permission_id))
        .filter(isCapability),
    ),
  ].sort();

  return {
    permissions,
    locationCount: locations.filter((location) => !location.is_system).length,
  };
});

export function can(viewer: Viewer, permission: Capability): boolean {
  return viewer.permissions.includes(permission);
}

export function canAny(viewer: Viewer, permissions: Capability[]): boolean {
  return permissions.some((permission) => can(viewer, permission));
}

/** Page guard for a direct URL; the database still enforces every write. */
export async function requireCapability(
  permission: Capability,
): Promise<Viewer> {
  const viewer = await getViewer();
  if (!can(viewer, permission)) redirect("/dashboard");
  return viewer;
}
