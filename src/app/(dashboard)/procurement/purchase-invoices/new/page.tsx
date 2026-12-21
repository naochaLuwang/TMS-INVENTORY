import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  listSuppliers,
  listVariantOptions,
} from "@/modules/procurement/server";
import { listLocations } from "@/modules/locations/server";
import {
  backLinkClass,
  buttonLinkClass,
  secondaryLinkClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { PurchaseInvoiceForm } from "./purchase-invoice-form";

function todayInIst() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

export default async function NewPurchaseInvoicePage() {
  const viewer = await requireCapability("procurement.receive");
  const [locations, suppliers, variants] = await Promise.all([
    listLocations(),
    listSuppliers(),
    listVariantOptions(),
  ]);

  const receivingLocations = locations
    .filter((location) => location.is_active && !location.is_system)
    .map((location) => ({
      id: location.id,
      code: location.code,
      name: location.name,
    }));

  const activeSuppliers = suppliers.filter((supplier) => supplier.isActive);
  const canCreateSupplier = can(viewer, "procurement.write");

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div>
        <Link href="/procurement/purchase-invoices" className={backLinkClass}>
          ← Purchase invoices
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Procurement"
            title="New purchase invoice"
            subtitle="Direct supplier purchase – no PO needed. Draft saves; posting stocks accepted units."
          />
        </div>
      </div>

      {receivingLocations.length === 0 ? (
        <Panel>
          <EmptyState
            title="No receiving locations available"
            description="Your account needs access to an active warehouse or store location before recording a purchase invoice."
            action={
              <Link
                href="/procurement/purchase-invoices"
                className={secondaryLinkClass}
              >
                Back to invoices
              </Link>
            }
          />
        </Panel>
      ) : activeSuppliers.length === 0 ? (
        <Panel>
          <EmptyState
            title="No active suppliers yet"
            description="Add a supplier before recording a direct purchase invoice."
            action={
              canCreateSupplier ? (
                <Link
                  href="/procurement/suppliers/new"
                  className={buttonLinkClass}
                >
                  Add supplier
                </Link>
              ) : undefined
            }
          />
        </Panel>
      ) : (
        <PurchaseInvoiceForm
          locations={receivingLocations}
          suppliers={suppliers}
          initialVariants={variants}
          hasMoreVariants={variants.length >= 500}
          todayIst={todayInIst()}
        />
      )}
    </div>
  );
}
