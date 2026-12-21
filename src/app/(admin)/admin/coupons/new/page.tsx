import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listPosLocations } from "@/modules/pos/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { CouponForm } from "../coupon-form";

export default async function NewAdminCouponPage() {
  await requireAdmin();
  const locations = await listPosLocations();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/admin/coupons" className={backLinkClass}>
          ← POS coupons
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Admin"
            title="New POS coupon"
            subtitle="Set percentage or flat discount rules, branch scope, and validity dates."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Coupon details" />
        <CouponForm locations={locations} />
      </Panel>
    </div>
  );
}
