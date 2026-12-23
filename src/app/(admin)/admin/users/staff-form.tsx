"use client";

import { useActionState, useState } from "react";
import {
  createStaffAction,
  updateStaffAction,
  type FormState,
} from "@/modules/staff/actions";
import type {
  StaffLocation,
  StaffRole,
  StaffRow,
} from "@/modules/staff/server";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  selectClass,
  secondaryButtonSmClass,
} from "@/components/shared/form";

const initialState: FormState = {};

export function StaffForm({
  roles,
  locations,
  staff,
  canAssignOwner = false,
}: {
  roles: StaffRole[];
  locations: StaffLocation[];
  staff?: StaffRow;
  canAssignOwner?: boolean;
}) {
  const isEdit = Boolean(staff);
  const [state, formAction, pending] = useActionState(
    isEdit ? updateStaffAction : createStaffAction,
    initialState,
  );
  const [accountType, setAccountType] = useState<"owner" | "admin" | "user">(
    () => {
      if (!staff) return "user";
      if (staff.roles.some((role) => role.code === "owner")) return "owner";
      return staff.roles.some((role) => role.code === "super_admin")
        ? "admin"
        : "user";
    },
  );
  const [showPassword, setShowPassword] = useState(false);

  const currentRole =
    staff?.roles.find(
      (role) => role.code !== "owner" && role.code !== "super_admin",
    )?.code ?? "";

  return (
    <form action={formAction} className="space-y-5">
      {staff ? <input type="hidden" name="userId" value={staff.id} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Account type"
          htmlFor="accountType"
          hint={
            accountType === "owner"
              ? "Owners have full ownership across every branch and can assign other owners."
              : accountType === "admin"
                ? "Admins can open this console and manage every location."
                : "Users get one operational role and the locations you assign."
          }
        >
          <select
            id="accountType"
            name="accountType"
            className={selectClass}
            value={accountType}
            onChange={(event) =>
              setAccountType(event.target.value as "owner" | "admin" | "user")
            }
          >
            <option value="user">User</option>
            <option value="admin">Admin</option>
            {canAssignOwner ? <option value="owner">Owner</option> : null}
          </select>
        </Field>

        <Field label="Full name" htmlFor="fullName">
          <input
            id="fullName"
            name="fullName"
            required
            maxLength={120}
            defaultValue={staff?.fullName ?? ""}
            className={inputClass}
            placeholder="Priya Sharma"
          />
        </Field>

        {accountType === "user" ? (
          <Field
            label="Role"
            htmlFor="role"
            hint="A user holds one role at a time here; multi-role accounts stay SQL-managed."
          >
            <select
              id="role"
              name="role"
              className={selectClass}
              defaultValue={currentRole}
              required
            >
              <option value="" disabled>
                Choose a role
              </option>
              {roles.map((role) => (
                <option key={role.code} value={role.code}>
                  {role.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        {staff ? (
          <Field
            label="Username"
            htmlFor="username"
            hint="Usernames cannot be changed here. Accounts created before usernames still sign in with their email."
          >
            <input
              id="username"
              type="text"
              disabled
              defaultValue={staff.username ?? ""}
              className={inputClass}
            />
          </Field>
        ) : (
          <Field
            label="Username"
            htmlFor="username"
            hint="Lowercase letters, numbers, dots, dashes or underscores."
          >
            <input
              id="username"
              name="username"
              type="text"
              required
              minLength={3}
              maxLength={32}
              pattern="[a-z0-9._-]{3,32}"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className={inputClass}
              placeholder="priya.sharma"
            />
          </Field>
        )}

        {staff ? (
          <>
            <div className="flex items-center gap-2 pt-6">
              <input
                id="isActive"
                name="isActive"
                type="checkbox"
                value="true"
                defaultChecked={staff.isActive}
                className="border-border size-4 rounded"
              />
              <label htmlFor="isActive" className="text-[12.5px] font-medium">
                Account active
              </label>
            </div>
            <Field
              label="Reset password (optional)"
              htmlFor="password"
              hint="Leave blank to keep the current password. At least 12 characters."
            >
              <div className="flex gap-2">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  minLength={12}
                  maxLength={72}
                  autoComplete="new-password"
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className={secondaryButtonSmClass}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </Field>
          </>
        ) : (
          <Field
            label="Temporary password"
            htmlFor="password"
            hint="At least 12 characters. Share it securely; the user can change it after signing in."
          >
            <div className="flex gap-2">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={12}
                maxLength={72}
                autoComplete="new-password"
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className={secondaryButtonSmClass}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </Field>
        )}
      </div>

      <Field
        label="Location"
        htmlFor="locationId"
        hint={
          accountType === "admin"
            ? "Optional for admins; they can access every location anyway."
            : "Each user works from exactly one branch or warehouse."
        }
      >
        {locations.length > 0 ? (
          <select
            id="locationId"
            name="locationIds"
            className={selectClass}
            defaultValue={staff?.locations[0]?.id ?? ""}
            required={accountType === "user"}
          >
            <option value="">
              {accountType === "admin"
                ? "All locations (admin)"
                : "Choose a location"}
            </option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.code} · {location.name}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-muted-foreground text-[12.5px]">
            No branch or warehouse exists yet. Create a location first.
          </p>
        )}
      </Field>

      <FormError error={state.error} correlationId={state.correlationId} />

      {accountType === "user" ? (
        <label className="flex items-start gap-2.5 text-[13px]">
          <input
            type="checkbox"
            name="posKiosk"
            defaultChecked={staff?.posKiosk ?? false}
            className="border-border accent-accent mt-0.5 size-4 rounded"
          />
          <span>
            <span className="font-medium">POS Kiosk mode</span>
            <span className="text-muted-foreground block text-[11.5px]">
              Locks this counter login to POS screens only (/pos, sales, shift,
              customers) and hides back-office pages.
            </span>
          </span>
        </label>
      ) : null}

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving..." : isEdit ? "Save access" : "Create staff"}
      </button>
    </form>
  );
}
