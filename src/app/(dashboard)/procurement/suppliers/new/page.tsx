import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { SupplierForm } from "../supplier-form";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";

export default async function NewSupplierPage() {
  await requireCapability("procurement.write");
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/procurement/suppliers" className={backLinkClass}>
          ← Suppliers
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Procurement"
            title="New supplier"
            subtitle="Suppliers can be archived later but never deleted once referenced."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Supplier details" />
        <div className="px-4 py-4 sm:px-5">
          <SupplierForm />
        </div>
      </Panel>
    </div>
  );
}
