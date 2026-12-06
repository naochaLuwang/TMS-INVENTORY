import Link from "next/link";
import {
  listSuppliers,
  listVariantOptions,
} from "@/modules/procurement/server";
import { listLocations } from "@/modules/locations/server";
import { PurchaseOrderForm } from "../purchase-order-form";
import { backLinkClass } from "@/components/shared/form";

export default async function NewPurchaseOrderPage() {
  const [locations, suppliers, variants] = await Promise.all([
    listLocations(),
    listSuppliers(),
    listVariantOptions(),
  ]);

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/procurement/purchase-orders" className={backLinkClass}>
          ← Purchase orders
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          New purchase order
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          A purchase order changes no stock. Stock increases only when a goods
          receipt is posted.
        </p>
      </div>
      <section className="bg-surface rounded-md border p-5">
        <PurchaseOrderForm
          locations={locations.map((location) => ({
            id: location.id,
            code: location.code,
            name: location.name,
          }))}
          suppliers={suppliers}
          variants={variants}
        />
      </section>
    </div>
  );
}
