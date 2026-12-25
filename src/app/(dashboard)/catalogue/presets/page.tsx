import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { listCatalogPresetDiscounts } from "@/modules/catalog/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { PresetsWorkspace } from "./presets-workspace";

export default async function PresetDiscountsPage() {
  await requireCapability("catalog.write");
  const { brands, products } = await listCatalogPresetDiscounts();

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <Link href="/catalogue" className={backLinkClass}>
          ← Catalogue
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Catalogue"
            title="Preset discounts"
            subtitle="Set automatic POS discounts by brand or per SKU. 0% disables; blank inherits."
          />
        </div>
      </div>

      <PresetsWorkspace brands={brands} products={products} />
    </div>
  );
}
