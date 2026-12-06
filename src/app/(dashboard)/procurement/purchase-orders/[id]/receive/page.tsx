import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getPurchaseOrder,
  listVariantOptions,
} from "@/modules/procurement/server";
import { ReceiveForm } from "./receive-form";
import { backLinkClass } from "@/components/shared/form";

export default async function ReceiveGoodsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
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
    <div className="max-w-5xl space-y-6">
      <div>
        <Link
          href={`/procurement/purchase-orders/${order.id}`}
          className={backLinkClass}
        >
          ← {order.poNo}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Receive goods
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {order.supplierName} · {order.locationName}. Posting the receipt adds
          accepted units to sellable stock and damaged units to the damaged
          classification.
        </p>
      </div>

      {outstanding.length === 0 ? (
        <section className="bg-surface rounded-md border p-5">
          <p className="text-sm">
            Nothing left to receive on this purchase order.
          </p>
        </section>
      ) : (
        <section className="bg-surface rounded-md border p-5">
          <ReceiveForm poId={order.id} lines={outstanding} />
        </section>
      )}
    </div>
  );
}
