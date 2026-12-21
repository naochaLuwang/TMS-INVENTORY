import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminPosCoupon, listPosLocations } from "@/modules/pos/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { CouponForm } from "../coupon-form";

export default async function EditAdminCouponPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const [coupon, locations] = await Promise.all([
    getAdminPosCoupon(id),
    listPosLocations(),
  ]);
  if (!coupon) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/admin/coupons" className={backLinkClass}>
          ← POS coupons
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Admin"
            title={coupon.code}
            subtitle={`Used ${coupon.usedCount} time${coupon.usedCount === 1 ? "" : "s"}.`}
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Coupon details" />
        <CouponForm locations={locations} coupon={coupon} />
      </Panel>
    </div>
  );
}
