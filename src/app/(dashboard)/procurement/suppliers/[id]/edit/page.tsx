import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { notFound } from "next/navigation";
import { getSupplier } from "@/modules/procurement/server";
import { SupplierForm } from "../../supplier-form";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";

export default async function EditSupplierPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireCapability("procurement.write");
  const { id } = await params;
  const supplier = await getSupplier(id);
  if (!supplier) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/procurement/suppliers" className={backLinkClass}>
          ← Suppliers
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow={supplier.code}
            title="Edit supplier"
            subtitle={supplier.name}
          />
        </div>
      </div>

      <Panel>
        <PanelHeader title="Supplier details" />
        <div className="px-4 py-4 sm:px-5">
          <SupplierForm supplier={supplier} />
        </div>
      </Panel>
    </div>
  );
}
