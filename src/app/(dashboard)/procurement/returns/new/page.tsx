import Link from "next/link";
import { getGoodsReceipt } from "@/modules/procurement/server";
import { ReturnForm } from "../return-form";
import { backLinkClass } from "@/components/shared/form";

export default async function NewPurchaseReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ grnId?: string }>;
}) {
  const { grnId } = await searchParams;
  const grn = grnId ? await getGoodsReceipt(grnId) : null;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/procurement/returns" className={backLinkClass}>
          ← Purchase returns
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          New purchase return
        </h1>
      </div>

      {!grn || grn.status !== "posted" ? (
        <section className="bg-surface rounded-md border p-5 text-sm">
          <p>
            Choose a posted goods receipt to return against. Open{" "}
            <Link href="/procurement/goods-receipts" className="underline">
              goods receipts
            </Link>{" "}
            and use “Start purchase return”.
          </p>
        </section>
      ) : (
        <section className="bg-surface rounded-md border p-5">
          <p className="text-muted-foreground mb-4 text-sm">
            Returning against {grn.grnNo} · {grn.supplierName}
          </p>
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
        </section>
      )}
    </div>
  );
}
