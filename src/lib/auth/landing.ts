const SALES_ROLE_CODES = new Set(["branch_associate"]);

/** Where to land after sign-in. Sales associates start at the POS terminal. */
export function landingPathForRoles(roleCodes: string[]) {
  return roleCodes.some((code) => SALES_ROLE_CODES.has(code))
    ? "/pos"
    : "/dashboard";
}
