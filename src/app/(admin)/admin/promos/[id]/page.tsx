import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminPosPromo } from "@/modules/pos/server";
import { listLocations } from "@/modules/locations/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { PromoForm } from "../promo-form";

export default async function EditPromoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const [promo, locations] = await Promise.all([
    getAdminPosPromo(id),
    listLocations(),
  ]);
  if (!promo) notFound();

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
            title={promo.name}
            subtitle="Edit promotion rule"
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Promotion rule" />
        <div className="px-4 py-4 sm:px-5">
          <PromoForm locations={locationOptions} promo={promo} />
        </div>
      </Panel>
    </div>
  );
}
