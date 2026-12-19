import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import {
  listSuppliers,
  listVariantOptions,
} from "@/modules/procurement/server";
import { listLocations } from "@/modules/locations/server";
import { RequisitionForm } from "../requisition-form";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";

export default async function NewRequisitionPage() {
  await requireCapability("procurement.write");
  const [locations, suppliers, variants] = await Promise.all([
    listLocations(),
    listSuppliers(),
    listVariantOptions(),
  ]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/procurement/requisitions" className={backLinkClass}>
          ← Requisitions
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Procurement"
            title="New requisition"
            subtitle="A requisition requests stock. It changes no stock until it becomes a purchase order and a receipt is posted."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Request details"
          description="Choose the location that needs stock, an optional supplier, then add lines."
        />
        <div className="px-4 py-4 sm:px-5">
          <RequisitionForm
            locations={locations.map((location) => ({
              id: location.id,
              code: location.code,
              name: location.name,
            }))}
            suppliers={suppliers}
            variants={variants}
          />
        </div>
      </Panel>
    </div>
  );
}
