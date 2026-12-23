import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listAdminPosPromos, type AdminPosPromo } from "@/modules/pos/server";
import { buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";

function describePromo(row: AdminPosPromo): string {
  switch (row.promoType) {
    case "bogo":
      return `Buy ${row.buyQty} Get ${row.getQty} (${row.getDiscountPct}% off)${
        row.targetBrand ? ` · ${row.targetBrand}` : ""
      }${row.targetCategory ? ` · ${row.targetCategory}` : ""}`;
    case "threshold_amount":
      return `Spend ₹${row.minBillTotal.toLocaleString("en-IN")}+ → ₹${row.discountValue.toLocaleString("en-IN")} off`;
    case "threshold_percent":
      return `Spend ₹${row.minBillTotal.toLocaleString("en-IN")}+ → ${row.discountValue}% off`;
    case "brand_percent":
      return `${row.discountValue}% off ${row.targetBrand ?? "brand"}`;
    case "category_percent":
      return `${row.discountValue}% off ${row.targetCategory ?? "category"}`;
  }
}

const columns: Column<AdminPosPromo>[] = [
  {
    key: "name",
    header: "Promotion",
    primary: true,
    cell: (row) => <span className="font-medium">{row.name}</span>,
  },
  {
    key: "rule",
    header: "Rule",
    cell: (row) => (
      <span className="text-muted-foreground text-[12.5px]">
        {describePromo(row)}
      </span>
    ),
  },
  {
    key: "branch",
    header: "Branch",
    cell: (row) => (
      <span className="text-muted-foreground text-[12.5px]">
        {row.locationCode
          ? `${row.locationCode} · ${row.locationName}`
          : "All branches"}
      </span>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => (
      <StatusBadge status={row.isActive ? "active" : "inactive"} />
    ),
  },
  {
    key: "actions",
    header: "",
    align: "right",
    cell: (row) => (
      <Link
        href={`/admin/promos/${row.id}`}
        className="text-accent text-[12.5px] font-medium hover:underline"
      >
        Edit
      </Link>
    ),
  },
];

export default async function AdminPromosPage() {
  await requireAdmin();
  const promos = await listAdminPosPromos();
  const active = promos.filter((p) => p.isActive).length;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Admin"
        title="Auto-promotions"
        subtitle="BOGO, threshold & brand/category rules applied automatically at POS (non-stacking with coupons)."
        actions={
          <Link href="/admin/promos/new" className={buttonLinkClass}>
            Add promotion
          </Link>
        }
        meta={
          <span>
            {promos.length} rule{promos.length === 1 ? "" : "s"} · {active}{" "}
            active
          </span>
        }
      />

      <Panel>
        <PanelHeader title="Promotion rules" />
        {promos.length === 0 ? (
          <EmptyState
            title="No promotion rules yet"
            description="Create a BOGO, bill threshold, or brand/category discount rule to auto-apply at POS."
          />
        ) : (
          <DataTable
            columns={columns}
            rows={promos}
            getKey={(r) => r.id}
            emptyTitle="No promotion rules yet"
          />
        )}
      </Panel>
    </div>
  );
}
