import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { CatalogItemForm } from "../catalog-item-form";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";

export default async function NewProductPage() {
  await requireCapability("catalog.write");
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/catalogue" className={backLinkClass}>
          ← Products
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Catalogue"
            title="New product"
            subtitle="Add a product; its MUS- SKU is generated automatically. Tracking choices decide which fields stock posting asks for."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Product details"
          description="Nothing is created until the form is submitted."
        />
        <div className="px-4 py-4 sm:px-5">
          <CatalogItemForm />
        </div>
      </Panel>
    </div>
  );
}
