import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import {
  listSuppliers,
  listVariantOptions,
} from "@/modules/procurement/server";
import { listLocations } from "@/modules/locations/server";
import { PurchaseOrderForm } from "../purchase-order-form";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";

export default async function NewPurchaseOrderPage() {
  await requireCapability("procurement.write");
  const [locations, suppliers, variants] = await Promise.all([
    listLocations(),
    listSuppliers(),
    listVariantOptions(),
  ]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/procurement/purchase-orders" className={backLinkClass}>
          ← Purchase orders
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Procurement"
            title="New purchase order"
            subtitle="A purchase order changes no stock. Stock increases only when a goods receipt is posted."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Order details"
          description="Supplier, delivery location, expected date and the lines being ordered."
        />
        <div className="px-4 py-4 sm:px-5">
          <PurchaseOrderForm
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
