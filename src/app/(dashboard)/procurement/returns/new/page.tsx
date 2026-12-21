import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { getGoodsReceipt } from "@/modules/procurement/server";
import { ReturnForm } from "../return-form";
import { backLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";

export default async function NewPurchaseReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ grnId?: string }>;
}) {
  await requireCapability("procurement.return");
  const { grnId } = await searchParams;
  const grn = grnId ? await getGoodsReceipt(grnId) : null;
  const usable = grn && grn.status === "posted";

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/procurement/returns" className={backLinkClass}>
          ← Purchase returns
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Procurement"
            title="New purchase return"
            subtitle="Returns reference a posted goods receipt or purchase invoice and move stock out when the return is posted."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Return against a receipt"
          description={
            usable
              ? `Returning against ${grn.grnNo} · ${grn.supplierName}`
              : undefined
          }
        />
        {!usable ? (
          <EmptyState
            title="Choose a posted receipt"
            description="Open goods receipts or purchase invoices, pick a posted one and use “Start purchase return”."
            action={
              <Link
                href="/procurement/goods-receipts"
                className={secondaryLinkClass}
              >
                Open goods receipts
              </Link>
            }
          />
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <ReturnForm
              grnId={grn.id}
              lines={grn.lines.map((line) => ({
                grnItemId: line.id,
                sku: line.sku,
                variantName: line.variantName,
                acceptedQty: line.acceptedQty,
                unitCost: line.unitCost,
              }))}
            />
          </div>
        )}
      </Panel>
    </div>
  );
}
