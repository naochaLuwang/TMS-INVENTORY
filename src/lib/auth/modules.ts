import type { Capability } from "./viewer";

type ModuleRule = {
  prefix: string;
  permissions?: Capability[];
};

/**
 * Route-prefix access rules for navigation and quick jump. Database RLS and
 * RPC checks remain the enforcement point; this only decides what is shown.
 * The most specific matching prefix wins.
 */
const moduleRules: ModuleRule[] = [
  { prefix: "/dashboard" },
  { prefix: "/notifications" },
  { prefix: "/catalogue/new", permissions: ["catalog.write"] },
  { prefix: "/catalogue/import", permissions: ["catalog.write"] },
  { prefix: "/catalogue/categories", permissions: ["catalog.write"] },
  { prefix: "/catalogue/presets", permissions: ["catalog.write"] },
  { prefix: "/catalogue", permissions: ["catalog.read"] },
  { prefix: "/stock/opening", permissions: ["inventory.opening_balance"] },
  { prefix: "/stock/receipt", permissions: ["inventory.receive"] },
  { prefix: "/stock/adjustment", permissions: ["inventory.adjust"] },
  { prefix: "/stock", permissions: ["inventory.read"] },
  { prefix: "/pos/sales/new", permissions: ["pos.sell"] },
  { prefix: "/pos/sales", permissions: ["pos.read", "pos.sell"] },
  { prefix: "/pos/customers", permissions: ["pos.read", "pos.sell"] },
  { prefix: "/pos/shift", permissions: ["pos.read", "pos.shift"] },
  { prefix: "/pos/settings", permissions: ["pos.settings"] },
  { prefix: "/pos", permissions: ["pos.sell"] },
  {
    prefix: "/transfers/new",
    permissions: ["inventory.transfer"],
  },
  {
    prefix: "/transfers",
    permissions: ["inventory.transfer", "transfer.request", "transfer.approve"],
  },
  {
    prefix: "/procurement/purchase-orders/new",
    permissions: ["procurement.write"],
  },
  {
    prefix: "/procurement/requisitions/new",
    permissions: ["procurement.write"],
  },
  {
    prefix: "/procurement/suppliers/new",
    permissions: ["procurement.write"],
  },
  {
    prefix: "/procurement/purchase-invoices/new",
    permissions: ["procurement.receive"],
  },
  { prefix: "/procurement", permissions: ["procurement.read"] },
  { prefix: "/reports", permissions: ["inventory.read"] },
  { prefix: "/online-orders", permissions: ["pos.read", "admin.roles"] },
  { prefix: "/locations/new", permissions: ["locations.write"] },
  { prefix: "/locations", permissions: ["locations.read"] },
  { prefix: "/admin", permissions: ["admin.roles"] },
];

function matchesPrefix(href: string, prefix: string) {
  return href === prefix || href.startsWith(`${prefix}/`);
}

export function canAccessModule(
  permissions: Capability[],
  href: string,
): boolean {
  const path = href.split(/[?#]/)[0] ?? href;
  let rule: ModuleRule | undefined;
  for (const candidate of moduleRules) {
    if (!matchesPrefix(path, candidate.prefix)) continue;
    if (!rule || candidate.prefix.length > rule.prefix.length) {
      rule = candidate;
    }
  }
  if (!rule) return false;
  return (
    !rule.permissions ||
    rule.permissions.some((permission) => permissions.includes(permission))
  );
}
