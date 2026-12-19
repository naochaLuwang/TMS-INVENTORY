import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { notFound } from "next/navigation";
import {
  getPurchaseOrder,
  listVariantOptions,
} from "@/modules/procurement/server";
import { ReceiveForm } from "./receive-form";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";

export default async function ReceiveGoodsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireCapability("procurement.receive");
  const { id } = await params;
  const [order, variants] = await Promise.all([
    getPurchaseOrder(id),
    listVariantOptions(),
  ]);
  if (!order) notFound();

  const flags = new Map(variants.map((variant) => [variant.id, variant]));
  const outstanding = order.lines
    .map((line) => {
      const variant = flags.get(line.variantId);
      return {
        poItemId: line.id,
        variantId: line.variantId,
        sku: line.sku,
        variantName: line.variantName,
        outstanding: line.orderedQty - line.receivedQty,
        unitCost: line.unitCost,
        trackBatches: variant?.trackBatches ?? false,
        trackExpiry: variant?.trackExpiry ?? false,
      };
    })
    .filter((line) => line.outstanding > 0);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <Link
          href={`/procurement/purchase-orders/${order.id}`}
          className={backLinkClass}
        >
          ← {order.poNo}
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Goods receipt"
            title="Receive goods"
            subtitle={`${order.supplierName} · ${order.locationName}. Posting adds accepted units to sellable stock and damaged units to the damaged classification.`}
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Outstanding lines"
          description="Received and damaged quantities are checked against the ordered quantity inside the posting transaction."
        />
        {outstanding.length === 0 ? (
          <EmptyState
            title="Nothing left to receive"
            description="Every line on this purchase order has already been received."
            action={
              <Link
                href={`/procurement/purchase-orders/${order.id}`}
                className={backLinkClass}
              >
                Back to {order.poNo}
              </Link>
            }
          />
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <ReceiveForm poId={order.id} lines={outstanding} />
          </div>
        )}
      </Panel>
    </div>
  );
}
