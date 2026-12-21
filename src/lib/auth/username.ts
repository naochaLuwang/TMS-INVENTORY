export const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

export function normalizeUsername(value: string) {
  return value.trim().toLowerCase();
}

export function isUsername(value: string) {
  return USERNAME_PATTERN.test(normalizeUsername(value));
}

export function displayUsername(
  email: string | null | undefined,
  metadataUsername?: unknown,
) {
  if (typeof metadataUsername === "string" && metadataUsername.trim()) {
    return normalizeUsername(metadataUsername);
  }
  return normalizeUsername((email ?? "").split("@")[0] ?? "") || "staff";
}

/**
 * Supabase Auth signs in with an email. Internal staff usernames map to a
 * synthetic address on this domain; real email accounts still pass through.
 */
export function staffEmailFor(identifier: string) {
  const value = normalizeUsername(identifier);
  if (value.includes("@")) return value;
  const domain = (
    process.env.STAFF_EMAIL_DOMAIN ?? "staff.tms.local"
  ).toLowerCase();
  return `${value}@${domain}`;
}
