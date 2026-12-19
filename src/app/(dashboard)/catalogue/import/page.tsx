import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { CatalogImport } from "../catalog-import";

export default async function ImportCataloguePage() {
  await requireCapability("catalog.write");
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <Link href="/catalogue" className={backLinkClass}>
          ← Products
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Catalogue"
            title="Import catalogue"
            subtitle="Preview, validate and import products and variants from a CSV or XLSX file. Duplicate SKUs and barcodes are rejected before anything is created."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Upload and preview"
          description="Nothing is written until you confirm the preview."
        />
        <div className="px-4 py-4 sm:px-5">
          <CatalogImport />
        </div>
      </Panel>
    </div>
  );
}
