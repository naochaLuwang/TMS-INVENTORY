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
  posKiosk: boolean;
  unreadNotifications: number;
  managerElevation: {
    active: boolean;
    expiresAt: string | null;
  };
};

const POS_KIOSK_CAPABILITIES = new Set<Capability>(
  CAPABILITIES.filter((capability) => capability.startsWith("pos.")),
);

const known = new Set<string>(CAPABILITIES);

function isCapability(value: string | undefined): value is Capability {
  return value !== undefined && known.has(value);
}

/** One per-request read of the signed-in user's permissions and location scope. */
export const getViewer = cache(async (): Promise<Viewer> => {
  const user = await requireUser();
  const supabase = await createClient();

  const fastRes = await supabase.rpc("get_viewer_context" as never);
  if (!fastRes.error && fastRes.data && typeof fastRes.data === "object") {
    const ctx = fastRes.data as {
      permissions?: string[];
      location_count?: number;
      pos_kiosk?: boolean;
      unread_notifications?: number;
      manager_elevation?: {
        active?: boolean;
        expires_at?: string | null;
      };
    };
    return {
      permissions: (ctx.permissions ?? []).filter(isCapability).sort(),
      locationCount: Number(ctx.location_count ?? 0),
      posKiosk: Boolean(ctx.pos_kiosk),
      unreadNotifications: Number(ctx.unread_notifications ?? 0),
      managerElevation: {
        active: Boolean(ctx.manager_elevation?.active),
        expiresAt: ctx.manager_elevation?.expires_at ?? null,
      },
    };
  }

  const [roleRows, permissionRows, locations, profileRow, elevationRow] =
    await Promise.all([
      supabase.from("user_roles").select("role_id").eq("user_id", user.id),
      supabase.from("permissions").select("id, code"),
      listLocations(),
      supabase
        .from("profiles")
        .select("pos_kiosk")
        .eq("id", user.id)
        .maybeSingle(),
      supabase.rpc("get_manager_elevation_session" as never),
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

  const elevationData = (elevationRow.error ? null : elevationRow.data) as {
    active?: boolean;
    expires_at?: string | null;
    permissions?: string[];
  } | null;

  const elevatedPerms =
    elevationData?.active && Array.isArray(elevationData.permissions)
      ? elevationData.permissions
      : [];

  const permissions = [
    ...new Set([
      ...(grantRows.data ?? []).map((row) => codeById.get(row.permission_id)),
      ...elevatedPerms,
    ]),
  ]
    .filter(isCapability)
    .sort();

  const posKiosk = profileRow.error
    ? false
    : Boolean((profileRow.data as { pos_kiosk?: boolean } | null)?.pos_kiosk);

  return {
    permissions,
    locationCount: locations.filter((location) => !location.is_system).length,
    posKiosk,
    unreadNotifications: 0,
    managerElevation: {
      active: Boolean(elevationData?.active),
      expiresAt: elevationData?.expires_at ?? null,
    },
  };
});

export function can(viewer: Viewer, permission: Capability): boolean {
  return viewer.permissions.includes(permission);
}

/** True when the signed-in user is assigned a Beauty Advisor role without owner/manager/admin override. */
export const isBeautyAdvisorUser = cache(async (): Promise<boolean> => {
  const viewer = await getViewer();
  if (viewer.managerElevation.active || can(viewer, "admin.roles")) {
    return false;
  }
  const user = await requireUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("user_roles")
    .select("roles!inner(code, name)")
    .eq("user_id", user.id);

  const roles = (data ?? []).map((row) => {
    const r = Array.isArray(row.roles) ? row.roles[0] : row.roles;
    return {
      code: (r?.code ?? "").toLowerCase(),
      name: (r?.name ?? "").toLowerCase(),
    };
  });
  const hasAdvisor = roles.some(
    (r) =>
      r.code === "beauty_advisor" ||
      r.code === "branch_associate" ||
      r.name.includes("beauty advisor") ||
      r.name.includes("branch associate"),
  );
  const hasHigher = roles.some((r) =>
    ["owner", "super_admin", "branch_manager", "manager", "admin"].includes(
      r.code,
    ),
  );
  return hasAdvisor && !hasHigher;
});

export function canAny(viewer: Viewer, permissions: Capability[]): boolean {
  return permissions.some((permission) => can(viewer, permission));
}

/** Page guard for a direct URL; the database still enforces every write. */
export async function requireCapability(
  permission: Capability,
): Promise<Viewer> {
  const viewer = await getViewer();
  if (viewer.posKiosk && !POS_KIOSK_CAPABILITIES.has(permission)) {
    redirect("/pos");
  }
  if (!can(viewer, permission)) {
    redirect(viewer.posKiosk ? "/pos" : "/dashboard");
  }
  return viewer;
}
