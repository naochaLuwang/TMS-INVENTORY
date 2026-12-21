export type CapabilityRow = {
  group: string;
  label: string;
  permission: string;
};

/** Permission codes shown to admins when assigning a role. */
export const capabilityRows: CapabilityRow[] = [
  { group: "Stock", label: "View stock", permission: "inventory.read" },
  {
    group: "Stock",
    label: "Post opening stock",
    permission: "inventory.opening_balance",
  },
  { group: "Stock", label: "Receive stock", permission: "inventory.receive" },
  { group: "Stock", label: "Adjust stock", permission: "inventory.adjust" },
  {
    group: "Stock",
    label: "Approve adjustments",
    permission: "inventory.adjust.approve",
  },
  { group: "Stock", label: "Count stock", permission: "inventory.count" },
  {
    group: "Stock",
    label: "Approve stock counts",
    permission: "inventory.count.approve",
  },
  {
    group: "Stock",
    label: "Quarantine / dispose",
    permission: "inventory.quarantine",
  },
  {
    group: "Stock",
    label: "Reserve / release",
    permission: "inventory.reserve",
  },
  {
    group: "Stock",
    label: "Execute transfers",
    permission: "inventory.transfer",
  },
  {
    group: "Transfers",
    label: "Request stock",
    permission: "transfer.request",
  },
  {
    group: "Transfers",
    label: "Approve requests",
    permission: "transfer.approve",
  },
  {
    group: "Catalogue",
    label: "View catalogue",
    permission: "catalog.read",
  },
  {
    group: "Catalogue",
    label: "Manage catalogue",
    permission: "catalog.write",
  },
  {
    group: "Procurement",
    label: "View procurement",
    permission: "procurement.read",
  },
  {
    group: "Procurement",
    label: "Create / edit",
    permission: "procurement.write",
  },
  {
    group: "Procurement",
    label: "Approve",
    permission: "procurement.approve",
  },
  {
    group: "Procurement",
    label: "Receive goods",
    permission: "procurement.receive",
  },
  {
    group: "Procurement",
    label: "Purchase returns",
    permission: "procurement.return",
  },
  {
    group: "Locations",
    label: "View locations",
    permission: "locations.read",
  },
  {
    group: "Locations",
    label: "Manage locations",
    permission: "locations.write",
  },
  {
    group: "POS",
    label: "View POS sales & shifts",
    permission: "pos.read",
  },
  { group: "POS", label: "Sell at POS", permission: "pos.sell" },
  { group: "POS", label: "Open / close shift & cash", permission: "pos.shift" },
  { group: "POS", label: "Apply line discounts", permission: "pos.discount" },
  {
    group: "POS",
    label: "Override line price",
    permission: "pos.price_override",
  },
  { group: "POS", label: "Void a sale", permission: "pos.void" },
  { group: "POS", label: "Refund / return a sale", permission: "pos.refund" },
  { group: "POS", label: "Edit POS settings", permission: "pos.settings" },
  {
    group: "Audit",
    label: "View audit log",
    permission: "audit.read",
  },
  {
    group: "Admin",
    label: "Manage staff & roles",
    permission: "admin.roles",
  },
];

export const capabilityRoleOrder = [
  "owner",
  "super_admin",
  "inventory_manager",
  "warehouse_manager",
  "warehouse_associate",
  "branch_manager",
  "branch_associate",
  "procurement_officer",
  "auditor",
  "viewer",
];

export type RoleMatrix = {
  roles: { code: string; name: string }[];
  byRole: Record<string, string[]>;
};
