import Link from "next/link";
import {
  listSuppliers,
  listVariantOptions,
} from "@/modules/procurement/server";
import { listLocations } from "@/modules/locations/server";
import { RequisitionForm } from "../requisition-form";
import { backLinkClass } from "@/components/shared/form";

export default async function NewRequisitionPage() {
  const [locations, suppliers, variants] = await Promise.all([
    listLocations(),
    listSuppliers(),
    listVariantOptions(),
  ]);

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/procurement/requisitions" className={backLinkClass}>
          ← Requisitions
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          New requisition
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          A requisition requests stock. It changes no stock until it becomes a
          purchase order and a receipt is posted.
        </p>
      </div>
      <section className="bg-surface rounded-md border p-5">
        <RequisitionForm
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
