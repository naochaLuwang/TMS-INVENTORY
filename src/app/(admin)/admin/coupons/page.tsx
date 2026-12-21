import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listAdminPosCoupons, type PosCouponRow } from "@/modules/pos/server";
import { formatDate, formatMoney } from "@/lib/format";
import { buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

const columns: Column<PosCouponRow>[] = [
  {
    key: "code",
    header: "Code",
    primary: true,
    cell: (row) => (
      <div className="min-w-0">
        <p className="font-mono text-[13px] font-semibold">{row.code}</p>
        {row.description ? (
          <p className="text-muted-foreground truncate text-[11.5px]">
            {row.description}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "discount",
    header: "Discount",
    cell: (row) => (
      <div className="tabular-nums">
        <p className="font-medium">
          {row.discountType === "percent"
            ? `${row.discountValue}%`
            : formatMoney(row.discountValue)}
        </p>
        {row.minBillAmount > 0 || row.maxDiscountAmount != null ? (
          <p className="text-muted-foreground text-[11px]">
            {row.minBillAmount > 0
              ? `Min ${formatMoney(row.minBillAmount)}`
              : ""}
            {row.minBillAmount > 0 && row.maxDiscountAmount != null
              ? " · "
              : ""}
            {row.maxDiscountAmount != null
              ? `Cap ${formatMoney(row.maxDiscountAmount)}`
              : ""}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "scope",
    header: "Branch",
    cell: (row) => (
      <span className="text-muted-foreground text-[12px]">
        {row.locationCode
          ? `${row.locationCode} · ${row.locationName}`
          : "All branches"}
      </span>
    ),
  },
  {
    key: "validity",
    header: "Validity",
    hideOnMobile: true,
    cell: (row) => (
      <span className="text-muted-foreground text-[12px]">
        {row.startsAt || row.endsAt
          ? `${row.startsAt ? formatDate(row.startsAt) : "Now"} → ${row.endsAt ? formatDate(row.endsAt) : "No end"}`
          : "Always"}
      </span>
    ),
  },
  {
    key: "uses",
    header: "Uses",
    align: "right",
    cell: (row) => (
      <span className="tabular-nums">
        {row.usedCount}
        {row.maxUses != null ? ` / ${row.maxUses}` : ""}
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
        href={`/admin/coupons/${row.id}`}
        className="text-accent text-[12.5px] font-medium hover:underline"
      >
        Edit
      </Link>
    ),
  },
];

export default async function AdminCouponsPage() {
  await requireAdmin();
  const coupons = await listAdminPosCoupons();
  const active = coupons.filter((row) => row.isActive).length;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Admin"
        title="POS coupons"
        subtitle="Create promo codes that associates and cashiers can apply at POS billing."
        actions={
          <Link href="/admin/coupons/new" className={buttonLinkClass}>
            Create coupon
          </Link>
        }
      />

      <Panel>
        <PanelHeader
          title="Coupons"
          description={`${active} active · ${coupons.length} total`}
        />
        <DataTable
          columns={columns}
          rows={coupons}
          getKey={(row) => row.id}
          caption="POS coupons"
          emptyTitle="No coupons yet"
          emptyDescription="Create a coupon code to offer percentage or flat bill discounts at POS."
          emptyAction={
            <Link href="/admin/coupons/new" className={buttonLinkClass}>
              Create coupon
            </Link>
          }
        />
      </Panel>
    </div>
  );
}
