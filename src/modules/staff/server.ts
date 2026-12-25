import "server-only";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePermission, requireUser } from "@/lib/auth/session";
import { staffEmailFor } from "@/lib/auth/username";
import { AppError, fromDbError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";
import { log } from "@/lib/logging/logger";
import { listLocations } from "@/modules/locations/server";
import type { CreateStaffInput, UpdateStaffInput } from "./schemas";
import { capabilityRoleOrder, type RoleMatrix } from "./capabilities";

export type StaffRole = { code: string; name: string };
export type StaffLocation = { id: string; code: string; name: string };

export type StaffRow = {
  id: string;
  fullName: string | null;
  username: string | null;
  email: string | null;
  isActive: boolean;
  posKiosk: boolean;
  roles: StaffRole[];
  locations: StaffLocation[];
  createdAt: string;
};

type RoleJoinRow = {
  user_id: string;
  roles: StaffRole | StaffRole[] | null;
};

type LocationJoinRow = {
  user_id: string;
  locations: StaffLocation | StaffLocation[] | null;
};

function one<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

export function isAdminStaff(staff: StaffRow) {
  return staff.roles.some((role) => role.code === "super_admin");
}

export async function isCurrentViewerOwner(): Promise<boolean> {
  await requirePermission("admin.roles");
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_roles")
    .select("roles!inner(code)")
    .eq("user_id", user.id);
  if (error) return false;
  return (data ?? []).some(
    (r) =>
      one((r as { roles: { code: string } | { code: string }[] | null }).roles)
        ?.code === "owner",
  );
}

/** Multi-role accounts are managed outside the console. */
export function isConsoleManaged(staff: StaffRow) {
  return staff.roles.length > 1;
}

export async function listStaff(): Promise<StaffRow[]> {
  await requirePermission("admin.roles");
  const supabase = await createClient();

  const [profiles, roleRows, locationRows] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, full_name, username, email, is_active, pos_kiosk, created_at",
      )
      .order("created_at", { ascending: false }),
    supabase.from("user_roles").select("user_id, roles(code, name)"),
    supabase
      .from("user_locations")
      .select("user_id, locations(id, code, name)"),
  ]);

  if (profiles.error) throw fromDbError(profiles.error);
  if (roleRows.error) throw fromDbError(roleRows.error);
  if (locationRows.error) throw fromDbError(locationRows.error);

  const rolesByUser = new Map<string, StaffRole[]>();
  for (const row of (roleRows.data ?? []) as RoleJoinRow[]) {
    const role = one(row.roles);
    if (!role) continue;
    const list = rolesByUser.get(row.user_id) ?? [];
    list.push(role);
    rolesByUser.set(row.user_id, list);
  }

  const locationsByUser = new Map<string, StaffLocation[]>();
  for (const row of (locationRows.data ?? []) as LocationJoinRow[]) {
    const location = one(row.locations);
    if (!location) continue;
    const list = locationsByUser.get(row.user_id) ?? [];
    list.push(location);
    locationsByUser.set(row.user_id, list);
  }

  return (profiles.data ?? []).map((profile) => ({
    id: profile.id,
    fullName: profile.full_name,
    username: profile.username,
    email: profile.email,
    isActive: profile.is_active,
    posKiosk: Boolean(
      (profile as typeof profile & { pos_kiosk?: boolean }).pos_kiosk,
    ),
    roles: (rolesByUser.get(profile.id) ?? []).sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
    locations: (locationsByUser.get(profile.id) ?? []).sort((a, b) =>
      a.code.localeCompare(b.code),
    ),
    createdAt: profile.created_at,
  }));
}

export async function getStaff(id: string): Promise<StaffRow | null> {
  const staff = await listStaff();
  return staff.find((row) => row.id === id) ?? null;
}

export async function listStaffRoles(): Promise<StaffRole[]> {
  await requirePermission("admin.roles");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("roles")
    .select("code, name")
    .order("name");

  if (error) throw fromDbError(error);
  return (data ?? []).filter(
    (role) => role.code !== "owner" && role.code !== "super_admin",
  );
}

export async function listRoleMatrix(): Promise<RoleMatrix> {
  await requirePermission("admin.roles");
  const supabase = await createClient();

  const [roleRows, grantRows, permissionRows] = await Promise.all([
    supabase.from("roles").select("id, code, name"),
    supabase.from("role_permissions").select("role_id, permission_id"),
    supabase.from("permissions").select("id, code"),
  ]);

  if (roleRows.error) throw fromDbError(roleRows.error);
  if (grantRows.error) throw fromDbError(grantRows.error);
  if (permissionRows.error) throw fromDbError(permissionRows.error);

  const roleByCode = new Map<string, { code: string; name: string }>();
  const roleCodeById = new Map<string, string>();
  for (const role of (roleRows.data ?? []) as {
    id: string;
    code: string;
    name: string;
  }[]) {
    roleByCode.set(role.code, { code: role.code, name: role.name });
    roleCodeById.set(role.id, role.code);
  }

  const permissionCodeById = new Map<string, string>();
  for (const permission of (permissionRows.data ?? []) as {
    id: string;
    code: string;
  }[]) {
    permissionCodeById.set(permission.id, permission.code);
  }

  const byRole: Record<string, string[]> = {};
  for (const role of roleByCode.values()) byRole[role.code] = [];
  for (const grant of (grantRows.data ?? []) as {
    role_id: string;
    permission_id: string;
  }[]) {
    const roleCode = roleCodeById.get(grant.role_id);
    const permissionCode = permissionCodeById.get(grant.permission_id);
    if (roleCode && permissionCode) byRole[roleCode].push(permissionCode);
  }

  const ordered = capabilityRoleOrder
    .map((code) => roleByCode.get(code))
    .filter((role): role is { code: string; name: string } => Boolean(role));
  const extras = [...roleByCode.values()].filter(
    (role) => !capabilityRoleOrder.includes(role.code),
  );

  return { roles: [...ordered, ...extras], byRole };
}

export async function listAssignableLocations(): Promise<StaffLocation[]> {
  await requirePermission("admin.roles");
  const locations = await listLocations();
  return locations
    .filter(
      (location) =>
        location.is_active &&
        !location.is_system &&
        (location.type === "branch" || location.type === "warehouse"),
    )
    .map(({ id, code, name }) => ({ id, code, name }));
}

function roleCodesFor(input: {
  accountType: "owner" | "admin" | "user";
  role?: string;
}) {
  if (input.accountType === "owner") return ["owner"];
  return input.accountType === "admin" ? ["super_admin"] : [input.role!];
}

async function assignAccess(input: {
  userId: string;
  fullName: string;
  roleCodes: string[];
  locationIds: string[];
  isActive: boolean;
}) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_upsert_staff", {
    p_user_id: input.userId,
    p_full_name: input.fullName,
    p_role_codes: input.roleCodes,
    p_location_ids: input.locationIds,
    p_is_active: input.isActive,
  });
  if (error) throw fromDbError(error);
}

function mapCreateError(error: {
  message?: string;
  status?: number;
  code?: string;
}): AppError {
  const message = (error.message ?? "").toLowerCase();
  if (
    message.includes("already") ||
    message.includes("exists") ||
    error.code === "email_exists"
  ) {
    return new AppError(
      "CONFLICT",
      "A staff account with that username already exists.",
      409,
    );
  }
  return new AppError("INTERNAL", "Could not create the staff account.", 500);
}

export async function createStaff(input: CreateStaffInput) {
  return runOperation("staff.create", async () => {
    await requirePermission("admin.roles");
    if (input.accountType === "owner" && !(await isCurrentViewerOwner())) {
      throw new AppError(
        "FORBIDDEN",
        "Only an owner can assign the Owner role.",
        403,
      );
    }
    const admin = createAdminClient();

    const { data: existing, error: lookupError } = await admin
      .from("profiles")
      .select("id")
      .eq("username", input.username)
      .maybeSingle();
    if (lookupError) throw fromDbError(lookupError);
    if (existing) {
      throw new AppError(
        "CONFLICT",
        "A staff account with that username already exists.",
        409,
      );
    }

    const { data, error } = await admin.auth.admin.createUser({
      email: staffEmailFor(input.username),
      password: input.password,
      email_confirm: true,
      user_metadata: {
        full_name: input.fullName,
        username: input.username,
      },
    });

    if (error || !data.user) {
      log("warn", "staff.auth_create_failed", {
        status: error?.status,
        code: error?.code,
        message: error?.message,
      });
      throw mapCreateError(error ?? {});
    }

    const userId = data.user.id;
    try {
      await assignAccess({
        userId,
        fullName: input.fullName,
        roleCodes: roleCodesFor(input),
        locationIds: input.accountType === "user" ? input.locationIds : [],
        isActive: true,
      });
      if (input.accountType === "user" && input.posKiosk) {
        const supabase = await createClient();
        const { error: kioskError } = await supabase.rpc(
          "admin_set_staff_pos_kiosk",
          {
            p_user_id: userId,
            p_pos_kiosk: true,
          },
        );
        if (kioskError) throw fromDbError(kioskError);
      }
    } catch (accessError) {
      const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
      if (deleteError) {
        log("error", "staff.rollback_failed", {
          userId,
          message: deleteError.message,
        });
      }
      throw accessError;
    }

    return { id: userId };
  });
}

export async function updateStaff(input: UpdateStaffInput) {
  return runOperation("staff.update", async () => {
    await requirePermission("admin.roles");
    if (input.accountType === "owner" && !(await isCurrentViewerOwner())) {
      throw new AppError(
        "FORBIDDEN",
        "Only an owner can assign the Owner role.",
        403,
      );
    }

    await assignAccess({
      userId: input.userId,
      fullName: input.fullName,
      roleCodes: roleCodesFor(input),
      locationIds: input.accountType === "user" ? input.locationIds : [],
      isActive: input.isActive,
    });

    const supabase = await createClient();
    const { error: kioskError } = await supabase.rpc(
      "admin_set_staff_pos_kiosk",
      {
        p_user_id: input.userId,
        p_pos_kiosk: input.accountType === "user" ? input.posKiosk : false,
      },
    );
    if (kioskError) throw fromDbError(kioskError);

    const admin = createAdminClient();
    const { error } = await admin.auth.admin.updateUserById(input.userId, {
      user_metadata: { full_name: input.fullName },
      ban_duration: input.isActive ? "none" : "876000h",
      ...(input.password ? { password: input.password } : {}),
    });
    if (error) {
      log("error", "staff.auth_update_failed", {
        userId: input.userId,
        status: error.status,
        message: error.message,
      });
      throw new AppError(
        "CONFLICT",
        "Access was saved, but the sign-in state could not be updated. Save again.",
        409,
      );
    }

    return { id: input.userId };
  });
}

export async function deleteStaff(userId: string) {
  return runOperation("staff.delete", async () => {
    await requirePermission("admin.roles");
    const viewer = await requireUser();
    if (viewer.id === userId) {
      throw new AppError(
        "VALIDATION_FAILED",
        "You cannot delete your own account.",
        400,
      );
    }

    const staff = await getStaff(userId);
    if (!staff) {
      throw new AppError("NOT_FOUND", "Staff account not found.", 404);
    }
    if (
      staff.roles.some((r) => r.code === "owner") &&
      !(await isCurrentViewerOwner())
    ) {
      throw new AppError(
        "FORBIDDEN",
        "Only an owner can delete an Owner account.",
        403,
      );
    }

    const admin = createAdminClient();
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) {
      log("warn", "staff.auth_delete_failed", {
        userId,
        status: error.status,
        code: error.code,
        message: error.message,
      });
      const msg = (error.message ?? "").toLowerCase();
      if (
        msg.includes("database error deleting user") ||
        msg.includes("foreign key") ||
        msg.includes("violates") ||
        error.code === "23503"
      ) {
        throw new AppError(
          "CONFLICT",
          "This user has recorded sales, shifts, or inventory history and cannot be permanently deleted. Deactivate the account instead to block sign-in.",
          409,
        );
      }
      throw new AppError(
        "INTERNAL",
        "Could not delete the staff account.",
        500,
      );
    }

    return { id: userId };
  });
}

export type ManagerPasscodeInfo = {
  scope: string;
  location_id: string | null;
  current_passcode: string | null;
  updated_at: string;
};

export async function getManagerPasscodes(): Promise<ManagerPasscodeInfo[]> {
  await requirePermission("admin.roles");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "admin_get_manager_passcodes" as never,
  );
  if (error || !Array.isArray(data)) return [];
  return data as ManagerPasscodeInfo[];
}
