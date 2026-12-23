import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listLocations } from "@/modules/locations/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { PromoForm } from "../promo-form";

export default async function NewPromoPage() {
  await requireAdmin();
  const locations = await listLocations();
  const locationOptions = locations
    .filter((l) => !l.is_system)
    .map((l) => ({ id: l.id, code: l.code, name: l.name }));

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin/promos" className={backLinkClass}>
          ← Auto-promotions
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Admin"
            title="New promotion"
            subtitle="Configure an automatic BOGO, threshold, brand or category discount."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Promotion rule" />
        <div className="px-4 py-4 sm:px-5">
          <PromoForm locations={locationOptions} />
        </div>
      </Panel>
    </div>
  );
}
